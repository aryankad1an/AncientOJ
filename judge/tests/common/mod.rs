//! What the tests that run real programs share: the cgroups, and a scratch root.
//! They need root, cgroup v2 and their own cgroup namespace: `judge/test.sh`.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use judge::sandbox::{Cgroups, lock_shared_dirs};

pub const UID: u32 = 10002;

pub fn cgroups() -> &'static Cgroups {
    static CG: OnceLock<Cgroups> = OnceLock::new();
    CG.get_or_init(|| {
        lock_shared_dirs();
        Cgroups::init(Path::new("/sys/fs/cgroup"))
            .expect("these tests run in the judge's container: judge/test.sh")
    })
}

pub fn work() -> PathBuf {
    let p = PathBuf::from("/judge/work");
    fs::create_dir_all(&p).unwrap();
    fs::set_permissions(&p, fs::Permissions::from_mode(0o711)).unwrap();
    p
}
