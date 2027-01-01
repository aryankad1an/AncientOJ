//! Labs over HTTP. Only the API calls it: every request carries the shared
//! key and the member it acts for, and refusals are `{detail}` as the API's
//! own are.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, FromRequestParts, Path, Query, State};
use axum::http::request::Parts;
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use serde::Deserialize;
use serde_json::{Map, Value, json};

use crate::build;
use crate::judge::Judge;
use crate::limits;
use crate::model::{self, Doc, KEYS};
use crate::rules::review::{Built, Level, Missing, progress_of, readiness, ready};
use crate::store::{self, BuildHead, BuildRow, Db, FileRow, Head, ProjectRow, Role};
use crate::vocab;

pub struct App {
    pub db: Db,
    pub judge: Judge,
    pub key: String,
}

type Shared = Arc<App>;

/// The most a project's document may hold, its tests' inputs included.
const MAX_DOC: usize = 8 * 1024 * 1024;

pub fn router(app: Shared) -> Router {
    Router::new()
        .route("/health", get(|| async { Json(json!({"status": "ok"})) }))
        .route("/projects", get(list).post(create))
        .route("/projects/{id}", get(read).patch(patch).delete(remove))
        .route("/projects/{id}/standing", get(standing))
        .route("/projects/{id}/duplicate", post(duplicate))
        .route("/projects/{id}/files", post(add_file))
        .route("/projects/{id}/files/{file}", get(file).delete(remove_file))
        .route("/projects/{id}/build", post(start_build).get(read_build))
        .route("/projects/{id}/build/{test}/{part}", get(build_file))
        .route("/projects/{id}/readiness", get(read_readiness))
        .route("/projects/{id}/package", get(package))
        .layer(DefaultBodyLimit::max(16 * 1024 * 1024))
        .with_state(app)
}

/* -------------------------------------------------------------- errors */

#[derive(Debug)]
pub struct Refusal(StatusCode, String, Option<Value>);

fn refuse(status: StatusCode, detail: impl Into<String>) -> Refusal {
    Refusal(status, detail.into(), None)
}

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        let mut body = json!({"detail": self.1});
        if let Some(extra) = self.2 {
            body["issues"] = extra;
        }
        (self.0, Json(body)).into_response()
    }
}

impl From<sqlx::Error> for Refusal {
    fn from(e: sqlx::Error) -> Refusal {
        eprintln!("labs: database: {e}");
        refuse(StatusCode::INTERNAL_SERVER_ERROR, "the labs database failed")
    }
}

type Answer<T> = Result<T, Refusal>;

const NO_PROJECT: &str = "no project with that id";

/* -------------------------------------------------------------- caller */

/// Who a request acts for, as the API vouches.
pub struct Caller {
    pub user: i64,
    pub internal: bool,
}

impl FromRequestParts<Shared> for Caller {
    type Rejection = Refusal;

    async fn from_request_parts(parts: &mut Parts, app: &Shared) -> Result<Caller, Refusal> {
        let h = |name: &str| parts.headers.get(name).and_then(|v| v.to_str().ok()).map(str::trim);
        if h("x-labs-key") != Some(app.key.as_str()) {
            return Err(refuse(StatusCode::UNAUTHORIZED, "not from the API"));
        }
        let user = h("x-labs-user")
            .and_then(|u| u.parse::<i64>().ok())
            .ok_or_else(|| refuse(StatusCode::UNAUTHORIZED, "sign in first"))?;
        Ok(Caller {
            user,
            internal: h("x-labs-internal") == Some("1"),
        })
    }
}

async fn access(app: &App, id: &str, who: &Caller) -> Answer<(ProjectRow, Role)> {
    store::role(&app.db, id, who.user)
        .await?
        .ok_or_else(|| refuse(StatusCode::NOT_FOUND, NO_PROJECT))
}

/// The same, for a call that has no use for the project's document.
async fn entry(app: &App, id: &str, who: &Caller) -> Answer<(Head, Role)> {
    store::head(&app.db, id, who.user)
        .await?
        .ok_or_else(|| refuse(StatusCode::NOT_FOUND, NO_PROJECT))
}

