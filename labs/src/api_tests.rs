//! The service over HTTP, against a real database: who may do what with a
//! project. `test.sh` starts a Postgres with `public.users` and
//! `public.problems` as the API keeps them and names it in
//! LABS_TEST_DATABASE_URL; without one these tests say so and pass.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use axum::extract::{DefaultBodyLimit, Path, State};
use axum::routing::{get, post};
use axum::{Json, Router};
use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode, header};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use serde_json::{Value, json};
use tower::ServiceExt;

use crate::api::{App, router};
use crate::judge::Judge;
use crate::store;

const KEY: &str = "test-key";
/// The members test.sh seeds.
const ANN: i64 = 101;
const BOB: i64 = 102;
const CAT: i64 = 103;
/// An operator, who writes nothing here.
const OPAL: i64 = 104;

async fn service() -> Option<Router> {
    // most of these build nothing, so nothing should reach it
    service_with("http://127.0.0.1:9").await
}

async fn service_with(judge: &str) -> Option<Router> {
    let Ok(url) = std::env::var("LABS_TEST_DATABASE_URL") else {
        eprintln!("labs: LABS_TEST_DATABASE_URL is unset, so the database tests did not run");
        return None;
    };
    let db = store::connect(&url).await.expect("the test database");
    Some(router(Arc::new(App {
        db,
        judge: Judge::new(judge),
        key: KEY.into(),
    })))
}

/// Publication belongs to the API transaction. Set up its committed state for read tests.
async fn published(id: &str, code: &str) {
    let url = std::env::var("LABS_TEST_DATABASE_URL").unwrap();
    let db = sqlx::PgPool::connect(&url).await.unwrap();
    sqlx::query("UPDATE labs.projects SET published_code = $1, published_at = updated_at WHERE id = $2")
        .bind(code)
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    db.close().await;
}

struct Ask<'a> {
    app: &'a Router,
    user: Option<i64>,
    internal: bool,
    key: &'a str,
}

impl<'a> Ask<'a> {
    fn new(app: &'a Router, user: i64) -> Self {
        Ask { app, user: Some(user), internal: false, key: KEY }
    }

    async fn raw(&self, method: &str, path: &str, body: Option<Value>) -> (StatusCode, Vec<u8>, header::HeaderMap) {
        let mut req = Request::builder().method(method).uri(path).header("x-labs-key", self.key);
        if let Some(u) = self.user {
            req = req.header("x-labs-user", u.to_string());
        }
        if self.internal {
            req = req.header("x-labs-internal", "1");
        }
        let req = match body {
            Some(b) => req.header(header::CONTENT_TYPE, "application/json").body(Body::from(b.to_string())),
            None => req.body(Body::empty()),
        }
        .unwrap();
        let res = self.app.clone().oneshot(req).await.unwrap();
        let status = res.status();
        let headers = res.headers().clone();
        let bytes = to_bytes(res.into_body(), usize::MAX).await.unwrap().to_vec();
        (status, bytes, headers)
    }

