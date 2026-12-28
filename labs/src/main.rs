//! Labs: where members write problems. It keeps projects, their files and
//! their builds, and runs the setter's programs on the judge. Only the API
//! calls it (docs/labs/HLD.md).

mod api;
#[cfg(test)]
mod api_tests;
mod build;
mod config;
mod judge;
mod limits;
mod model;
mod programs;
mod rules;
mod store;
mod vocab;

use std::sync::Arc;

use config::Config;

#[tokio::main]
async fn main() {
    let cfg = Config::from_env();
    let db = database(&cfg.database_url)
        .await
        .unwrap_or_else(|e| panic!("labs: the database at DATABASE_URL: {e}"));
    let app = Arc::new(api::App {
        db,
        judge: judge::Judge::new(&cfg.judge_url),
        key: cfg.key,
    });
    let addr = std::net::SocketAddr::from(([0, 0, 0, 0], cfg.port));
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .unwrap_or_else(|e| panic!("labs: port {}: {e}", cfg.port));
    println!("labs: listening on {addr}");
    axum::serve(listener, api::router(app))
        .with_graceful_shutdown(stopped())
        .await
        .expect("labs serves");
}

async fn database(url: &str) -> Result<store::Db, sqlx::Error> {
    let db = store::connect(url).await?;
    store::end_cut_off(&db).await?;
    Ok(db)
}

/// SIGTERM is how Docker stops a container, and as PID 1 nothing else handles it:
/// without this Docker waits out its timeout and kills Labs. A build cut off here
/// is marked failed when Labs starts again (store::end_cut_off).
async fn stopped() {
    use tokio::signal::unix::{SignalKind, signal};
    let mut term = signal(SignalKind::terminate()).expect("a SIGTERM handler");
    tokio::select! {
        _ = term.recv() => {},
        _ = tokio::signal::ctrl_c() => {},
    }
    println!("labs: stopping");
}
