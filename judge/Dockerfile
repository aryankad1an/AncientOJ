# The judge: compiles solutions and runs them against tests, one cgroup per run
# (docs/judge). It must run with CAP_SYS_ADMIN and its own cgroup namespace;
# see the `judge` service in compose.yaml.

FROM eclipse-temurin:17-jdk-jammy AS jdk

FROM rust:1-trixie AS build
WORKDIR /judge
# the dependencies first, so a change to the judge alone rebuilds only it
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && touch src/lib.rs \
    && cargo build --release && rm -rf src
COPY src src
RUN touch src/main.rs src/lib.rs && cargo build --release

# what judge/test.sh runs: the tests, with the compilers the examples need
FROM build AS test
COPY --from=jdk /opt/java/openjdk /opt/java/openjdk
RUN apt-get update \
    && apt-get install -y --no-install-recommends g++ python3 rustc \
    && rm -rf /var/lib/apt/lists/*
COPY tests tests
COPY examples examples
RUN cargo test --release --no-run
CMD ["cargo", "test", "--release"]

FROM debian:trixie-slim
COPY --from=jdk /opt/java/openjdk /opt/java/openjdk
RUN apt-get update \
    && apt-get install -y --no-install-recommends g++ libc6-dev python3 rustc \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /judge/target/release/judge /usr/local/bin/judge

# root inside its container, so it can hand each run its own cgroup and uid;
# solutions themselves run as unprivileged uids from 10002 up
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD bash -c 'exec 3<>/dev/tcp/127.0.0.1/8080 && printf "GET /health HTTP/1.0\r\n\r\n" >&3 && grep -q "\"ok\"" <&3'
CMD ["judge"]