    async fn go(&self, method: &str, path: &str, body: Option<Value>) -> (StatusCode, Value) {
        let mut body = body;
        if method == "PATCH" {
            if let Some(Value::Object(ref mut fields)) = body {
                if !fields.contains_key("revision") {
                    let (_, bytes, _) = self.raw("GET", path, None).await;
                    if let Ok(row) = serde_json::from_slice::<Value>(&bytes) {
                        fields.insert("revision".into(), row["revision"].clone());
                    }
                }
            }
        }
        let (status, bytes, _) = self.raw(method, path, body).await;
        (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
    }
}

async fn created(app: &Router, owner: i64, name: &str) -> String {
    let (status, p) = Ask::new(app, owner).go("POST", "/projects", Some(json!({"name": name}))).await;
    assert_eq!(status, StatusCode::CREATED, "{p}");
    p["id"].as_str().unwrap().to_string()
}

/// A judge whose every program does what its source says: `echo` prints its input,
/// `<n> of 7` prints that many sevens. Each execution it is asked for is kept.
#[derive(Clone, Default)]
struct FakeJudge {
    asked: Arc<Mutex<Vec<Value>>>,
    down: Arc<AtomicBool>,
    /// while set, what it is asked for goes on running
    slow: Arc<AtomicBool>,
}

impl FakeJudge {
    async fn start(&self) -> String {
        let keep = |State(j): State<FakeJudge>, Json(body): Json<Value>| async move {
            if j.down.load(Ordering::SeqCst) {
                return (StatusCode::SERVICE_UNAVAILABLE, Json(json!({"detail": "the queue is full"})));
            }
            let mut asked = j.asked.lock().unwrap();
            asked.push(body);
            (StatusCode::ACCEPTED, Json(json!({"id": (asked.len() - 1).to_string()})))
        };
        let ran = |State(j): State<FakeJudge>, Path(n): Path<usize>| async move {
            if j.slow.load(Ordering::SeqCst) {
                return Json(json!({"status": "running", "compile": null, "runs": []}));
            }
            let asked = j.asked.lock().unwrap();
            let source = asked[n]["source"].as_str().unwrap();
            let sevens = source.lines().find_map(|l| l.trim().strip_suffix(" of 7")?.parse::<usize>().ok());
            let runs: Vec<Value> = asked[n]["runs"].as_array().unwrap().iter().map(|r| {
                let stdout = sevens.map_or_else(|| r["input"].as_str().unwrap().to_string(), |n| "7".repeat(n));
                json!({"id": r["id"], "outcome": "ok", "exit": 0, "signal": null, "ms": 1, "memoryKb": 1,
                       "stdout": stdout, "stderr": ""})
            }).collect();
            Json(json!({"status": "done", "compile": null, "runs": runs}))
        };
        let judged = |State(j): State<FakeJudge>, Path(n): Path<usize>| async move {
            let cases: Vec<Value> = j.asked.lock().unwrap()[n]["tests"].as_array().unwrap().iter()
                .map(|t| json!({"id": t["id"], "verdict": "AC", "ms": 2, "memoryKb": 2, "message": null}))
                .collect();
            Json(json!({"status": "done", "verdict": "AC", "message": null, "cases": cases}))
        };
        let app = Router::new()
            .route("/executions", post(keep))
            .route("/executions/{n}", get(ran))
            .route("/submissions", post(keep))
            .route("/submissions/{n}", get(judged))
            .layer(DefaultBodyLimit::disable())
            .with_state(self.clone());
        let at = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", at.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(at, app).await.unwrap() });
        url
    }
}

/// Builds the project's tests, and answers what the last poll and the results say.
async fn build(ask: &Ask<'_>, id: &str) -> Value {
    let path = format!("/projects/{id}/build");
    let (status, said) = ask.go("POST", &path, None).await;
    assert_eq!(status, StatusCode::ACCEPTED, "{said}");
    let started = std::time::Instant::now();
    while ask.go("GET", &format!("{path}?progress=true"), None).await.1["state"] == "running" {
        assert!(started.elapsed().as_secs() < 120, "the build never ended");
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    }
    ask.go("GET", &path, None).await.1
}

/// A project with nothing left to do but run its tests.
async fn finished(ask: &Ask<'_>, name: &str, tests: Value) -> String {
    let id = created(ask.app, ask.user.unwrap(), name).await;
    let whole = json!({
        "meta": {"title": "Echo", "timeMs": 1000, "memoryMb": 256},
        "doc": {"statement": "Say it.", "input": "n", "output": "n"},
        "solution": {"lang": "python3", "code": "echo"},
        "tests": tests,
    });
    let (status, said) = ask.go("PATCH", &format!("/projects/{id}"), Some(whole)).await;
    assert_eq!(status, StatusCode::OK, "{said}");
    id
}

#[tokio::test]
async fn a_build_is_read_by_the_start_of_its_files_and_packaged_with_the_whole_of_them() {
    let judge = FakeJudge::default();
    let Some(app) = service_with(&judge.start().await).await else { return };
    let ann = Ask::new(&app, ANN);
    let id = finished(&ann, "built", json!([
        {"id": "typed", "origin": "manual", "sample": true, "input": "5\n"},
        {"id": "long", "origin": "script", "lang": "python3", "code": "5000 of 7"},
    ])).await;

    let got = build(&ann, &id).await;
    assert_eq!((got["state"].as_str(), got["done"].as_i64()), (Some("done"), Some(2)), "{got}");
    let long = got["tests"].as_array().unwrap().iter().find(|t| t["id"] == "long").unwrap();
    assert_eq!((long["input"].as_str().map(str::len), long["inputBytes"].as_i64()), (Some(1024), Some(5000)));
    assert_eq!((long["answer"].as_str().map(str::len), long["answerBytes"].as_i64()), (Some(1024), Some(5000)));
    assert_eq!((long["verdict"].as_str(), long["stale"].as_bool(), long["ms"].as_i64()), (Some("AC"), Some(false), Some(2)));
    let (_, ready) = ann.go("GET", &format!("/projects/{id}/readiness"), None).await;
    // it has no validator, which is worth a warning and stops nothing
    assert_eq!((&ready["ready"], ready["issues"].as_array().map(Vec::len)), (&json!(true), Some(1)));
    assert_eq!((ready["issues"][0]["level"].as_str(), ready["issues"][0]["section"].as_str()), (Some("warning"), Some("validator")));

    let inside = Ask { internal: true, ..Ask::new(&app, ANN) };
    let (_, pkg) = inside.go("GET", &format!("/projects/{id}/package"), None).await;
    assert_eq!(pkg["tests"][1]["input"].as_str(), Some("7".repeat(5000).as_str()));
    assert_eq!(pkg["tests"][1]["answer"], pkg["tests"][1]["input"]);

    let saved = ann.go("GET", &format!("/projects/{id}"), None).await.1;
    assert_eq!(pkg["revision"], saved["revision"]);
    published(&id, "AOJ-P901").await;
    ann.go("PATCH", &format!("/projects/{id}"), Some(json!({"name": "renamed"}))).await;
    assert_eq!(ann.go("GET", &format!("/projects/{id}"), None).await.1["published"]["edited"], json!(true));
}

/// Runs again on what it left, as it runs once on a database from before accounts kept templates.
#[tokio::test]
async fn templates_that_projects_held_move_to_their_owners_and_none_is_lost() {
    let Some(app) = service().await else { return };
    let cat = Ask::new(&app, CAT);
    let db = sqlx::PgPool::connect(&std::env::var("LABS_TEST_DATABASE_URL").unwrap()).await.unwrap();
    let made = |kind: &str, name: &str, code: &str| json!({"id": "t", "kind": kind, "name": name, "about": "", "lang": "python3", "code": code});
    let long = "n".repeat(60);
    let held = [
        json!([made("generator", "Tree", "a"), made("checker", "Tree", "a"), made("generator", &long, "a")]),
        // a copy of the first, in which one was then changed, and one is new
        json!([made("generator", "Tree", "a"), made("generator", "tree", "b"), made("generator", &long, "b")]),
    ];
    let mut paths = Vec::new();
    for templates in held {
        let (_, p) = cat.go("POST", "/projects", Some(json!({"name": "holds some"}))).await;
        let id = p["id"].as_str().unwrap().to_string();
        sqlx::query("UPDATE labs.projects SET doc = jsonb_set(doc, '{templates}', $2) WHERE id = $1")
            .bind(&id).bind(templates).execute(&db).await.unwrap();
        paths.push(format!("/projects/{id}"));
    }
    for _ in 0..2 {
        sqlx::raw_sql(include_str!("../migrations/0003_templates_to_accounts.sql")).execute(&db).await.unwrap();
    }
    let kept: Vec<(String, String, String)> =
        sqlx::query_as("SELECT kind, name, source FROM public.code_templates WHERE user_id = $1 ORDER BY id")
            .bind(CAT).fetch_all(&db).await.unwrap();
    let row = |kind: &str, name: &str, code: &str| (kind.to_string(), name.to_string(), code.to_string());
    assert_eq!(kept, [
        row("generator", "Tree", "a"), row("checker", "Tree", "a"), row("generator", &long, "a"),
        row("generator", "tree (2)", "b"), row("generator", &format!("{} (2)", "n".repeat(56)), "b"),
    ]);
    for path in paths {
        assert!(cat.go("GET", &path, None).await.1.get("templates").is_none());
    }
    db.close().await;
}

#[tokio::test]
async fn a_build_that_stops_short_leaves_no_earlier_pass_to_publish() {
    let judge = FakeJudge::default();
    let Some(app) = service_with(&judge.start().await).await else { return };
    let ann = Ask::new(&app, ANN);
    let id = finished(&ann, "stopped", json!([{"id": "a", "origin": "manual", "sample": true, "input": "5\n"}])).await;
    build(&ann, &id).await;
    let ready = format!("/projects/{id}/readiness");
    assert_eq!(ann.go("GET", &ready, None).await.1["ready"], json!(true));

    judge.down.store(true, Ordering::SeqCst);
    let got = build(&ann, &id).await;
    assert_eq!((got["state"].as_str(), got["message"].as_str()),
               (Some("failed"), Some("the judge refused the run: the queue is full")));
    // it got as far as the test's input, which is kept
    assert_eq!((&got["tests"][0]["input"], &got["tests"][0]["verdict"]), (&json!("5\n"), &Value::Null));
    assert_eq!(ann.go("GET", &ready, None).await.1["ready"], json!(false));
}

#[tokio::test]
async fn an_account_builds_two_projects_at_once_and_they_take_turns_on_the_judge() {
    let judge = FakeJudge::default();
    let Some(app) = service_with(&judge.start().await).await else { return };
    let (bob, cat) = (Ask::new(&app, BOB), Ask::new(&app, CAT));
    let script = json!([{"id": "a", "origin": "script", "lang": "python3", "code": "1 of 7"}]);
    judge.slow.store(true, Ordering::SeqCst);
    let mut ids = Vec::new();
    for name in ["one", "two", "three"] {
        ids.push(finished(&bob, name, script.clone()).await);
    }
    let paths: Vec<String> = ids.iter().map(|id| format!("/projects/{id}/build")).collect();
    // all asked for in the same moment
    let (a, b, c) = tokio::join!(
        bob.go("POST", &paths[0], None), bob.go("POST", &paths[1], None), bob.go("POST", &paths[2], None));
    let mut said = [a.0, b.0, c.0];
    said.sort();
    assert_eq!(said, [StatusCode::ACCEPTED, StatusCode::ACCEPTED, StatusCode::TOO_MANY_REQUESTS]);
    // it is each account's own
    let other = finished(&cat, "another's", script).await;
    assert_eq!(cat.go("POST", &format!("/projects/{other}/build"), None).await.0, StatusCode::ACCEPTED);
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    assert_eq!(judge.asked.lock().unwrap().len(), 1, "one program at a time");
    judge.slow.store(false, Ordering::SeqCst);
    for path in paths.iter().chain([&format!("/projects/{other}/build")]) {
        let started = std::time::Instant::now();
        while bob.go("GET", &format!("{path}?progress=true"), None).await.1["state"] == "running" {
            assert!(started.elapsed().as_secs() < 60, "the build never ended");
            tokio::time::sleep(std::time::Duration::from_millis(5)).await;
        }
    }
}

#[tokio::test]
async fn scripts_stop_being_run_once_the_tests_have_no_more_room() {
    let judge = FakeJudge::default();
    let Some(app) = service_with(&judge.start().await).await else { return };
    let ann = Ask::new(&app, ANN);
    // four runs of the first come to 120 MB, and the second goes past the 128
    let script = |id: usize, bytes: usize| json!({"id": format!("t{id}"), "origin": "script", "lang": "python3", "code": format!("{bytes} of 7")});
    let tests = json!([script(1, 30 << 20), script(2, 30 << 20), script(3, 30 << 20), script(4, 30 << 20), script(5, (30 << 20) + 1), script(6, 1)]);
    let id = finished(&ann, "too much", tests).await;
    let got = build(&ann, &id).await;
    assert_eq!((got["state"].as_str(), got["message"].as_str()), (Some("failed"), Some("the tests come to more than 128 MB")));
    assert_eq!(judge.asked.lock().unwrap().len(), 2);
}

#[tokio::test]
async fn uploads_at_the_same_moment_share_the_room_there_is() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "crowded").await;
    let ann = Ask::new(&app, ANN);
    let limits = &crate::vocab::labs().files;
    let png = json!({"name": "a.png", "type": "image/png", "data": B64.encode(vec![7; limits.max_bytes])});
    let files = format!("/projects/{id}/files");
    let fit = limits.total_bytes / limits.max_bytes;
    for _ in 1..fit {
        assert_eq!(ann.go("POST", &files, Some(png.clone())).await.0, StatusCode::CREATED);
    }
    // there is room for one more, and three ask for it
    let (a, b, c) = tokio::join!(
        ann.go("POST", &files, Some(png.clone())),
        ann.go("POST", &files, Some(png.clone())),
        ann.go("POST", &files, Some(png.clone())),
    );
    let mut got = [a.0, b.0, c.0];
    got.sort();
    assert_eq!(got, [StatusCode::CREATED, StatusCode::PAYLOAD_TOO_LARGE, StatusCode::PAYLOAD_TOO_LARGE]);
}

