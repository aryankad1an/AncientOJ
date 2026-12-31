//! The sandbox's limits, each against a real program.

mod common;

use std::time::Instant;

use judge::sandbox::{Exit, Limits, Outcome, run};

fn sh(script: &str, stdin: Option<&[u8]>, lim: Limits) -> Outcome {
    let argv = ["/bin/sh".to_string(), "-c".into(), script.into()];
    run(
        common::cgroups(),
        &argv,
        &common::work(),
        stdin,
        common::UID,
        &lim,
    )
    .unwrap()
}

fn lim() -> Limits {
    Limits::for_test(1000, 64)
}

#[test]
fn a_busy_loop_is_stopped_soon_after_its_cpu_limit() {
    let out = sh(
        "while :; do :; done",
        None,
        Limits {
            cpu_ms: 300,
            wall_ms: 10_000,
            ..lim()
        },
    );
    assert!(out.cpu_out && !out.wall_out);
    // the kernel's own limit would only stop it at two seconds
    assert!((300..1500).contains(&out.cpu_ms), "cpu {} ms", out.cpu_ms);
}

#[test]
fn a_sleeper_is_stopped_at_the_wall_clock_limit() {
    let out = sh(
        "sleep 10",
        None,
        Limits {
            wall_ms: 400,
            ..lim()
        },
    );
    assert!(out.wall_out && !out.cpu_out);
    assert!(out.wall_ms < 8000, "wall {} ms", out.wall_ms);
}

#[test]
fn going_over_memory_is_an_oom_kill() {
    let argv = [
        "/usr/bin/python3".to_string(),
        "-c".into(),
        "b = b'x' * (200 << 20)".into(),
    ];
    let out = run(
        common::cgroups(),
        &argv,
        &common::work(),
        None,
        common::UID,
        &lim(),
    )
    .unwrap();
    assert!(out.oom);
    assert_eq!(out.exit, Exit::Signal(libc::SIGKILL));
}

#[test]
fn peak_memory_is_reported_under_the_limit() {
    let argv = [
        "/usr/bin/python3".to_string(),
        "-c".into(),
        "b = b'x' * (30 << 20)".into(),
    ];
    let out = run(
        common::cgroups(),
        &argv,
        &common::work(),
        None,
        common::UID,
        &lim(),
    )
    .unwrap();
    assert!(!out.oom && out.exit == Exit::Code(0));
    assert!(out.memory_kb >= 30 * 1024, "peak {} kB", out.memory_kb);
}

#[test]
fn output_past_the_cap_stops_the_run_and_keeps_the_cap() {
    let out = sh(
        "yes",
        None,
        Limits {
            output_bytes: 1 << 20,
            ..lim()
        },
    );
    assert!(out.output_out && !out.cpu_out && !out.wall_out);
    assert_eq!(out.stdout.len(), 1 << 20);
}

#[test]
fn stdin_goes_in_and_stdout_comes_back() {
    let out = sh("cat", Some(b"1 2\n3\n"), lim());
    assert_eq!(
        (out.exit, out.stdout.as_slice()),
        (Exit::Code(0), &b"1 2\n3\n"[..])
    );
}

#[test]
fn it_runs_as_the_runner_with_no_capabilities() {
    let out = sh(
        "id -u; grep -E '^(CapEff|NoNewPrivs)' /proc/self/status",
        None,
        lim(),
    );
    let said = String::from_utf8(out.stdout).unwrap();
    assert!(said.starts_with(&format!("{}\n", common::UID)), "{said}");
    assert!(said.contains("CapEff:\t0000000000000000"), "{said}");
    assert!(said.contains("NoNewPrivs:\t1"), "{said}");
}

#[test]
fn it_has_no_network_but_loopback() {
    let out = sh("tail -n +3 /proc/net/dev | cut -d: -f1", None, lim());
    assert_eq!(String::from_utf8(out.stdout).unwrap().trim(), "lo");
}

#[test]
fn nothing_it_starts_outlives_the_run() {
    let started = Instant::now();
    let out = sh("sleep 30 & echo started", None, lim());
    assert_eq!(out.stdout, b"started\n");
    assert!(
        started.elapsed().as_secs() < 20,
        "waited for the background sleep"
    );
}

#[test]
fn it_finds_nowhere_to_leave_a_file_for_the_next() {
    // every folder there is, but for the Rust that builds these tests, which the judge's own
    // image does not have
    let out = python_in(
        "import os\n\
         for at, folders, _ in os.walk('/'):\n\
        \x20   folders[:] = [f for f in folders if os.path.join(at, f) not in ('/proc', '/usr/local/cargo', '/usr/local/rustup')]\n\
        \x20   try: open(os.path.join(at, 'left'), 'w'); print(at)\n\
        \x20   except OSError: pass\n\
         print('looked')",
        Limits { cpu_ms: 20_000, wall_ms: 40_000, ..lim() },
    );
    assert_eq!(String::from_utf8_lossy(&out.stdout), "looked\n", "{:?} {}", out.exit, String::from_utf8_lossy(&out.stderr));
}

fn python(script: &str) -> Outcome {
    python_in(script, lim())
}

fn python_in(script: &str, lim: Limits) -> Outcome {
    let argv = ["/usr/bin/python3".to_string(), "-c".into(), script.into()];
    run(common::cgroups(), &argv, &common::work(), None, common::UID, &lim).unwrap()
}

#[test]
fn shared_memory_does_not_outlive_the_run() {
    // System V segments stay until they are removed, whoever made them
    let make = "import ctypes; print(ctypes.CDLL(None).shmget(0x414f4a, 1 << 20, 0o1666) >= 0)";
    let find = "import ctypes; print(ctypes.CDLL(None).shmget(0x414f4a, 0, 0) >= 0)";
    assert_eq!(python(make).stdout, b"True\n");
    assert_eq!(python(find).stdout, b"False\n");
}

#[test]
fn it_can_make_no_namespace_and_look_into_no_other_process() {
    let out = python(
        "import ctypes, os\n\
         c = ctypes.CDLL(None, use_errno=True)\n\
         print(c.unshare(0x10000000), ctypes.get_errno())\n\
         print(c.ptrace(0, 0, 0, 0), ctypes.get_errno())\n\
         print(c.syscall({'aarch64': 220, 'x86_64': 56}[os.uname().machine], 0x10000011, 0, 0, 0, 0), ctypes.get_errno())",
    );
    assert_eq!(String::from_utf8_lossy(&out.stdout), "-1 1\n-1 1\n-1 1\n", "{:?}", String::from_utf8_lossy(&out.stderr));
}

#[test]
fn a_fork_bomb_is_held_to_its_processes_and_is_gone_after() {
    let started = Instant::now();
    let out = sh(":() { : | : & }; : ; while :; do :; done", None, Limits { cpu_ms: 500, ..lim() });
    assert!(out.cpu_out || out.wall_out || out.exit != Exit::Code(0));
    assert!(started.elapsed().as_secs() < 20);
    assert_eq!(sh("echo still here", None, lim()).stdout, b"still here\n");
}
