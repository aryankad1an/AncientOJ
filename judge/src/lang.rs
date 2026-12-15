//! How each language is compiled and run.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::sandbox::Limits;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Lang {
    #[serde(rename = "cpp20")]
    Cpp20,
    #[serde(rename = "python3")]
    Python3,
    #[serde(rename = "java17")]
    Java17,
    #[serde(rename = "rust")]
    Rust,
}

/// A compiler gets far more room than a solution, and the same for every problem.
pub const COMPILE_LIMITS: Limits = Limits {
    cpu_ms: 15_000,
    wall_ms: 30_000,
    memory_bytes: 1024 << 20,
    output_bytes: 64 << 20,
    pids: 64,
};

const GXX: &str = "/usr/bin/g++";
const PYTHON: &str = "/usr/bin/python3";

fn argv(parts: &[&str]) -> Vec<String> {
    parts.iter().map(|s| s.to_string()).collect()
}

impl Lang {
    /// The name the source is saved under in its scratch directory.
    pub fn file(self) -> &'static str {
        match self {
            Lang::Cpp20 => "main.cpp",
            Lang::Python3 => "main.py",
            Lang::Java17 => "Main.java",
            Lang::Rust => "main.rs",
        }
    }

    /// Run in the scratch directory; a non-zero exit is a compilation error.
    pub fn compile(self) -> Vec<String> {
        match self {
            Lang::Cpp20 => argv(&[
                GXX,
                "-std=gnu++20",
                "-O2",
                "-pipe",
                "-static",
                "-DONLINE_JUDGE",
                "-o",
                "main",
                "main.cpp",
            ]),
            // only checks the syntax, so a typo is CE rather than RE on every test
            Lang::Python3 => argv(&[PYTHON, "-m", "py_compile", "main.py"]),
            Lang::Java17 => argv(&[
                "/opt/java/openjdk/bin/javac",
                "-J-XX:ActiveProcessorCount=1",
                "-J-XX:-UsePerfData",
                "-proc:none",
                "-encoding",
                "UTF-8",
                "Main.java",
            ]),
            Lang::Rust => argv(&["/usr/bin/rustc", "--edition=2021", "-O", "-o", "main", "main.rs"]),
        }
    }

    pub fn run(self, dir: &Path) -> Vec<String> {
        match self {
            Lang::Cpp20 | Lang::Rust => vec![dir.join("main").display().to_string()],
            // Leave the test cgroup in charge of memory. Keep JVM startup
            // threads within the same task budget as the native languages.
            Lang::Java17 => argv(&[
                "/opt/java/openjdk/bin/java",
                "-XX:ActiveProcessorCount=1",
                "-XX:+UseSerialGC",
                "-XX:TieredStopAtLevel=1",
                "-XX:-UsePerfData",
                "-XX:+DisableAttachMechanism",
                "-Xms8m",
                "-Xmx1024m",
                "-cp",
                ".",
                "Main",
            ]),
            Lang::Python3 => vec![PYTHON.into(), dir.join("main.py").display().to_string()],
        }
    }
}