#[tokio::test]
async fn only_the_api_speaks_for_a_member() {
    let Some(app) = service().await else { return };
    let mut ask = Ask::new(&app, ANN);
    ask.key = "wrong";
    assert_eq!(ask.go("GET", "/projects", None).await, (StatusCode::UNAUTHORIZED, json!({"detail": "not from the API"})));
    let ask = Ask { app: &app, user: None, internal: false, key: KEY };
    assert_eq!(ask.go("GET", "/projects", None).await, (StatusCode::UNAUTHORIZED, json!({"detail": "sign in first"})));
}

#[tokio::test]
async fn a_stranger_cannot_tell_a_project_is_there() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "hidden").await;
    let cat = Ask::new(&app, CAT);
    let path = format!("/projects/{id}");
    for (method, body) in [("GET", None), ("PATCH", Some(json!({"name": "x"}))), ("DELETE", None)] {
        let (status, said) = cat.go(method, &path, body).await;
        assert_eq!((status, said["detail"].as_str()), (StatusCode::NOT_FOUND, Some("no project with that id")), "{method}");
    }
    let (_, list) = cat.go("GET", "/projects", None).await;
    assert!(list.as_array().unwrap().iter().all(|p| p["id"] != id.as_str()));
}

#[tokio::test]
async fn a_coauthor_writes_the_project_but_only_the_owner_credits_deletes_or_publishes() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "together").await;
    let path = format!("/projects/{id}");
    let ann = Ask::new(&app, ANN);
    let bob = Ask::new(&app, BOB);

    let (status, said) = ann.go("PATCH", &path, Some(json!({"meta": {"coauthors": ["nobody-here"]}}))).await;
    assert_eq!((status, said["detail"].as_str()), (StatusCode::UNPROCESSABLE_ENTITY, Some("no member goes by nobody-here")));
    assert_eq!(ann.go("PATCH", &path, Some(json!({"meta": {"coauthors": ["BOB"]}}))).await.0, StatusCode::OK);

    let (status, p) = bob.go("GET", &path, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!((p["role"].as_str(), p["owner"].as_str()), (Some("coauthor"), Some("ann")));
    assert_eq!(p["meta"]["coauthors"], json!(["bob"]));
    let (_, list) = bob.go("GET", "/projects", None).await;
    assert!(list.as_array().unwrap().iter().any(|p| p["id"] == id.as_str()));

    assert_eq!(bob.go("PATCH", &path, Some(json!({"name": "renamed by bob"}))).await.0, StatusCode::OK);
    // the list unchanged is no change, so a coauthor's save of meta goes through
    assert_eq!(bob.go("PATCH", &path, Some(json!({"meta": {"coauthors": ["bob"], "title": "T"}}))).await.0, StatusCode::OK);
    let (status, said) = bob.go("PATCH", &path, Some(json!({"meta": {"coauthors": []}}))).await;
    assert_eq!((status, said["detail"].as_str()), (StatusCode::FORBIDDEN, Some("only the owner changes who writes the project")));
    assert_eq!(bob.go("DELETE", &path, None).await.0, StatusCode::FORBIDDEN);

    let bob_inside = Ask { internal: true, ..Ask::new(&app, BOB) };
    assert_eq!(bob_inside.go("GET", &format!("{path}/package"), None).await.0, StatusCode::FORBIDDEN);

}

