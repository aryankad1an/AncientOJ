//! Where Labs listens, and the services it talks to. Every setting has a
//! default that works beside `backend/run.sh` and the judge on this machine.

pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub judge_url: String,
    /// what the API sends in `X-Labs-Key`; nothing else may call Labs
    pub key: String,
}

fn var(name: &str, default: &str) -> String {
    std::env::var(name)
        .ok()
        .filter(|v| !v.trim().is_empty())
        .unwrap_or_else(|| default.to_string())
}

impl Config {
    pub fn from_env() -> Config {
        Config {
            port: var("PORT", "8091").parse().expect("PORT is a port number"),
            database_url: var("DATABASE_URL", "postgres://ancientoj@127.0.0.1:5433/ancientoj"),
            judge_url: var("JUDGE_URL", "http://127.0.0.1:8090"),
            key: var("LABS_KEY", "dev-labs-key"),
        }
    }
}
