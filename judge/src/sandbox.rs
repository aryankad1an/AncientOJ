//! One run of one program: its own cgroup, an unprivileged uid, no network,
//! and a watchdog on its processor time and the clock.

use std::ffi::CString;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::os::unix::fs::PermissionsExt;
use std::os::unix::process::{CommandExt, ExitStatusExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::thread;
use std::time::{Duration, Instant};

/// How often the watchdog looks at the processor time and the clock.
const TICK_MS: i32 = 20;
/// How much of stderr is kept: enough for a compiler's first errors.
const STDERR_KEEP: usize = 64 * 1024;
const CONTROLLERS: &str = "+cpu +memory +pids";

#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub cpu_ms: u64,
    pub wall_ms: u64,
    pub memory_bytes: u64,
    pub output_bytes: u64,
    pub pids: u32,
}

impl Limits {
    /// A test's limits, from the problem's time and memory limits.
    pub fn for_test(time_ms: u64, memory_mb: u64) -> Limits {
        Limits {
            cpu_ms: time_ms,
            // only a program that sleeps or blocks ever gets here
            wall_ms: 2 * time_ms + 1000,
            memory_bytes: memory_mb << 20,
            output_bytes: 64 << 20,
            pids: 16,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Exit {
    Code(i32),
    Signal(i32),
}

#[derive(Debug)]
pub struct Outcome {
    pub exit: Exit,
    pub cpu_ms: u64,
    pub wall_ms: u64,
    pub memory_kb: u64,
    /// the kernel killed it for going over its memory
    pub oom: bool,
    pub cpu_out: bool,
    pub wall_out: bool,
    pub output_out: bool,
    pub stdout: Vec<u8>,
    pub stderr: Vec<u8>,
}

/* ---------------------------------------------------------------- cgroups */

/// The cgroup tree the judge owns: itself in `judge/`, every run in `runs/`.
pub struct Cgroups {
    runs: PathBuf,
    seq: AtomicU64,
}

fn mkdir(p: &Path) -> io::Result<()> {
    match fs::create_dir(p) {
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists => Ok(()),
        r => r,
    }
}

fn read_only(p: &Path) -> io::Result<bool> {
    let c = CString::new(p.as_os_str().as_encoded_bytes())?;
    let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut st) } != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(st.f_flag & libc::ST_RDONLY != 0)
}

fn remount_rw(p: &Path) -> io::Result<()> {
    let c = CString::new(p.as_os_str().as_encoded_bytes())?;
    let flags =
        libc::MS_REMOUNT | libc::MS_NOSUID | libc::MS_NODEV | libc::MS_NOEXEC | libc::MS_RELATIME;
    let r = unsafe {
        libc::mount(
            std::ptr::null(),
            c.as_ptr(),
            std::ptr::null(),
            flags,
            std::ptr::null(),
        )
    };
    if r != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

impl Cgroups {
    /// Takes over `root`, which must be this container's own cgroup namespace.
    /// Safe to call again: what is already set up is left as it is.
    pub fn init(root: &Path) -> io::Result<Cgroups> {
        if read_only(root)? {
            remount_rw(root)?;
        }
        let judge = root.join("judge");
        mkdir(&judge)?;
        // a cgroup with processes in it cannot hand controllers down, so every
        // process in the root moves out first
        for _ in 0..100 {
            let procs = fs::read_to_string(root.join("cgroup.procs"))?;
            if procs.trim().is_empty() {
                break;
            }
            for pid in procs.split_whitespace() {
                let _ = fs::write(judge.join("cgroup.procs"), pid);
            }
        }
        fs::write(root.join("cgroup.subtree_control"), CONTROLLERS)?;
        let runs = root.join("runs");
        mkdir(&runs)?;
        fs::write(runs.join("cgroup.subtree_control"), CONTROLLERS)?;
        Ok(Cgroups {
            runs,
            seq: AtomicU64::new(0),
        })
    }

    pub fn group(&self, memory_bytes: u64, pids: u32) -> io::Result<Group> {
        let n = self.seq.fetch_add(1, Ordering::Relaxed);
        let dir = self.runs.join(format!("r{}-{n}", std::process::id()));
        fs::create_dir(&dir)?;
        let g = Group { dir };
        g.set("memory.max", memory_bytes)?;
        g.set("memory.swap.max", 0)?;
        // one process over the limit takes the whole run down with it
        g.set("memory.oom.group", 1)?;
        g.set("pids.max", pids)?;
        Ok(g)
    }
}

/// One run's cgroup. Dropping it kills whatever is left in it and removes it.
pub struct Group {
    dir: PathBuf,
}

impl Group {
    fn set(&self, file: &str, v: impl ToString) -> io::Result<()> {
        fs::write(self.dir.join(file), v.to_string())
    }

    fn stat(&self, file: &str, key: &str) -> u64 {
        fs::read_to_string(self.dir.join(file))
            .ok()
            .and_then(|s| {
                s.lines().find_map(|l| {
                    let (k, v) = l.split_once(' ')?;
                    (k == key).then(|| v.trim().parse().ok()).flatten()
                })
            })
            .unwrap_or(0)
    }

    pub fn cpu_usec(&self) -> u64 {
        self.stat("cpu.stat", "usage_usec")
    }

    pub fn peak_bytes(&self) -> u64 {
        fs::read_to_string(self.dir.join("memory.peak"))
            .ok()
            .and_then(|s| s.trim().parse().ok())
            .unwrap_or(0)
    }

    pub fn oom_kills(&self) -> u64 {
        self.stat("memory.events", "oom_kill")
    }

    pub fn kill(&self) {
        let _ = fs::write(self.dir.join("cgroup.kill"), "1");
    }

    fn procs(&self) -> io::Result<File> {
        OpenOptions::new()
            .write(true)
            .open(self.dir.join("cgroup.procs"))
    }
}

impl Drop for Group {
    fn drop(&mut self) {
        self.kill();
        // the kernel takes a moment to empty a killed group
        for _ in 0..100 {
            if fs::remove_dir(&self.dir).is_ok() {
                return;
            }
            thread::sleep(Duration::from_millis(1));
        }
        eprintln!("judge: could not remove {}", self.dir.display());
    }
}

/// Shared scratch space would let one solution leave something for the next, or
/// fill the disk a file at a time, so only root may write there.
pub fn lock_shared_dirs() {
    for d in ["/tmp", "/var/tmp", "/run/lock", "/dev/shm", "/dev/mqueue"] {
        let _ = fs::set_permissions(d, fs::Permissions::from_mode(0o1770));
    }
}

/* -------------------------------------------------------------------- run */

/// The input as a file with no path, so nothing else can open it.
fn memfd(data: &[u8]) -> io::Result<File> {
    let fd = unsafe { libc::memfd_create(c"stdin".as_ptr(), libc::MFD_CLOEXEC) };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    let mut f = unsafe { File::from_raw_fd(fd) };
    f.write_all(data)?;
    f.seek(SeekFrom::Start(0))?;
    Ok(f)
}

fn pidfd(pid: u32) -> io::Result<OwnedFd> {
    let fd = unsafe { libc::syscall(libc::SYS_pidfd_open, pid as libc::pid_t, 0) };
    if fd < 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(unsafe { OwnedFd::from_raw_fd(fd as i32) })
}

/// `true` once the process has exited, `false` when the tick passed first.
fn exited_within(fd: &OwnedFd, ms: i32) -> bool {
    let mut p = libc::pollfd {
        fd: fd.as_raw_fd(),
        events: libc::POLLIN,
        revents: 0,
    };
    unsafe { libc::poll(&mut p, 1, ms) > 0 }
}

/* ---------------------------------------------------------------- seccomp */

#[cfg(target_arch = "x86_64")]
const ARCH: u32 = 0xC000_003E;
#[cfg(target_arch = "aarch64")]
const ARCH: u32 = 0xC000_00B7;

/// Calls no solution or compiler has a use for, and through which kernels have
/// been broken out of: namespaces and mounts, other processes, keys, and the
/// kernel's own programmable parts.
const DENIED: [libc::c_long; 24] = [
    libc::SYS_unshare,
    libc::SYS_setns,
    libc::SYS_mount,
    libc::SYS_umount2,
    libc::SYS_pivot_root,
    libc::SYS_mount_setattr,
    libc::SYS_open_tree,
    libc::SYS_move_mount,
    libc::SYS_fsopen,
    libc::SYS_fsconfig,
    libc::SYS_fsmount,
    libc::SYS_ptrace,
    libc::SYS_process_vm_readv,
    libc::SYS_process_vm_writev,
    libc::SYS_bpf,
    libc::SYS_perf_event_open,
    libc::SYS_userfaultfd,
    libc::SYS_io_uring_setup,
    libc::SYS_io_uring_enter,
    libc::SYS_io_uring_register,
    libc::SYS_add_key,
    libc::SYS_request_key,
    libc::SYS_keyctl,
    libc::SYS_kexec_load,
];

const NEW_NAMESPACE: libc::c_int = libc::CLONE_NEWNS
    | libc::CLONE_NEWCGROUP
    | libc::CLONE_NEWUTS
    | libc::CLONE_NEWIPC
    | libc::CLONE_NEWUSER
    | libc::CLONE_NEWPID
    | libc::CLONE_NEWNET;

/// The filter that refuses them, for the kernel to run on every call.
fn seccomp() -> Vec<libc::sock_filter> {
    const LOAD: u32 = libc::BPF_LD | libc::BPF_W | libc::BPF_ABS;
    const EQ: u32 = libc::BPF_JMP | libc::BPF_JEQ | libc::BPF_K;
    const ANY: u32 = libc::BPF_JMP | libc::BPF_JSET | libc::BPF_K;
    const RET: u32 = libc::BPF_RET | libc::BPF_K;
    // where `seccomp_data` has the call, the architecture and the first argument's low half
    const NR: u32 = 0;
    const ARCHITECTURE: u32 = 4;
    const ARG0: u32 = 16;
    let op = |code: u32, k: u32, jt: u8, jf: u8| libc::sock_filter { code: code as u16, jt, jf, k };
    let refuse = |errno: i32| op(RET, libc::SECCOMP_RET_ERRNO | errno as u32, 0, 0);

    let mut f = vec![
        op(LOAD, ARCHITECTURE, 0, 0),
        op(EQ, ARCH, 1, 0),
        op(RET, libc::SECCOMP_RET_KILL_PROCESS, 0, 0),
        op(LOAD, NR, 0, 0),
    ];
    // x86-64's second table of the same calls
    #[cfg(target_arch = "x86_64")]
    f.extend([op(libc::BPF_JMP | libc::BPF_JGE | libc::BPF_K, 0x4000_0000, 0, 1), refuse(libc::EPERM)]);
    for nr in DENIED {
        f.extend([op(EQ, nr as u32, 0, 1), refuse(libc::EPERM)]);
    }
    // its flags are behind a pointer, where a filter cannot look; without it libc uses `clone`
    f.extend([op(EQ, libc::SYS_clone3 as u32, 0, 1), refuse(libc::ENOSYS)]);
    f.extend([
        op(EQ, libc::SYS_clone as u32, 0, 3),
        op(LOAD, ARG0, 0, 0),
        op(ANY, NEW_NAMESPACE as u32, 0, 1),
        refuse(libc::EPERM),
        op(RET, libc::SECCOMP_RET_ALLOW, 0, 0),
    ]);
    f
}

/// Reads a pipe to its end, keeping the first `keep` bytes. Past `cap`, it
/// raises `over` and kills the group, then goes on draining.
fn reader(
    mut pipe: impl Read + Send + 'static,
    keep: usize,
    cap: Option<(usize, Arc<AtomicBool>, PathBuf)>,
) -> thread::JoinHandle<Vec<u8>> {
    thread::spawn(move || {
        let mut kept = Vec::new();
        let mut seen = 0usize;
        let mut chunk = vec![0u8; 64 * 1024];
        loop {
            let n = match pipe.read(&mut chunk) {
                Ok(0) => break,
                Ok(n) => n,
                Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
                Err(_) => break,
            };
            if kept.len() < keep {
                let room = keep - kept.len();
                kept.extend_from_slice(&chunk[..n.min(room)]);
            }
            seen += n;
            if let Some((limit, over, kill)) = &cap
                && seen > *limit
                && !over.swap(true, Ordering::Relaxed)
            {
                let _ = fs::write(kill, "1");
            }
        }
        kept
    })
}

fn setrlimit(res: libc::__rlimit_resource_t, soft: u64, hard: u64) -> io::Result<()> {
    let r = libc::rlimit {
        rlim_cur: soft,
        rlim_max: hard,
    };
    if unsafe { libc::setrlimit(res, &r) } != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

fn check(r: libc::c_int) -> io::Result<()> {
    if r != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(())
}

/// Runs `argv` in `dir` as `uid`, with `stdin` as its input, inside `lim`.
pub fn run(
    cg: &Cgroups,
    argv: &[String],
    dir: &Path,
    stdin: Option<&[u8]>,
    uid: u32,
    lim: &Limits,
) -> io::Result<Outcome> {
    let group = cg.group(lim.memory_bytes, lim.pids)?;
    let procs = group.procs()?;
    let procs_fd = procs.as_raw_fd();

    let input = match stdin {
        Some(data) => Stdio::from(memfd(data)?),
        None => Stdio::null(),
    };

    let cpu_s = lim.cpu_ms.div_ceil(1000) + 1;
    let (stack, fsize) = (lim.memory_bytes, lim.output_bytes);

    let filter = seccomp();

    let mut cmd = Command::new(&argv[0]);
    cmd.args(&argv[1..])
        .current_dir(dir)
        .env_clear()
        .env("PATH", "/usr/local/bin:/usr/bin:/bin")
        .env("LANG", "C.UTF-8")
        .env("HOME", dir)
        .env("TMPDIR", dir)
        .stdin(input)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // between fork and exec: plain system calls only, nothing that allocates
    unsafe {
        cmd.pre_exec(move || {
            if libc::write(procs_fd, b"0".as_ptr().cast(), 1) != 1 {
                return Err(io::Error::last_os_error());
            }
            // a network of its own, with nothing in it, and shared memory of its
            // own, which would otherwise outlive the run and its memory limit
            check(libc::unshare(libc::CLONE_NEWNET | libc::CLONE_NEWIPC))?;
            setrlimit(libc::RLIMIT_STACK, stack, stack)?;
            setrlimit(libc::RLIMIT_CPU, cpu_s, cpu_s + 1)?;
            setrlimit(libc::RLIMIT_FSIZE, fsize, fsize)?;
            setrlimit(libc::RLIMIT_NOFILE, 64, 64)?;
            setrlimit(libc::RLIMIT_CORE, 0, 0)?;
            check(libc::setgroups(0, std::ptr::null()))?;
            check(libc::setgid(uid))?;
            check(libc::setuid(uid))?;
            check(libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0))?;
            let program = libc::sock_fprog {
                len: filter.len() as u16,
                filter: filter.as_ptr().cast_mut(),
            };
            check(libc::prctl(libc::PR_SET_SECCOMP, libc::SECCOMP_MODE_FILTER, &program))?;
            Ok(())
        });
    }

    let start = Instant::now();
    let mut child = cmd.spawn()?;
    drop(procs);

    let over = Arc::new(AtomicBool::new(false));
    let out = reader(
        child.stdout.take().expect("stdout is piped"),
        lim.output_bytes as usize,
        Some((
            lim.output_bytes as usize,
            over.clone(),
            group.dir.join("cgroup.kill"),
        )),
    );
    let err = reader(
        child.stderr.take().expect("stderr is piped"),
        STDERR_KEEP,
        None,
    );

    let (mut cpu_out, mut wall_out) = (false, false);
    match pidfd(child.id()) {
        Ok(fd) => loop {
            if exited_within(&fd, TICK_MS) {
                break;
            }
            if group.cpu_usec() > lim.cpu_ms * 1000 {
                cpu_out = true;
                group.kill();
                break;
            }
            if start.elapsed() > Duration::from_millis(lim.wall_ms) {
                wall_out = true;
                group.kill();
                break;
            }
        },
        Err(e) => {
            group.kill();
            let _ = child.wait();
            return Err(e);
        }
    }

    let status = child.wait()?;
    let wall_ms = start.elapsed().as_millis() as u64;
    // anything it left running holds the pipes open; it goes with the group
    group.kill();
    let stdout = out.join().unwrap_or_default();
    let stderr = err.join().unwrap_or_default();

    let exit = match (status.code(), status.signal()) {
        (Some(c), _) => Exit::Code(c),
        (None, Some(s)) => Exit::Signal(s),
        _ => Exit::Code(-1),
    };
    Ok(Outcome {
        exit,
        cpu_ms: group.cpu_usec() / 1000,
        wall_ms,
        memory_kb: group.peak_bytes() / 1024,
        oom: group.oom_kills() > 0,
        cpu_out,
        wall_out,
        output_out: over.load(Ordering::Relaxed),
        stdout,
        stderr,
    })
}