#[tokio::test]
async fn a_patch_keeps_what_it_does_not_name_and_counts_a_revision() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "revisions").await;
    let path = format!("/projects/{id}");
    let ann = Ask::new(&app, ANN);
    let (_, first) = ann.go("PATCH", &path, Some(json!({"doc": {"statement": "Sum them."}}))).await;
    let (_, second) = ann.go("PATCH", &path, Some(json!({"name": "renamed"}))).await;
    assert_eq!((first["revision"].as_i64(), second["revision"].as_i64()), (Some(2), Some(3)));
    let (_, p) = ann.go("GET", &path, None).await;
    assert_eq!((p["name"].as_str(), p["doc"]["statement"].as_str()), (Some("renamed"), Some("Sum them.")));

    let (status, _) = ann.go("PATCH", &path, Some(json!({"tests": "not a list"}))).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn an_operator_reads_a_published_project_and_changes_nothing_of_it() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "looked over").await;
    let path = format!("/projects/{id}");
    let (ann, opal, cat) = (Ask::new(&app, ANN), Ask::new(&app, OPAL), Ask::new(&app, CAT));
    let picture = json!({"name": "a.png", "type": "image/png", "data": "AAAA"});
    let file = ann.go("POST", &format!("{path}/files"), Some(picture.clone())).await.1["id"].as_str().unwrap().to_string();
    let reads = ["".to_string(), "/build".into(), "/build?progress=true".into(), "/readiness".into(), "/standing".into(), format!("/files/{file}")];

    // a draft is its writers' alone
    for read in &reads {
        assert_eq!(opal.raw("GET", &format!("{path}{read}"), None).await.0, StatusCode::NOT_FOUND, "{read}");
    }
    published(&id, "AOJ-P901").await;
    for read in &reads {
        assert_eq!(opal.raw("GET", &format!("{path}{read}"), None).await.0, StatusCode::OK, "{read}");
        assert_eq!(cat.raw("GET", &format!("{path}{read}"), None).await.0, StatusCode::NOT_FOUND, "{read}");
    }
    let seen = opal.go("GET", &path, None).await.1;
    assert_eq!((&seen["role"], &seen["owner"]), (&json!("viewer"), &json!("ann")));
    assert_eq!(opal.go("GET", "/projects", None).await.1, json!([]));

    for (method, at, body) in [
        ("PATCH", String::new(), Some(json!({"name": "mine"}))),
        ("DELETE", String::new(), None),
        ("POST", "/duplicate".into(), None),
        ("POST", "/build".into(), Some(json!({}))),
        ("POST", "/files".into(), Some(picture)),
        ("DELETE", format!("/files/{file}"), None),
    ] {
        assert_eq!(opal.raw(method, &format!("{path}{at}"), body).await.0, StatusCode::NOT_FOUND, "{method} {at}");
    }
    let trusted = Ask { internal: true, ..Ask::new(&app, OPAL) };
    assert_eq!(trusted.raw("GET", &format!("{path}/package"), None).await.0, StatusCode::NOT_FOUND);
    let after = ann.go("GET", &path, None).await.1;
    assert_eq!((&after["name"], &after["revision"]), (&seen["name"], &seen["revision"]));
}