/// The project for a call that only reads it: its writers', or an operator's,
/// who is told apart by having no role in it.
async fn looking(app: &App, id: &str, who: &Caller) -> Answer<(ProjectRow, Option<Role>)> {
    if let Some((row, role)) = store::role(&app.db, id, who.user).await? {
        return Ok((row, Some(role)));
    }
    let row = store::overseen(&app.db, id, who.user)
        .await?
        .ok_or_else(|| refuse(StatusCode::NOT_FOUND, NO_PROJECT))?;
    Ok((row, None))
}

fn owner<T>((row, role): (T, Role), what: &str) -> Answer<T> {
    match role {
        Role::Owner => Ok(row),
        Role::Coauthor => Err(refuse(StatusCode::FORBIDDEN, format!("only the owner {what}"))),
    }
}

/* -------------------------------------------------------------- shapes */

fn file_json(f: &FileRow) -> Value {
    json!({
        "id": f.id, "name": f.name, "type": f.kind, "bytes": f.bytes, "w": f.w, "h": f.h,
        "added": f.added.to_string(),
        "url": format!("/api/labs/projects/{}/files/{}", f.project_id, f.id),
    })
}

/// What a build left, as the rules read it.
fn built_map(doc: &Doc, builds: &[BuildHead]) -> HashMap<String, Built> {
    let prints: HashMap<&str, String> = doc
        .tests
        .iter()
        .map(|t| (t.id.as_str(), build::fingerprint(doc, t)))
        .collect();
    builds
        .iter()
        .map(|r| {
            let b = Built {
                stale: build::stale(&r.fingerprint, prints.get(r.test_id.as_str()).map(String::as_str)),
                // one of nothing but blanks was turned down as it was built
                has_input: r.input_bytes > 0 && r.valid != Some(false),
                longest: r.input_bytes.max(r.answer_bytes.unwrap_or(0)) as usize,
                answered: r.answer_bytes.is_some(),
                valid: r.valid,
                fault: r.fault.clone(),
                verdict: r.verdict.clone(),
                message: r.message.clone(),
            };
            (r.test_id.clone(), b)
        })
        .collect()
}

/// A project's row in the list, and the head of its page.
async fn summaries(app: &App, who: &Caller, rows: &[ProjectRow], detail: bool) -> Answer<Vec<Value>> {
    let ids: Vec<String> = rows.iter().map(|r| r.id.clone()).collect();
    let files = store::files(&app.db, &ids).await?;
    let builds = store::build_heads(&app.db, &ids, 0).await?;
    let mut by_file: HashMap<String, Vec<FileRow>> = HashMap::new();
    let mut by_build: HashMap<String, Vec<BuildHead>> = HashMap::new();
    for file in files {
        by_file.entry(file.project_id.clone()).or_default().push(file);
    }
    for build in builds {
        by_build.entry(build.project_id.clone()).or_default().push(build);
    }
    let owners: Vec<i64> = rows.iter().map(|r| r.owner_id).collect();
    let handles = store::handles(&app.db, &owners).await?;
    let codes: Vec<String> = rows.iter().filter_map(|r| r.published_code.clone()).collect();
    let standing = store::standings(&app.db, &codes).await;
    Ok(rows
        .iter()
        .map(|r| {
            let doc = Doc::from_value(&r.doc);
            let files = by_file.remove(&r.id).unwrap_or_default();
            let names = files.iter().map(|f| f.name.clone()).collect::<Vec<_>>();
            let mine = by_build.remove(&r.id).unwrap_or_default();
            let (done, of) = progress_of(&doc, &names, &built_map(&doc, &mine));
            let published = r.published_code.as_ref().and_then(|code| {
                standing.get(code).map(|s| publication(code, s, r.published_at.is_some_and(|at| r.updated_at > at)))
            });
            let mut summary = json!({
                "id": r.id, "name": r.name, "kind": r.kind,
                "created": r.created_at.to_rfc3339(), "updated": r.updated_at.to_rfc3339(),
                "title": doc.meta.title,
                "owner": handles.get(&r.owner_id).cloned().unwrap_or_default(),
                "role": if r.owner_id == who.user { "owner" } else { "coauthor" },
                "done": done, "of": of,
                "published": published,
            });
            if detail {
                if let Value::Object(fields) = doc.to_value() {
                    summary.as_object_mut().unwrap().extend(fields);
                }
                summary["revision"] = json!(r.revision);
                summary["files"] = json!(files.iter().map(file_json).collect::<Vec<_>>());
            }
            summary
        })
        .collect())
}

