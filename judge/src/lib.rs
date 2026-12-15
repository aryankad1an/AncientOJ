//! The judge: solutions go into a queue, and workers run each one against its
//! tests in a sandbox, one cgroup per run. See `docs/judge/`.

pub mod api;
pub mod checker;
pub mod config;
pub mod lang;
pub mod model;
pub mod sandbox;
pub mod store;
pub mod validate;
pub mod worker;