#[tokio::test]
async fn a_published_project_is_unpublished_before_it_is_deleted() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "published").await;
    let path = format!("/projects/{id}");
    let ann = Ask::new(&app, ANN);
    assert_eq!(ann.go("PUT", &format!("{path}/published"), None).await.0, StatusCode::NOT_FOUND);
    published(&id, "AOJ-P901").await;
    let (_, p) = ann.go("GET", &path, None).await;
    // test.sh files AOJ-P901 as approved and in the problemset, with a newer version that waits
    assert_eq!(p["published"], json!({"code": "AOJ-P901", "approved": true, "waiting": true, "withdrawn": false, "edited": false}));
    // the validator is no part of what is published
    let validator = json!({"lang": "python3", "code": "x", "reads": "stdin", "on": true});
    assert_eq!(ann.go("PATCH", &path, Some(json!({"validator": validator}))).await.0, StatusCode::OK);
    assert_eq!(ann.go("GET", &path, None).await.1["published"]["edited"], json!(false));
    // an edit is not public until it is published in its turn
    ann.go("PATCH", &path, Some(json!({"name": "renamed"}))).await;
    assert_eq!(ann.go("GET", &path, None).await.1["published"]["edited"], json!(true));
    published(&id, "AOJ-P901").await;
    assert_eq!(ann.go("GET", &path, None).await.1["published"]["edited"], json!(false));

    let (status, said) = ann.go("DELETE", &path, None).await;
    assert_eq!((status, said["detail"].as_str()), (StatusCode::CONFLICT, Some("unpublish the problem before deleting its project")));
    assert_eq!(ann.go("GET", &path, None).await.0, StatusCode::OK);
}