fn publication(code: &str, status: &store::Standing, edited: bool) -> Value {
    json!({
        "code": code, "approved": status.approved, "waiting": status.waiting, "withdrawn": status.withdrawn,
        "edited": edited,
    })
}

async fn standing(State(app): State<Shared>, who: Caller, Path(id): Path<String>) -> Answer<Json<Value>> {
    let row = store::now(&app.db, &id, who.user).await?.ok_or_else(|| refuse(StatusCode::NOT_FOUND, NO_PROJECT))?;
    let status = store::Standing { approved: row.approved, waiting: row.waiting, withdrawn: row.withdrawn };
    Ok(Json(json!({
        "revision": row.revision, "built": row.built.map(|at| at.to_rfc3339()),
        "published": row.code.map(|code| publication(&code, &status, row.edited)),
    })))
}

async fn project_json(app: &App, who: &Caller, row: &ProjectRow) -> Answer<Value> {
    let mut out = summaries(app, who, std::slice::from_ref(row), true).await?.remove(0);
    let co = store::coauthors(&app.db, &row.id).await?;
    let handles = store::handles(&app.db, &co.iter().copied().chain(row.saved_by).collect::<Vec<_>>()).await?;
    out["meta"]["coauthors"] = json!(co.iter().filter_map(|u| handles.get(u)).collect::<Vec<_>>());
    out["savedBy"] = json!(row.saved_by.and_then(|u| handles.get(&u)));
    Ok(out)
}

/* ------------------------------------------------------------ projects */

#[derive(Deserialize)]
struct ShelfQuery {
    page: Option<i64>,
    per: Option<i64>,
    q: Option<String>,
    status: Option<String>,
    sort: Option<String>,
}

async fn list(State(app): State<Shared>, who: Caller, Query(args): Query<ShelfQuery>) -> Answer<Json<Value>> {
    if let Some(page) = args.page {
        let per = args.per.unwrap_or(20);
        let q = args.q.unwrap_or_default().trim().to_lowercase();
        let status = args.status.as_deref().unwrap_or("all");
        let sort = args.sort.as_deref().unwrap_or("recent");
        if !(1..=1_000_000).contains(&page) || !(1..=100).contains(&per) || q.chars().count() > 120 ||
            !matches!(status, "all" | "drafts" | "published" | "withdrawn") || !matches!(sort, "recent" | "name") {
            return Err(refuse(StatusCode::UNPROCESSABLE_ENTITY, "invalid project filters or page"));
        }
        let (rows, total, page, (drafts, published, withdrawn)) =
            store::list_page(&app.db, who.user, &q, status, sort, page, per).await?;
        return Ok(Json(json!({"items": summaries(&app, &who, &rows, false).await?,
            "total": total, "page": page, "pages": ((total + per - 1) / per).max(1),
            "drafts": drafts, "published": published, "withdrawn": withdrawn})));
    }
    let rows = store::list(&app.db, who.user).await?;
    Ok(Json(json!(summaries(&app, &who, &rows, false).await?)))
}

#[derive(Deserialize)]
struct NewProject {
    #[serde(default)]
    name: String,
    #[serde(default)]
    kind: Option<String>,
}

fn project_name(raw: &str) -> String {
    let name: String = raw.trim().chars().take(80).collect();
    if name.is_empty() { "Untitled project".into() } else { name }
}

