use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::process::exit;
use std::sync::Arc;

use judge::api::{App, router};
use judge::config::Config;
use judge::sandbox::{Cgroups, lock_shared_dirs};
use judge::store::{Queue, Store};
use judge::worker::{self, Pool};

/// How many of the last solutions judged still have their whole outputs: the API
/// takes them as soon as it sees the verdict, and they can be large.
const OUTPUTS: usize = 32;

fn main() {
    let cfg = Config::from_env();

    let cgroups = match Cgroups::init(&cfg.cgroup) {
        Ok(c) => Arc::new(c),
        Err(e) => {
            eprintln!(
                "judge: cannot take over the cgroups at {}: {e}\n\
                 it needs CAP_SYS_ADMIN, its own cgroup namespace (cgroup: private), \
                 and under AppArmor, apparmor=unconfined",
                cfg.cgroup.display()
            );
            exit(1);
        }
    };
    lock_shared_dirs();
    // solutions pass through to their own directory, but cannot list the others
    if let Err(e) = fs::create_dir_all(&cfg.work)
        .and_then(|_| fs::set_permissions(&cfg.work, fs::Permissions::from_mode(0o711)))
    {
        eprintln!("judge: cannot use {} for scratch: {e}", cfg.work.display());
        exit(1);
    }

    let queue = Arc::new(Queue::new(cfg.queue));
    let solutions = Arc::new(Store::new(cfg.keep));
    let executions = Arc::new(Store::new(cfg.keep));
    let outputs = Arc::new(Store::new(OUTPUTS.max(cfg.workers)));
    worker::spawn(
        cfg.workers,
        Arc::new(Pool {
            queue: queue.clone(),
            solutions: solutions.clone(),
            executions: executions.clone(),
            outputs: outputs.clone(),
            cgroups,
            work: cfg.work.clone(),
            base_uid: cfg.runner_uid,
        }),
    );

    let app = router(App {
        queue,
        solutions,
        executions,
        outputs,
        workers: cfg.workers,
    });
    let rt = tokio::runtime::Runtime::new().expect("a tokio runtime");
    rt.block_on(async move {
        let addr = ("0.0.0.0", cfg.port);
        let listener = tokio::net::TcpListener::bind(addr)
            .await
            .unwrap_or_else(|e| panic!("cannot listen on port {}: {e}", cfg.port));
        eprintln!(
            "judge: listening on :{} with {} workers",
            cfg.port, cfg.workers
        );
        axum::serve(listener, app)
            .with_graceful_shutdown(stopped())
            .await
            .expect("the server runs");
    });
}

/// SIGTERM is how Docker stops a container; as PID 1 nothing handles it for us.
async fn stopped() {
    use tokio::signal::unix::{SignalKind, signal};
    let mut term = signal(SignalKind::terminate()).expect("a SIGTERM handler");
    tokio::select! {
        _ = term.recv() => {},
        _ = tokio::signal::ctrl_c() => {},
    }
}