#[tokio::test]
async fn a_withdrawn_project_keeps_its_code_and_may_be_deleted() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "withdrawn").await;
    let path = format!("/projects/{id}");
    let ann = Ask::new(&app, ANN);
    published(&id, "AOJ-P902").await;
    let (_, p) = ann.go("GET", &path, None).await;
    assert_eq!(p["published"], json!({"code": "AOJ-P902", "approved": false, "waiting": false, "withdrawn": true, "edited": false}));
    let (_, shelf) = ann.go("GET", "/projects", None).await;
    let listed = shelf.as_array().unwrap().iter().find(|s| s["id"] == json!(id)).unwrap();
    assert_eq!(listed["published"]["withdrawn"], json!(true));

    assert_eq!(ann.go("DELETE", &path, None).await.0, StatusCode::NO_CONTENT);
    assert_eq!(ann.go("GET", &path, None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_project_not_ready_is_not_packaged_and_says_why() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "unready").await;
    let inside = Ask { internal: true, ..Ask::new(&app, ANN) };
    let (status, said) = inside.go("GET", &format!("/projects/{id}/package"), None).await;
    assert_eq!((status, said["detail"].as_str()), (StatusCode::CONFLICT, Some("not ready to publish")));
    let (_, ready) = Ask::new(&app, ANN).go("GET", &format!("/projects/{id}/readiness"), None).await;
    assert_eq!(ready["ready"], json!(false));
    assert_eq!(said["issues"], ready["issues"]);
}