/// Why a member with as many projects as an account keeps cannot start another.
fn full() -> Refusal {
    let most = vocab::limits().projects;
    refuse(StatusCode::CONFLICT, format!("you have {most} projects, as many as an account keeps. Delete one to make room"))
}

async fn create(State(app): State<Shared>, who: Caller, Json(body): Json<NewProject>) -> Answer<(StatusCode, Json<Value>)> {
    let kind = body.kind.unwrap_or_else(|| "problem".into());
    if kind != "problem" {
        return Err(refuse(StatusCode::UNPROCESSABLE_ENTITY, "a project is a problem"));
    }
    if body.name.contains('\0') {
        return Err(refuse(StatusCode::UNPROCESSABLE_ENTITY, "a name cannot contain NUL"));
    }
    let id = store::create(&app.db, who.user, &project_name(&body.name), &kind, &Doc::blank()).await?.ok_or_else(full)?;
    let (row, _) = access(&app, &id, &who).await?;
    Ok((StatusCode::CREATED, Json(project_json(&app, &who, &row).await?)))
}

#[derive(Deserialize)]
struct OpenQuery {
    #[serde(rename = "maxBytes")]
    max_bytes: Option<usize>,
}

async fn read(State(app): State<Shared>, who: Caller, Path(id): Path<String>, Query(args): Query<OpenQuery>) -> Answer<Json<Value>> {
    let (row, role) = looking(&app, &id, &who).await?;
    if args.max_bytes.is_some_and(|max| row.doc.to_string().len() > max) {
        return Err(refuse(StatusCode::PAYLOAD_TOO_LARGE, "This project has a large document. Open it explicitly to load the full editor."));
    }
    let mut out = project_json(&app, &who, &row).await?;
    if role.is_none() {
        out["role"] = json!("viewer");
    }
    Ok(Json(out))
}

fn has_nul(v: &Value) -> bool {
    match v {
        Value::String(s) => s.contains('\0'),
        Value::Array(a) => a.iter().any(has_nul),
        Value::Object(m) => m.iter().any(|(k, v)| k.contains('\0') || has_nul(v)),
        _ => false,
    }
}

async fn patch(State(app): State<Shared>, who: Caller, Path(id): Path<String>, Json(body): Json<Map<String, Value>>) -> Answer<Json<Value>> {
    let (row, role) = entry(&app, &id, &who).await?;
    let unprocessable = |m: String| refuse(StatusCode::UNPROCESSABLE_ENTITY, m);

    if body.values().any(has_nul) {
        return Err(unprocessable("a project cannot contain NUL".into()));
    }
    let mut keys = Map::new();
    for key in KEYS {
        let Some(v) = body.get(key) else { continue };
        let clean = model::normalize(key, v).ok_or_else(|| unprocessable(format!("{key} is not in the shape a project keeps")))?;
        if let Some(long) = limits::too_long(key, &clean) {
            return Err(unprocessable(long));
        }
        keys.insert(key.to_string(), clean);
    }
    if let Some(tests) = keys.get("tests").and_then(Value::as_array) {
        let most = vocab::defaults().max_tests;
        if tests.len() > most {
            return Err(unprocessable(format!("a project holds at most {most} tests")));
        }
        let mut ids = HashSet::new();
        for t in tests {
            let key = t["id"].as_str().unwrap_or_default();
            if key.trim().is_empty() || key.trim() != key || key.chars().count() > 64
                || key == "custom" || !ids.insert(key) {
                return Err(unprocessable("each test needs a unique id of 1–64 characters other than custom".into()));
            }
        }
    }
    let name = match body.get("name") {
        Some(Value::String(n)) => Some(project_name(n)),
        Some(_) => return Err(unprocessable("name is not text".into())),
        None => None,
    };

    let expected = body.get("revision").and_then(Value::as_i64).and_then(|n| i32::try_from(n).ok())
        .ok_or_else(|| unprocessable("a save needs the revision you opened".into()))?;
    let conflict = || refuse(StatusCode::CONFLICT, "somebody else saved the project since you opened it");
    // looked at before who is credited, which an older page has as it was
    if expected != row.revision {
        return Err(conflict());
    }

    let mut credits = None;
    // coauthors are named in meta and kept apart, as accounts
    if let Some(wanted) = body.get("meta").and_then(|m| m.get("coauthors")) {
        let wanted: Vec<String> = serde_json::from_value(wanted.clone())
            .map_err(|_| unprocessable("coauthors are a list of handles".into()))?;
        let most = vocab::limits().coauthors;
        if wanted.len() > most {
            return Err(unprocessable(format!("a project has at most {most} co-authors")));
        }
        let mut ids = Vec::new();
        for handle in wanted.iter().map(|h| h.trim()).filter(|h| !h.is_empty()) {
            let (user, _) = store::user_by_handle(&app.db, handle)
                .await?
                .ok_or_else(|| unprocessable(format!("no member goes by {handle}")))?;
            if user != row.owner_id && !ids.contains(&user) {
                ids.push(user);
            }
        }
        if ids != store::coauthors(&app.db, &id).await? {
            if role != Role::Owner {
                return Err(refuse(StatusCode::FORBIDDEN, "only the owner changes who writes the project"));
            }
            credits = Some(ids);
        }
    }

    let (revision, updated) = match store::patch(
        &app.db, &id, who.user, name.as_deref(), &keys, credits.as_deref(), MAX_DOC, expected,
    ).await? {
        store::PatchResult::Saved(revision, updated) => (revision, updated),
        store::PatchResult::TooLarge => return Err(refuse(StatusCode::PAYLOAD_TOO_LARGE, "the project is over 8 MB")),
        store::PatchResult::Conflict => return Err(conflict()),
    };
    Ok(Json(json!({"revision": revision, "updated": updated.to_rfc3339()})))
}

