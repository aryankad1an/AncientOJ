# Labs: projects, their files and builds (docs/labs). Built with the
# frontend's data/labs.json and judge.json beside it, as the `data` context
# compose.yaml names, so the service and the browser read the same starters.

FROM rust:1-trixie AS build
WORKDIR /labs
# the dependencies first, so a change to Labs alone rebuilds only it
COPY Cargo.toml Cargo.lock* ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo build --release && rm -rf src
COPY --from=data labs.json judge.json data/
COPY migrations migrations
COPY src src
RUN touch src/main.rs && cargo build --release

# what labs/test.sh runs
FROM build AS test
COPY --from=data build-edits.json picture-examples.json data/
RUN cargo test --release --no-run
CMD ["cargo", "test", "--release"]

FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /labs/target/release/labs /usr/local/bin/labs
ENV PORT=8081
EXPOSE 8081
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=5 \
  CMD bash -c 'exec 3<>/dev/tcp/127.0.0.1/8081 && printf "GET /health HTTP/1.0\r\n\r\n" >&3 && grep -q "\"ok\"" <&3'
CMD ["labs"]