#[tokio::test]
async fn a_picture_is_kept_under_a_free_name_and_served_as_one_that_runs_nothing() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "pictures").await;
    let files = format!("/projects/{id}/files");
    let ann = Ask::new(&app, ANN);
    let png = json!({"name": "tree.png", "type": "image/png", "data": B64.encode(b"\x89PNG-ish"), "w": 2, "h": 1});

    let (status, first) = ann.go("POST", &files, Some(png.clone())).await;
    assert_eq!(status, StatusCode::CREATED, "{first}");
    let (_, second) = ann.go("POST", &files, Some(png)).await;
    assert_eq!((first["name"].as_str(), second["name"].as_str()), (Some("tree.png"), Some("tree-2.png")));

    assert_eq!(first["revision"], 2);
    assert_eq!(second["revision"], 3);
    let file = format!("{files}/{}", first["id"].as_str().unwrap());
    let (status, bytes, headers) = ann.raw("GET", &file, None).await;
    assert_eq!((status, bytes.as_slice()), (StatusCode::OK, b"\x89PNG-ish".as_slice()));
    assert!(headers[header::CONTENT_SECURITY_POLICY].to_str().unwrap().contains("sandbox"));
    assert_eq!(Ask::new(&app, CAT).raw("GET", &file, None).await.0, StatusCode::NOT_FOUND);

    let (status, deleted) = ann.go("DELETE", &file, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(deleted["revision"], 4);
    let script = json!({"name": "x.html", "type": "text/html", "data": B64.encode(b"<script>")});
    assert_eq!(ann.go("POST", &files, Some(script)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn a_copy_is_the_copier_s_own_with_the_pictures_and_none_of_the_credit() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "original").await;
    let ann = Ask::new(&app, ANN);
    ann.go("PATCH", &format!("/projects/{id}"), Some(json!({"meta": {"coauthors": ["bob"]}}))).await;
    let png = json!({"name": "a.png", "type": "image/png", "data": B64.encode(b"png")});
    ann.go("POST", &format!("/projects/{id}/files"), Some(png)).await;

    let (status, copy) = Ask::new(&app, BOB).go("POST", &format!("/projects/{id}/duplicate"), None).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!((copy["role"].as_str(), copy["owner"].as_str()), (Some("owner"), Some("bob")));
    assert_eq!(copy["name"].as_str(), Some("original (copy)"));
    assert_eq!(copy["files"][0]["name"].as_str(), Some("a.png"));
    assert_eq!(copy["meta"]["coauthors"], json!([]));
    assert_eq!(ann.go("GET", &format!("/projects/{}", copy["id"].as_str().unwrap()), None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn invalid_patches_do_not_change_the_document_or_credits() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "invalid patches").await;
    let path = format!("/projects/{id}");
    let ann = Ask::new(&app, ANN);
    for body in [
        json!({"tests": [{"id":"a"}, {"id":"a"}]}),
        json!({"tests": [{"id":"custom"}]}),
        json!({"tests": [{"id":"  "}]}),
        json!({"tests": [{"id":"a".repeat(65)}]}),
        json!({"doc": {"statement": "bad\0text"}}),
    ] {
        assert_eq!(ann.go("PATCH", &path, Some(body)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    }
    let typed = |n: usize| json!({"id": n.to_string(), "input": "x".repeat(2 * 1024 * 1024)});
    let big = json!({"meta":{"coauthors":["bob"]}, "tests": (0..4).map(typed).collect::<Vec<_>>()});
    assert_eq!(ann.go("PATCH", &path, Some(big)).await.0, StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(Ask::new(&app, BOB).go("GET", &path, None).await.0, StatusCode::NOT_FOUND);
    assert_eq!(ann.go("GET", &path, None).await.1["revision"], 1);
}

#[tokio::test]
async fn progress_omits_test_payloads_and_checks_project_access() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "progress").await;
    let path = format!("/projects/{id}/build");
    let poll = format!("{path}?progress=true");
    let ann = Ask::new(&app, ANN);
    let (status, progress) = ann.go("GET", &poll, None).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(progress["state"], "idle");
    assert!(progress.get("tests").is_none());
    let (_, mut full) = ann.go("GET", &path, None).await;
    assert_eq!(full.as_object_mut().unwrap().remove("tests"), Some(json!([])));
    assert_eq!(progress, full);
    assert_eq!(Ask::new(&app, CAT).go("GET", &poll, None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_build_has_its_tests_in_the_order_the_project_has_them() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "in order").await;
    let ann = Ask::new(&app, ANN);
    ann.go("PATCH", &format!("/projects/{id}"), Some(json!({"tests": [{"id": "z"}, {"id": "a"}, {"id": "m"}]}))).await;
    let db = store::connect(&std::env::var("LABS_TEST_DATABASE_URL").unwrap()).await.unwrap();
    let built = |test: &str| store::BuildRow { project_id: id.clone(), test_id: test.into(), ..Default::default() };
    store::save_builds(&db, &["m", "a", "z"].map(built)).await.unwrap();
    let got = ann.go("GET", &format!("/projects/{id}/build"), None).await.1;
    let ids: Vec<&str> = got["tests"].as_array().unwrap().iter().map(|t| t["id"].as_str().unwrap()).collect();
    assert_eq!(ids, ["z", "a", "m"]);
}

#[tokio::test]
async fn a_long_file_is_answered_by_its_start_and_downloads_whole() {
    let Some(app) = service().await else { return };
    let id = created(&app, ANN, "long files").await;
    let ann = Ask::new(&app, ANN);
    let tests = json!({"tests": [{"id": "small"}, {"id": "big", "origin": "script", "seed": "7"}]});
    ann.go("PATCH", &format!("/projects/{id}"), Some(tests)).await;
    let big = "é".repeat(5000);
    let db = store::connect(&std::env::var("LABS_TEST_DATABASE_URL").unwrap()).await.unwrap();
    let built = store::BuildRow { project_id: id.clone(), test_id: "big".into(), input: big.clone(), ..Default::default() };
    store::save_builds(&db, &[built]).await.unwrap();

    let path = format!("/projects/{id}/build");
    let row = ann.go("GET", &path, None).await.1["tests"][0].clone();
    assert_eq!((row["input"].as_str().unwrap().len(), row["inputBytes"].as_u64()), (1024, Some(10_000)));
    let (status, got, headers) = ann.raw("GET", &format!("{path}/big/input"), None).await;
    assert_eq!((status, got), (StatusCode::OK, big.into_bytes()));
    assert_eq!(headers[header::CONTENT_DISPOSITION], "attachment; filename=\"test-2-input.txt\"");
    // no answer yet, no such file, and nobody else's to read
    for file in ["big/answer", "big/fingerprint", "small/input"] {
        assert_eq!(ann.go("GET", &format!("{path}/{file}"), None).await.0, StatusCode::NOT_FOUND, "{file}");
    }
    assert_eq!(Ask::new(&app, CAT).go("GET", &format!("{path}/big/input"), None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn stale_writes_cannot_replace_a_saved_section() {
    let Some(app) = service().await else { return };
    let ann = Ask::new(&app, ANN);
    let id = created(&app, ANN, "concurrent").await;
    let path = format!("/projects/{id}");
    let (_, original) = ann.go("GET", &path, None).await;
    let patch = |text| Some(json!({"revision": original["revision"], "doc": {"input": text}}));
    assert_eq!(ann.go("PATCH", &path, patch("first")).await.0, StatusCode::OK);
    assert_eq!(ann.go("PATCH", &path, patch("stale")).await.0, StatusCode::CONFLICT);
    assert_eq!(ann.go("GET", &path, None).await.1["doc"]["input"], "first");
}

/// A co-author's page may be older than the owner's last word on who writes the project.
#[tokio::test]
async fn a_save_from_an_older_page_is_a_conflict_whoever_was_credited_since() {
    let Some(app) = service().await else { return };
    let (ann, bob) = (Ask::new(&app, ANN), Ask::new(&app, BOB));
    let id = created(&app, ANN, "credits").await;
    let path = format!("/projects/{id}");
    assert_eq!(ann.go("PATCH", &path, Some(json!({"meta": {"coauthors": ["bob"]}}))).await.0, StatusCode::OK);
    let opened = bob.go("GET", &path, None).await.1["revision"].clone();
    assert_eq!(ann.go("PATCH", &path, Some(json!({"meta": {"coauthors": ["bob", "cat"]}}))).await.0, StatusCode::OK);
    for credited in [json!(["bob"]), json!(["a-handle-since-changed"])] {
        let (status, said) = bob.go("PATCH", &path, Some(json!({"revision": opened, "meta": {"title": "T", "coauthors": credited}}))).await;
        assert_eq!(status, StatusCode::CONFLICT, "{said}");
    }
}

#[tokio::test]
async fn a_writer_is_told_who_saved_last_and_of_what_happened_since() {
    let Some(app) = service_with(&FakeJudge::default().start().await).await else { return };
    let (ann, bob) = (Ask::new(&app, ANN), Ask::new(&app, BOB));
    let id = finished(&ann, "together", json!([{"id": "a", "input": "1", "sample": true}])).await;
    let path = format!("/projects/{id}");
    ann.go("PATCH", &path, Some(json!({"meta": {"title": "T", "coauthors": ["bob"]}}))).await;
    let by = async || ann.go("GET", &path, None).await.1["savedBy"].clone();
    assert_eq!(by().await, "ann");
    let (_, before) = ann.go("GET", &format!("{path}/standing"), None).await;
    assert_eq!((&before["built"], &before["published"]), (&Value::Null, &Value::Null));

    let picture = json!({"name": "a.png", "type": "image/png", "data": "AAAA"});
    let file = bob.go("POST", &format!("{path}/files"), Some(picture)).await.1["id"].as_str().unwrap().to_string();
    assert_eq!(by().await, "bob");
    ann.go("PATCH", &path, Some(json!({"name": "ours"}))).await;
    assert_eq!(by().await, "ann");
    bob.go("DELETE", &format!("{path}/files/{file}"), None).await;
    assert_eq!(by().await, "bob");
    build(&bob, &id).await;

    let (_, after) = ann.go("GET", &format!("{path}/standing"), None).await;
    assert_eq!(after["revision"].as_i64(), before["revision"].as_i64().map(|r| r + 3));
    assert!(after["built"].is_string());
}

#[tokio::test]
async fn each_part_of_a_project_is_only_so_long_and_a_refusal_names_the_part() {
    let Some(app) = service().await else { return };
    let ann = Ask::new(&app, ANN);
    let path = format!("/projects/{}", created(&app, ANN, "long").await);
    let most = crate::vocab::limits();
    let test = |sample: bool, input: usize| json!({"id": format!("{sample}{input}"), "sample": sample, "input": "7".repeat(input)});
    // a limit in characters is not one in bytes
    let fits = json!({"doc": {"statement": "é".repeat(most.prose)}, "tests": [test(false, most.typed_bytes)]});
    let (status, said) = ann.go("PATCH", &path, Some(fits)).await;
    assert_eq!(status, StatusCode::OK, "{said}");
    for (body, why) in [
        (json!({"doc": {"notes": "x".repeat(most.prose + 1)}}), "the notes section is over 20,000 characters"),
        (json!({"tests": [test(true, 1), test(false, 1), test(false, most.typed_bytes + 1)]}), "the input of T2 is over 2 MB"),
        (json!({"solution": {"lang": "rust", "code": "x".repeat(most.code_bytes + 1)}}), "the reference solution is over 64 kB"),
        (json!({"checker": {"eps": "1".repeat(201)}}), "checker has a value over 200 characters"),
        (json!({"meta": {"title": "x", "coauthors": vec!["bob"; most.coauthors + 1]}}), "a project has at most 10 co-authors"),
    ] {
        let (status, said) = ann.go("PATCH", &path, Some(body)).await;
        assert_eq!((status, said["detail"].as_str()), (StatusCode::UNPROCESSABLE_ENTITY, Some(why)));
    }
}

#[tokio::test]
async fn an_account_keeps_only_so_many_projects_however_they_are_made() {
    let Some(app) = service().await else { return };
    // nobody else's tests make projects for this one
    let many = Ask::new(&app, 901);
    let most = crate::vocab::limits().projects;
    let mut id = String::new();
    for n in 0..most - 1 {
        id = created(&app, 901, &format!("p{n}")).await;
    }
    let (copy, new) = (format!("/projects/{id}/duplicate"), json!({"name": "last"}));
    // there is room for one more, and two ask for it
    let (a, b) = tokio::join!(many.go("POST", &copy, None), many.go("POST", "/projects", Some(new)));
    let mut got = [a.0, b.0];
    got.sort();
    assert_eq!(got, [StatusCode::CREATED, StatusCode::CONFLICT]);
    assert_eq!(many.go("DELETE", &format!("/projects/{id}"), None).await.0, StatusCode::NO_CONTENT);
    created(&app, 901, "in its place").await;
}

#[tokio::test]
async fn nothing_more_is_built_once_an_account_s_other_projects_are_full() {
    let judge = FakeJudge::default();
    let Some(app) = service_with(&judge.start().await).await else { return };
    let ask = Ask::new(&app, 902);
    let id = finished(&ask, "small", json!([{"id": "a", "origin": "manual", "input": "5\n"}])).await;
    let big = created(&app, 902, "big").await;
    let db = store::connect(&std::env::var("LABS_TEST_DATABASE_URL").unwrap()).await.unwrap();
    sqlx::query("INSERT INTO labs.builds (project_id, test_id, fingerprint, input) SELECT $1, n::text, '', repeat('7', $2) FROM generate_series(1, 4) n")
        .bind(&big)
        .bind((crate::vocab::limits().built_bytes / 4) as i32)
        .execute(&db)
        .await
        .unwrap();
    let (status, said) = ask.go("POST", &format!("/projects/{id}/build"), None).await;
    assert_eq!(status, StatusCode::CONFLICT, "{said}");
    // its own tests do not count against it: they are what a run replaces
    ask.go("DELETE", &format!("/projects/{big}"), None).await;
    assert_eq!(build(&ask, &id).await["state"], "done");
}