async fn duplicate(State(app): State<Shared>, who: Caller, Path(id): Path<String>) -> Answer<(StatusCode, Json<Value>)> {
    let (row, _) = access(&app, &id, &who).await?;
    let name = project_name(&format!("{} (copy)", row.name));
    let copy = store::duplicate(&app.db, &row, who.user, &name).await?.ok_or_else(full)?;
    let (row, _) = access(&app, &copy, &who).await?;
    Ok((StatusCode::CREATED, Json(project_json(&app, &who, &row).await?)))
}

async fn remove(State(app): State<Shared>, who: Caller, Path(id): Path<String>) -> Answer<StatusCode> {
    let row = owner(entry(&app, &id, &who).await?, "deletes a project")?;
    if let Some(code) = &row.published_code {
        // a withdrawn problem keeps its page without the project behind it
        let standing = store::standings(&app.db, std::slice::from_ref(code)).await;
        if !standing.get(code).is_some_and(|s| s.withdrawn) {
            return Err(refuse(StatusCode::CONFLICT, "unpublish the problem before deleting its project"));
        }
    }
    store::delete(&app.db, &id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/* --------------------------------------------------------------- files */

#[derive(Deserialize)]
struct Upload {
    name: String,
    #[serde(rename = "type")]
    kind: String,
    data: String,
    #[serde(default)]
    w: i32,
    #[serde(default)]
    h: i32,
}

/// A name a statement can write: no folders, no spaces at either end.
fn file_name(raw: &str) -> Option<String> {
    let name = raw.trim();
    let ok = !name.is_empty() && name != "." && name != ".."
        && name.chars().count() <= 120
        && !name.contains(['/', '\\', '(', ')', '[', ']', '{', '}'])
        && !name.chars().any(|c| c.is_control() || c.is_whitespace());
    ok.then(|| name.to_string())
}

async fn add_file(State(app): State<Shared>, who: Caller, Path(id): Path<String>, Json(up): Json<Upload>) -> Answer<(StatusCode, Json<Value>)> {
    entry(&app, &id, &who).await?;
    let bad = |m: &str| refuse(StatusCode::UNPROCESSABLE_ENTITY, m);
    let limits = &vocab::labs().files;
    let name = file_name(&up.name).ok_or_else(|| bad("a file name has no spaces, slashes or brackets"))?;
    if !limits.types.contains(&up.kind) {
        return Err(bad("Files keeps pictures: PNG, JPEG, GIF, WebP or SVG"));
    }
    let data = B64.decode(up.data.trim()).map_err(|_| bad("the file is not base64"))?;
    if data.is_empty() {
        return Err(bad("the file is empty"));
    }
    if data.len() > limits.max_bytes {
        return Err(refuse(StatusCode::PAYLOAD_TOO_LARGE, format!("a file is at most {} kB", limits.max_bytes / 1000)));
    }
    let f = store::NewFile { name: &name, kind: &up.kind, w: up.w.max(0), h: up.h.max(0), data: &data };
    let (row, revision) = store::add_file(&app.db, &id, who.user, f, limits)
        .await?
        .ok_or_else(|| refuse(StatusCode::PAYLOAD_TOO_LARGE, format!(
            "a project keeps {} pictures at most, {} kB in all", limits.max_files, limits.total_bytes / 1000)))?;
    let mut file = file_json(&row);
    file["revision"] = json!(revision);
    Ok((StatusCode::CREATED, Json(file)))
}

async fn file(State(app): State<Shared>, who: Caller, Path((id, file)): Path<(String, String)>) -> Answer<Response> {
    looking(&app, &id, &who).await?;
    let (kind, data) = store::file_data(&app.db, &id, &file)
        .await?
        .ok_or_else(|| refuse(StatusCode::NOT_FOUND, "no file with that id"))?;
    Ok((
        [
            (header::CONTENT_TYPE, kind),
            (header::CACHE_CONTROL, "private, max-age=300".to_string()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
            // an SVG opened on its own runs nothing
            (header::CONTENT_SECURITY_POLICY, "default-src 'none'; style-src 'unsafe-inline'; sandbox".to_string()),
        ],
        data,
    )
        .into_response())
}

async fn remove_file(State(app): State<Shared>, who: Caller, Path((id, file)): Path<(String, String)>) -> Answer<Json<Value>> {
    entry(&app, &id, &who).await?;
    let revision = store::delete_file(&app.db, &id, who.user, &file).await?
        .ok_or_else(|| refuse(StatusCode::NOT_FOUND, "no file with that id"))?;
    Ok(Json(json!({ "revision": revision })))
}

/* -------------------------------------------------------------- builds */

/// The start of a file: the rest is counted here, and is a download.
fn shown(s: &str) -> String {
    build::clip(s, vocab::sample_bytes())
}

/// A file the last build left for a test, whole.
async fn build_file(
    State(app): State<Shared>, who: Caller, Path((id, test, part)): Path<(String, String, String)>,
) -> Answer<Response> {
    let (row, _) = looking(&app, &id, &who).await?;
    let n = Doc::from_value(&row.doc).tests.iter().position(|t| t.id == test);
    let text = store::build_file(&app.db, &id, &test, &part).await?;
    let (Some(n), Some(text)) = (n, text) else {
        return Err(refuse(StatusCode::NOT_FOUND, "the test has no such file; run it first"));
    };
    Ok((
        [
            (header::CONTENT_TYPE, "text/plain; charset=utf-8".to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"test-{}-{part}.txt\"", n + 1)),
            (header::CACHE_CONTROL, "private, no-store".to_string()),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_string()),
        ],
        text,
    )
        .into_response())
}

/// How far the build has got: all that a poll asks for while one runs.
async fn progress_json(app: &App, id: &str) -> Answer<Value> {
    let run = store::run(&app.db, id).await?.unwrap_or(store::RunRow {
        state: "idle".into(),
        ..store::RunRow::default()
    });
    Ok(json!({
        "state": run.state, "step": run.step, "done": run.done, "of": run.of,
        "message": run.message,
    }))
}

async fn build_json(app: &App, row: &ProjectRow) -> Answer<Value> {
    let mut response = progress_json(app, &row.id).await?;
    let doc = Doc::from_value(&row.doc);
    let mut rows = store::build_heads(&app.db, std::slice::from_ref(&row.id), vocab::sample_bytes()).await?;
    // the database has them in no order; one taken out since comes last
    rows.sort_by_key(|r| doc.tests.iter().position(|t| t.id == r.test_id).unwrap_or(usize::MAX));
    let built = built_map(&doc, &rows);
    let tests: Vec<Value> = rows
        .iter()
        .map(|r| {
            let stale = built.get(&r.test_id).map(|b| b.stale).unwrap_or_default();
            json!({
                "id": r.test_id,
                "stale": stale.any, "staleValid": stale.valid, "staleVerdict": stale.verdict,
                "input": shown(&r.input), "inputBytes": r.input_bytes,
                "answer": r.answer.as_deref().map(shown),
                "answerBytes": r.answer_bytes.unwrap_or(0),
                "output": r.output.as_deref().map(shown),
                "outputBytes": r.output_bytes.unwrap_or(0), "valid": r.valid, "fault": r.fault,
                "verdict": r.verdict, "message": r.message,
                "ms": r.ms, "memoryKb": r.memory_kb,
            })
        })
        .collect();
    response["tests"] = Value::Array(tests);
    Ok(response)
}

#[derive(Deserialize, Default)]
struct BuildAsk {
    #[serde(default)]
    tests: Option<Vec<String>>,
}

static STARTING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

async fn start_build(State(app): State<Shared>, who: Caller, Path(id): Path<String>, body: Option<Json<BuildAsk>>) -> Answer<(StatusCode, Json<Value>)> {
    let (row, _) = access(&app, &id, &who).await?;
    let doc = Doc::from_value(&row.doc);
    let only = body.and_then(|Json(b)| b.tests).unwrap_or_default();
    let of = if only.is_empty() {
        doc.tests.len()
    } else {
        doc.tests.iter().filter(|t| only.contains(&t.id)).count()
    };
    if of == 0 {
        return Err(refuse(StatusCode::UNPROCESSABLE_ENTITY, "there are no tests to run"));
    }
    let most = vocab::limits().built_bytes;
    if store::built_elsewhere(&app.db, &id).await? >= most as i64 {
        return Err(refuse(StatusCode::CONFLICT, format!(
            "the tests of {} other projects take {} MB, as much as an account keeps. Delete a project to make room",
            if row.owner_id == who.user { "your" } else { "the owner’s" }, most >> 20)));
    }
    // counted and started in one go, so that many asked for at once cannot all be under the limit
    let _one = STARTING.lock().await;
    let most = vocab::limits().builds;
    if store::building_elsewhere(&app.db, &id).await? >= most as i64 {
        return Err(refuse(StatusCode::TOO_MANY_REQUESTS, format!(
            "{most} of {} other projects are running their tests; wait for one to finish",
            if row.owner_id == who.user { "your" } else { "the owner’s" })));
    }
    if !store::start_run(&app.db, &id, of as i32).await? {
        return Err(refuse(StatusCode::CONFLICT, "the tests are already running"));
    }
    build::spawn(app.db.clone(), app.judge.clone(), id, doc, only);
    Ok((StatusCode::ACCEPTED, Json(build_json(&app, &row).await?)))
}

#[derive(Deserialize)]
struct BuildOptions {
    #[serde(default)]
    progress: bool,
}

async fn read_build(
    State(app): State<Shared>, who: Caller, Path(id): Path<String>, Query(options): Query<BuildOptions>,
) -> Answer<Json<Value>> {
    // Frequent progress polls need no document, test files or judge output.
    if options.progress {
        if store::head(&app.db, &id, who.user).await?.is_none() {
            looking(&app, &id, &who).await?;
        }
        return Ok(Json(progress_json(&app, &id).await?));
    }
    let (row, _) = looking(&app, &id, &who).await?;
    Ok(Json(build_json(&app, &row).await?))
}

async fn issues(app: &App, row: &ProjectRow, builds: &[BuildHead]) -> Answer<Vec<Missing>> {
    let doc = Doc::from_value(&row.doc);
    let files = store::files(&app.db, std::slice::from_ref(&row.id)).await?;
    let names: Vec<String> = files.into_iter().map(|f| f.name).collect();
    let mut issues = readiness(&doc, &names, &built_map(&doc, builds));
    let ids: HashSet<_> = doc.tests.iter().map(|t| &t.id).collect();
    let bytes: usize = builds.iter().filter(|b| ids.contains(&b.test_id)).map(BuildHead::bytes).sum();
    let reason = if bytes > build::MAX_BYTES {
        Some(build::TOO_MUCH)
    } else if store::run(&app.db, &row.id).await?.is_some_and(|r| r.state == "running") {
        Some("wait for the tests to finish running")
    } else { None };
    if let Some(text) = reason {
        issues.insert(0, Missing { level: Level::Error, code: "build", test_id: None, section: "tests".into(), at: "Tests".into(), text: text.into() });
    }
    Ok(issues)
}

async fn read_readiness(State(app): State<Shared>, who: Caller, Path(id): Path<String>) -> Answer<Json<Value>> {
    let (row, _) = looking(&app, &id, &who).await?;
    let builds = store::build_heads(&app.db, std::slice::from_ref(&id), 0).await?;
    let issues = issues(&app, &row, &builds).await?;
    Ok(Json(json!({"ready": ready(&issues), "issues": issues})))
}

/* ---------------------------------------------------------- publishing */

fn internal(who: &Caller) -> Answer<()> {
    if who.internal {
        Ok(())
    } else {
        Err(refuse(StatusCode::NOT_FOUND, "no such route"))
    }
}

/// Everything the API needs to write the problem: its fields, its tests with
/// their answers, and its pictures.
async fn package(State(app): State<Shared>, who: Caller, Path(id): Path<String>) -> Answer<Json<Value>> {
    internal(&who)?;
    let row = owner(access(&app, &id, &who).await?, "publishes a project")?;
    let rows = store::builds(&app.db, &id).await?;
    let heads: Vec<BuildHead> = rows.iter().map(BuildHead::from).collect();
    let issues = issues(&app, &row, &heads).await?;
    if !ready(&issues) {
        return Err(Refusal(StatusCode::CONFLICT, "not ready to publish".into(), Some(json!(issues))));
    }
    let doc = Doc::from_value(&row.doc);
    // Package the exact rows that passed readiness, even if a rebuild starts now.
    let builds: HashMap<String, BuildRow> = rows.into_iter()
        .map(|b| (b.test_id.clone(), b))
        .collect();
    let tests: Vec<Value> = doc
        .tests
        .iter()
        .map(|t| {
            let b = &builds[&t.id];
            json!({
                "name": t.id, "sample": t.sample, "input": b.input,
                "answer": b.answer, "note": t.note,
            })
        })
        .collect();
    let files: Vec<Value> = store::file_blobs(&app.db, &id)
        .await?
        .into_iter()
        .map(|(name, kind, data)| json!({"name": name, "type": kind, "data": B64.encode(data)}))
        .collect();
    Ok(Json(json!({
        "owner": row.owner_id,
        "revision": row.revision,
        "coauthors": store::coauthors(&app.db, &id).await?,
        "code": row.published_code,
        "title": doc.meta.title.trim(),
        "limits": {"timeMs": doc.meta.time_ms, "memoryMb": doc.meta.memory_mb},
        "checker": build::shown_checker(&doc),
        "judgedBy": build::judged_by(&doc),
        "tests": tests,
        "files": files,
    })))
}

#[cfg(test)]
mod tests {
    use super::file_name;

    #[test]
    fn a_file_name_is_one_a_statement_can_write() {
        assert_eq!(file_name(" tree.png ").as_deref(), Some("tree.png"));
        for bad in ["", "a b.png", "../x.png", "x(1).png", "a\tb"] {
            assert_eq!(file_name(bad), None, "{bad:?}");
        }
    }
}
