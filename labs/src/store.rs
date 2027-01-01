//! Every SQL statement Labs runs. Its own tables live in the `labs` schema;
//! `public.users` and `public.problems` belong to the API and are only read.

use std::collections::HashMap;

use chrono::{DateTime, NaiveDate, Utc};
use serde_json::Value;
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use sqlx::{FromRow, PgPool, Row};

use crate::model::{Doc, new_id};
use crate::vocab;

pub type Db = PgPool;

pub async fn connect(url: &str) -> Result<Db, sqlx::Error> {
    let opts: PgConnectOptions = url.parse()?;
    // the schema first, so the migrations' own table can live in it
    let bootstrap = PgPoolOptions::new().max_connections(1).connect_with(opts.clone()).await?;
    sqlx::query("CREATE SCHEMA IF NOT EXISTS labs").execute(&bootstrap).await?;
    bootstrap.close().await;
    let pool = PgPoolOptions::new()
        .max_connections(8)
        .connect_with(opts.options([("search_path", "labs,public")]))
        .await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    Ok(pool)
}

/// Marks the builds that Labs was running when it last stopped as failed: as it
/// starts there is nothing left to end them.
pub async fn end_cut_off(db: &Db) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE labs.runs SET state = 'failed', message = 'the labs service restarted during the build',
         finished_at = now() WHERE state = 'running'",
    )
    .execute(db)
    .await?;
    Ok(())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    Owner,
    Coauthor,
}

impl Role {
    /// Of a member already known to write the project.
    fn of(owner: i64, user: i64) -> Role {
        if owner == user { Role::Owner } else { Role::Coauthor }
    }
}

#[derive(Clone, Debug, FromRow)]
pub struct ProjectRow {
    pub id: String,
    pub owner_id: i64,
    pub name: String,
    pub kind: String,
    pub doc: Value,
    pub revision: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub published_code: Option<String>,
    pub published_at: Option<DateTime<Utc>>,
    pub saved_by: Option<i64>,
}

const PROJECT_COLS: &str = "p.id, p.owner_id, p.name, p.kind, p.doc, p.revision, p.created_at, p.updated_at,
     p.published_code, p.published_at, p.saved_by";

/// The project `$1`, where the member `$2` owns it or helps write it.
const WRITES: &str = "p.id = $1 AND (p.owner_id = $2 OR EXISTS
    (SELECT 1 FROM labs.coauthors c WHERE c.project_id = p.id AND c.user_id = $2))";

/// A project the member writes, whole. Nobody else can tell that it is there.
pub async fn role(db: &Db, project: &str, user: i64) -> Result<Option<(ProjectRow, Role)>, sqlx::Error> {
    let row: Option<ProjectRow> = sqlx::query_as(&format!("SELECT {PROJECT_COLS} FROM labs.projects p WHERE {WRITES}"))
        .bind(project)
        .bind(user)
        .fetch_optional(db)
        .await?;
    Ok(row.map(|row| {
        let role = Role::of(row.owner_id, user);
        (row, role)
    }))
}

/// A project that became a problem, whole, for an operator to look at. A draft
/// is its writers' alone, and a published one is still only theirs to change.
pub async fn overseen(db: &Db, project: &str, user: i64) -> Result<Option<ProjectRow>, sqlx::Error> {
    sqlx::query_as(&format!(
        "SELECT {PROJECT_COLS} FROM labs.projects p
         WHERE p.id = $1 AND p.published_code IS NOT NULL
           AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = $2 AND u.operator)"
    ))
    .bind(project)
    .bind(user)
    .fetch_optional(db)
    .await
}

/// What says who may do what with a project, without its document, which can be megabytes.
#[derive(Clone, Debug, FromRow)]
pub struct Head {
    pub owner_id: i64,
    pub revision: i32,
    pub published_code: Option<String>,
}

pub async fn head(db: &Db, project: &str, user: i64) -> Result<Option<(Head, Role)>, sqlx::Error> {
    let head: Option<Head> =
        sqlx::query_as(&format!("SELECT p.owner_id, p.revision, p.published_code FROM labs.projects p WHERE {WRITES}"))
            .bind(project)
            .bind(user)
            .fetch_optional(db)
            .await?;
    Ok(head.map(|h| {
        let role = Role::of(h.owner_id, user);
        (h, role)
    }))
}

/// Every project the member owns or helps write, the latest edited first.
pub async fn list(db: &Db, user: i64) -> Result<Vec<ProjectRow>, sqlx::Error> {
    sqlx::query_as(&format!(
        "SELECT {PROJECT_COLS} FROM labs.projects p
         WHERE p.owner_id = $1 OR EXISTS
           (SELECT 1 FROM labs.coauthors c WHERE c.project_id = p.id AND c.user_id = $1)
         ORDER BY p.updated_at DESC"
    ))
    .bind(user)
    .fetch_all(db)
    .await
}

/// A bounded shelf. Filtering and ordering happen before document rows are read.
pub async fn list_page(db: &Db, user: i64, q: &str, status: &str, sort: &str, page: i64, per: i64)
    -> Result<(Vec<ProjectRow>, i64, i64, (i64, i64, i64)), sqlx::Error>
{
    let from = "FROM labs.projects p JOIN public.users u ON u.id = p.owner_id
        LEFT JOIN public.problems problem ON problem.code = p.published_code
        WHERE (p.owner_id = $1 OR EXISTS
            (SELECT 1 FROM labs.coauthors c WHERE c.project_id = p.id AND c.user_id = $1))";
    let filters = " AND ($2 = '' OR strpos(lower(p.name), $2) > 0
        OR strpos(lower(coalesce(p.doc->'meta'->>'title', '')), $2) > 0
        OR strpos(lower('@' || u.handle), $2) > 0
        OR strpos(lower(coalesce(p.published_code, '')), $2) > 0)
        AND ($3 = 'all' OR ($3 = 'drafts' AND problem.code IS NULL)
          OR ($3 = 'published' AND problem.code IS NOT NULL AND NOT problem.withdrawn)
          OR ($3 = 'withdrawn' AND problem.withdrawn))";
    let counts: (i64, i64, i64) = sqlx::query_as(&format!(
        "SELECT count(*) FILTER (WHERE problem.code IS NULL),
         count(*) FILTER (WHERE problem.code IS NOT NULL AND NOT problem.withdrawn),
         count(*) FILTER (WHERE problem.withdrawn) {from}"
    )).bind(user).fetch_one(db).await?;
    let total: i64 = sqlx::query_scalar(&format!("SELECT count(*) {from}{filters}"))
        .bind(user).bind(q).bind(status).fetch_one(db).await?;
    let pages = ((total + per - 1) / per).max(1);
    let page = page.min(pages);
    let order = if sort == "name" { "lower(p.name), p.id" } else { "p.updated_at DESC, p.id" };
    let rows = sqlx::query_as(&format!(
        "SELECT {PROJECT_COLS} {from}{filters} ORDER BY {order} LIMIT $4 OFFSET $5"
    )).bind(user).bind(q).bind(status).bind(per).bind((page - 1) * per).fetch_all(db).await?;
    Ok((rows, total, page, counts))
}

/// Whether an account has room for one more project. Two asked for at once take turns.
async fn has_room(tx: &mut sqlx::PgConnection, owner: i64) -> Result<bool, sqlx::Error> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended('labs-projects:' || $1::text, 0))")
        .bind(owner)
        .execute(&mut *tx)
        .await?;
    let kept: i64 = sqlx::query_scalar("SELECT count(*) FROM labs.projects WHERE owner_id = $1")
        .bind(owner)
        .fetch_one(tx)
        .await?;
    Ok(kept < vocab::limits().projects as i64)
}

/// A new project, or None where the account has as many as it keeps.
pub async fn create(db: &Db, owner: i64, name: &str, kind: &str, doc: &Doc) -> Result<Option<String>, sqlx::Error> {
    let id = new_id(10);
    let mut tx = db.begin().await?;
    if !has_room(&mut tx, owner).await? {
        return Ok(None);
    }
    sqlx::query("INSERT INTO labs.projects (id, owner_id, name, kind, doc) VALUES ($1, $2, $3, $4, $5)")
        .bind(&id)
        .bind(owner)
        .bind(name)
        .bind(kind)
        .bind(doc.to_value())
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Some(id))
}

pub enum PatchResult {
    Saved(i32, DateTime<Utc>),
    Conflict,
    TooLarge,
}

/// Writes the keys given over the stored document, and the name when given.
/// Answers the new revision and when it was made.
pub async fn patch(db: &Db, id: &str, by: i64, name: Option<&str>, keys: &serde_json::Map<String, Value>,
    credits: Option<&[i64]>, max_bytes: usize, expected: i32,
) -> Result<PatchResult, sqlx::Error> {
    let mut tx = db.begin().await?;
    let Some(mut doc): Option<Value> =
        sqlx::query_scalar("SELECT doc FROM labs.projects WHERE id = $1 AND revision = $2 FOR UPDATE")
            .bind(id)
            .bind(expected)
            .fetch_optional(&mut *tx)
            .await?
    else {
        return Ok(PatchResult::Conflict);
    };
    if let Value::Object(map) = &mut doc {
        for (k, v) in keys {
            map.insert(k.clone(), v.clone());
        }
    }
    if doc.to_string().len() > max_bytes {
        return Ok(PatchResult::TooLarge);
    }
    if let Some(users) = credits {
        set_coauthors(&mut tx, id, users).await?;
    }
    let row = sqlx::query(
        "UPDATE labs.projects SET doc = $2, name = COALESCE($3, name), revision = revision + 1, saved_by = $5,
         updated_at = CASE WHEN $4 THEN updated_at ELSE now() END
         WHERE id = $1 RETURNING revision, updated_at",
    )
    .bind(id)
    .bind(&doc)
    .bind(name)
    // the validator is no part of the published problem
    .bind(name.is_none() && credits.is_none() && keys.keys().all(|k| k == "validator"))
    .bind(by)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(PatchResult::Saved(row.get(0), row.get(1)))
}

/// Counts a change to the project's files as an edit, in the transaction that makes it.
async fn touch(tx: &mut sqlx::PgConnection, id: &str, by: i64) -> Result<i32, sqlx::Error> {
    sqlx::query_scalar("UPDATE labs.projects SET revision = revision + 1, saved_by = $2, updated_at = now() WHERE id = $1 RETURNING revision")
        .bind(id)
        .bind(by)
        .fetch_one(tx)
        .await
}

pub async fn delete(db: &Db, id: &str) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM labs.projects WHERE id = $1").bind(id).execute(db).await?;
    Ok(())
}

/// A copy owned by `owner`, with the files and none of the coauthors; None as for `create`.
pub async fn duplicate(db: &Db, from: &ProjectRow, owner: i64, name: &str) -> Result<Option<String>, sqlx::Error> {
    let id = new_id(10);
    let mut tx = db.begin().await?;
    if !has_room(&mut tx, owner).await? {
        return Ok(None);
    }
    sqlx::query("INSERT INTO labs.projects (id, owner_id, name, kind, doc) VALUES ($1, $2, $3, $4, $5)")
        .bind(&id)
        .bind(owner)
        .bind(name)
        .bind(&from.kind)
        .bind(&from.doc)
        .execute(&mut *tx)
        .await?;
    let files: Vec<(String,)> = sqlx::query_as("SELECT id FROM labs.files WHERE project_id = $1")
        .bind(&from.id)
        .fetch_all(&mut *tx)
        .await?;
    for (file,) in files {
        sqlx::query(
            "INSERT INTO labs.files (id, project_id, name, type, bytes, w, h, data, added)
             SELECT $1, $2, name, type, bytes, w, h, data, added FROM labs.files WHERE id = $3",
        )
        .bind(new_id(10))
        .bind(&id)
        .bind(file)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(Some(id))
}

/* ------------------------------------------------------------- people */

/// Handles, by account id.
pub async fn handles(db: &Db, ids: &[i64]) -> Result<HashMap<i64, String>, sqlx::Error> {
    let rows: Vec<(i64, String)> = sqlx::query_as("SELECT id::bigint, handle FROM public.users WHERE id = ANY($1)")
        .bind(ids)
        .fetch_all(db)
        .await?;
    Ok(rows.into_iter().collect())
}

/// The account a handle names, whatever its case.
pub async fn user_by_handle(db: &Db, handle: &str) -> Result<Option<(i64, String)>, sqlx::Error> {
    sqlx::query_as("SELECT id::bigint, handle FROM public.users WHERE lower(handle) = lower($1)")
        .bind(handle.trim().trim_start_matches('@'))
        .fetch_optional(db)
        .await
}

pub async fn coauthors(db: &Db, project: &str) -> Result<Vec<i64>, sqlx::Error> {
    sqlx::query_scalar("SELECT user_id FROM labs.coauthors WHERE project_id = $1 ORDER BY position")
        .bind(project)
        .fetch_all(db)
        .await
}

async fn set_coauthors(tx: &mut sqlx::PgConnection, project: &str, users: &[i64]) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM labs.coauthors WHERE project_id = $1")
        .bind(project)
        .execute(&mut *tx)
        .await?;
    for (i, u) in users.iter().enumerate() {
        sqlx::query("INSERT INTO labs.coauthors (project_id, user_id, position) VALUES ($1, $2, $3)")
            .bind(project)
            .bind(u)
            .bind(i as i32)
            .execute(&mut *tx)
            .await?;
    }
    Ok(())
}

/* -------------------------------------------------------------- files */

#[derive(Clone, Debug, FromRow)]
pub struct FileRow {
    pub id: String,
    pub project_id: String,
    pub name: String,
    #[sqlx(rename = "type")]
    pub kind: String,
    pub bytes: i32,
    pub w: i32,
    pub h: i32,
    pub added: NaiveDate,
}

const FILE_COLS: &str = "id, project_id, name, type, bytes, w, h, added";

/// The files of these projects, oldest first.
pub async fn files(db: &Db, projects: &[String]) -> Result<Vec<FileRow>, sqlx::Error> {
    sqlx::query_as(&format!(
        "SELECT {FILE_COLS} FROM labs.files WHERE project_id = ANY($1) ORDER BY added, name"
    ))
    .bind(projects)
    .fetch_all(db)
    .await
}

pub async fn file_data(db: &Db, project: &str, file: &str) -> Result<Option<(String, Vec<u8>)>, sqlx::Error> {
    sqlx::query_as("SELECT type, data FROM labs.files WHERE project_id = $1 AND id = $2")
        .bind(project)
        .bind(file)
        .fetch_optional(db)
        .await
}

/// Every file whole, for a package.
pub async fn file_blobs(db: &Db, project: &str) -> Result<Vec<(String, String, Vec<u8>)>, sqlx::Error> {
    sqlx::query_as("SELECT name, type, data FROM labs.files WHERE project_id = $1 ORDER BY name")
        .bind(project)
        .fetch_all(db)
        .await
}

/// `tree.png`, or `tree-2.png` when that is taken.
pub fn free_name(name: &str, taken: &[String]) -> String {
    if !taken.iter().any(|t| t == name) {
        return name.to_string();
    }
    let (stem, ext) = match name.rfind('.') {
        Some(i) if i > 0 => (&name[..i], &name[i..]),
        _ => (name, ""),
    };
    (2..)
        .map(|n| format!("{stem}-{n}{ext}"))
        .find(|c| !taken.contains(c))
        .expect("a free name")
}

pub struct NewFile<'a> {
    pub name: &'a str,
    pub kind: &'a str,
    pub w: i32,
    pub h: i32,
    pub data: &'a [u8],
}

/// Keeps a file, or answers None where the project would have too many, or too much of them.
pub async fn add_file(db: &Db, project: &str, by: i64, f: NewFile<'_>, most: &vocab::Files) -> Result<Option<(FileRow, i32)>, sqlx::Error> {
    let mut tx = db.begin().await?;
    // one upload at a time per project, so two cannot take the same name or the same room
    sqlx::query("SELECT 1 FROM labs.projects WHERE id = $1 FOR UPDATE")
        .bind(project)
        .execute(&mut *tx)
        .await?;
    let kept: Vec<(String, i32)> = sqlx::query_as("SELECT name, bytes FROM labs.files WHERE project_id = $1")
        .bind(project)
        .fetch_all(&mut *tx)
        .await?;
    if kept.len() >= most.max_files
        || kept.iter().map(|(_, bytes)| *bytes as usize).sum::<usize>() + f.data.len() > most.total_bytes
    {
        return Ok(None);
    }
    let taken: Vec<String> = kept.into_iter().map(|(name, _)| name).collect();
    let row: FileRow = sqlx::query_as(&format!(
        "INSERT INTO labs.files (id, project_id, name, type, bytes, w, h, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING {FILE_COLS}"
    ))
    .bind(new_id(10))
    .bind(project)
    .bind(free_name(f.name, &taken))
    .bind(f.kind)
    .bind(f.data.len() as i32)
    .bind(f.w)
    .bind(f.h)
    .bind(f.data)
    .fetch_one(&mut *tx)
    .await?;
    let revision = touch(&mut tx, project, by).await?;
    tx.commit().await?;
    Ok(Some((row, revision)))
}

pub async fn delete_file(db: &Db, project: &str, by: i64, file: &str) -> Result<Option<i32>, sqlx::Error> {
    let mut tx = db.begin().await?;
    let gone = sqlx::query("DELETE FROM labs.files WHERE project_id = $1 AND id = $2")
        .bind(project)
        .bind(file)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if gone == 0 {
        return Ok(None);
    }
    let revision = touch(&mut tx, project, by).await?;
    tx.commit().await?;
    Ok(Some(revision))
}

/* ------------------------------------------------------------- builds */

#[derive(Clone, Debug, Default, FromRow)]
pub struct BuildRow {
    pub project_id: String,
    pub test_id: String,
    pub fingerprint: String,
    pub input: String,
    pub answer: Option<String>,
    pub output: Option<String>,
    pub valid: Option<bool>,
    pub fault: Option<String>,
    pub verdict: Option<String>,
    pub message: Option<String>,
    pub ms: i32,
    pub memory_kb: i32,
}

impl BuildRow {
    /// The bytes of the files a contestant is judged by.
    pub fn bytes(&self) -> usize {
        self.input.len() + self.answer.as_ref().map_or(0, String::len)
    }
}

/// What the last build made of each test, its files whole: for a package.
pub async fn builds(db: &Db, project: &str) -> Result<Vec<BuildRow>, sqlx::Error> {
    sqlx::query_as(
        "SELECT project_id, test_id, fingerprint, input, answer, output, valid, fault, verdict, message, ms, memory_kb
         FROM labs.builds WHERE project_id = $1",
    )
    .bind(project)
    .fetch_all(db)
    .await
}

/// One of the files the last build left for a test, whole: its input, its answer
/// or what the reference solution printed instead.
pub async fn build_file(db: &Db, project: &str, test: &str, part: &str) -> Result<Option<String>, sqlx::Error> {
    let found: Option<Option<String>> = sqlx::query_scalar(
        "SELECT CASE $3 WHEN 'input' THEN input WHEN 'answer' THEN answer WHEN 'output' THEN output END
         FROM labs.builds WHERE project_id = $1 AND test_id = $2",
    )
    .bind(project)
    .bind(test)
    .bind(part)
    .fetch_optional(db)
    .await?;
    Ok(found.flatten())
}

/// What the last build made of a test, with the start of each of its files and
/// how long they are. The files themselves can be megabytes, and stay where they are.
#[derive(Clone, Debug, FromRow)]
pub struct BuildHead {
    pub project_id: String,
    pub test_id: String,
    pub fingerprint: String,
    pub input: String,
    pub input_bytes: i32,
    pub answer: Option<String>,
    pub answer_bytes: Option<i32>,
    pub output: Option<String>,
    pub output_bytes: Option<i32>,
    pub valid: Option<bool>,
    pub fault: Option<String>,
    pub verdict: Option<String>,
    pub message: Option<String>,
    pub ms: i32,
    pub memory_kb: i32,
}

impl BuildHead {
    /// The bytes of the files a contestant is judged by.
    pub fn bytes(&self) -> usize {
        self.input_bytes as usize + self.answer_bytes.unwrap_or(0) as usize
    }
}

/// What the rules read of a build whose files are at hand: how long they are, and not their start.
impl From<&BuildRow> for BuildHead {
    fn from(b: &BuildRow) -> BuildHead {
        let bytes = |s: &String| s.len() as i32;
        BuildHead {
            project_id: b.project_id.clone(),
            test_id: b.test_id.clone(),
            fingerprint: b.fingerprint.clone(),
            input: String::new(),
            input_bytes: bytes(&b.input),
            answer: None,
            answer_bytes: b.answer.as_ref().map(bytes),
            output: None,
            output_bytes: b.output.as_ref().map(bytes),
            valid: b.valid,
            fault: b.fault.clone(),
            verdict: b.verdict.clone(),
            message: b.message.clone(),
            ms: b.ms,
            memory_kb: b.memory_kb,
        }
    }
}

/// Every build of these projects, each file as its first `start` characters.
pub async fn build_heads(db: &Db, projects: &[String], start: usize) -> Result<Vec<BuildHead>, sqlx::Error> {
    sqlx::query_as(
        "SELECT project_id, test_id, fingerprint,
                left(input, $2) AS input, octet_length(input) AS input_bytes,
                left(answer, $2) AS answer, octet_length(answer) AS answer_bytes,
                left(output, $2) AS output, octet_length(output) AS output_bytes,
                valid, fault, verdict, message, ms, memory_kb
         FROM labs.builds WHERE project_id = ANY($1)",
    )
    .bind(projects)
    .bind(start as i32)
    .fetch_all(db)
    .await
}

/// Keeps what a build made of its tests, all of them or none.
pub async fn save_builds(db: &Db, rows: &[BuildRow]) -> Result<(), sqlx::Error> {
    let mut tx = db.begin().await?;
    for b in rows {
        save_build(&mut tx, b).await?;
    }
    tx.commit().await
}

async fn save_build(tx: &mut sqlx::PgConnection, b: &BuildRow) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO labs.builds (project_id, test_id, fingerprint, input, answer, output, valid, fault, verdict, message, ms, memory_kb, at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now())
         ON CONFLICT (project_id, test_id) DO UPDATE SET
           fingerprint = EXCLUDED.fingerprint, input = EXCLUDED.input, answer = EXCLUDED.answer,
           output = EXCLUDED.output, valid = EXCLUDED.valid, fault = EXCLUDED.fault,
           verdict = EXCLUDED.verdict, message = EXCLUDED.message, ms = EXCLUDED.ms,
           memory_kb = EXCLUDED.memory_kb, at = now()",
    )
    .bind(&b.project_id)
    .bind(&b.test_id)
    .bind(&b.fingerprint)
    .bind(&b.input)
    .bind(&b.answer)
    .bind(&b.output)
    .bind(b.valid)
    .bind(b.fault.as_deref().map(|s| s.replace('\0', "")))
    .bind(&b.verdict)
    .bind(b.message.as_deref().map(|s| s.replace('\0', "")))
    .bind(b.ms)
    .bind(b.memory_kb)
    .execute(tx)
    .await?;
    Ok(())
}

/// Drops what was built for the tests about to `run` again, and for those the
/// project no longer has.
pub async fn drop_builds(db: &Db, project: &str, run: &[&str], all: &[&str]) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM labs.builds WHERE project_id = $1 AND (test_id = ANY($2) OR NOT test_id = ANY($3))")
        .bind(project)
        .bind(run)
        .bind(all)
        .execute(db)
        .await?;
    Ok(())
}

/* --------------------------------------------------------------- runs */

#[derive(Clone, Debug, Default, FromRow)]
pub struct RunRow {
    pub state: String,
    pub step: String,
    pub done: i32,
    #[sqlx(rename = "of")]
    pub of: i32,
    pub message: Option<String>,
}

pub async fn run(db: &Db, project: &str) -> Result<Option<RunRow>, sqlx::Error> {
    sqlx::query_as(r#"SELECT state, step, done, "of", message FROM labs.runs WHERE project_id = $1"#)
        .bind(project)
        .fetch_optional(db)
        .await
}

/// Starts a build, unless one is running. True when this call started it.
/// How many bytes the built tests of the owner's other projects come to.
pub async fn built_elsewhere(db: &Db, project: &str) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT COALESCE(sum(octet_length(b.input)::bigint + COALESCE(octet_length(b.answer), 0)
                             + COALESCE(octet_length(b.output), 0)), 0)::bigint
         FROM labs.builds b JOIN labs.projects p ON p.id = b.project_id
         WHERE p.id <> $1 AND p.owner_id = (SELECT owner_id FROM labs.projects WHERE id = $1)",
    )
    .bind(project)
    .fetch_one(db)
    .await
}

/// How many projects of the account that has this one are building, but for itself.
pub async fn building_elsewhere(db: &Db, project: &str) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar(
        "SELECT count(*) FROM labs.runs r JOIN labs.projects p ON p.id = r.project_id
         WHERE r.state = 'running' AND p.id <> $1
           AND p.owner_id = (SELECT owner_id FROM labs.projects WHERE id = $1)",
    )
    .bind(project)
    .fetch_one(db)
    .await
}

pub async fn start_run(db: &Db, project: &str, of: i32) -> Result<bool, sqlx::Error> {
    let started = sqlx::query(
        r#"INSERT INTO labs.runs (project_id, state, step, done, "of", message, started_at, finished_at)
           VALUES ($1, 'running', 'generate', 0, $2, NULL, now(), NULL)
           ON CONFLICT (project_id) DO UPDATE SET state = 'running', step = 'generate', done = 0,
             "of" = $2, message = NULL, started_at = now(), finished_at = NULL
           WHERE labs.runs.state <> 'running'"#,
    )
    .bind(project)
    .bind(of)
    .execute(db)
    .await?
    .rows_affected();
    Ok(started > 0)
}

pub async fn step(db: &Db, project: &str, step: &str, done: i32) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE labs.runs SET step = $2, done = $3 WHERE project_id = $1")
        .bind(project)
        .bind(step)
        .bind(done)
        .execute(db)
        .await?;
    Ok(())
}

pub async fn finish_run(db: &Db, project: &str, failed: Option<&str>) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"UPDATE labs.runs SET state = $2, message = $3, finished_at = now(),
             done = CASE WHEN $2 = 'done' THEN "of" ELSE done END
           WHERE project_id = $1"#,
    )
    .bind(project)
    .bind(if failed.is_some() { "failed" } else { "done" })
    .bind(failed)
    .execute(db)
    .await?;
    Ok(())
}

/* ---------------------------------------------------------- published */

/// The small status read used when a tab returns to the foreground.
#[derive(FromRow)]
pub struct Now {
    pub revision: i32,
    /// when its tests were last set running, or were done
    pub built: Option<DateTime<Utc>>,
    pub code: Option<String>,
    pub approved: bool,
    pub waiting: bool,
    pub withdrawn: bool,
    pub edited: bool,
}

/// Does a newer version of the problem `q` wait beside the approved one?
const WAITING: &str = "EXISTS (SELECT 1 FROM public.problem_versions v WHERE v.problem_id = q.id)";

/// What may have happened to a project while its page stood open, without the project itself.
pub async fn now(db: &Db, project: &str, user: i64) -> Result<Option<Now>, sqlx::Error> {
    sqlx::query_as(&format!(
        "SELECT p.revision, (SELECT COALESCE(r.finished_at, r.started_at) FROM labs.runs r WHERE r.project_id = p.id) AS built,
                q.code, COALESCE(q.approved, false) AS approved, COALESCE(q.withdrawn, false) AS withdrawn,
                {WAITING} AS waiting,
                COALESCE(p.updated_at > p.published_at, false) AS edited
         FROM labs.projects p LEFT JOIN public.problems q ON q.code = p.published_code
         WHERE ({WRITES}) OR (p.id = $1 AND q.code IS NOT NULL AND EXISTS
             (SELECT 1 FROM public.users u WHERE u.id = $2 AND u.operator))"
    ))
    .bind(project)
    .bind(user)
    .fetch_optional(db)
    .await
}

/// Where a published problem stands in the problemset.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Standing {
    pub approved: bool,
    pub waiting: bool,
    pub withdrawn: bool,
}

/// How each published code stands. The API owns these columns; a database it
/// has not migrated yet answers nothing rather than failing.
pub async fn standings(db: &Db, codes: &[String]) -> HashMap<String, Standing> {
    if codes.is_empty() {
        return HashMap::new();
    }
    sqlx::query_as::<_, (String, bool, bool, bool)>(&format!(
        "SELECT q.code, q.approved, {WAITING}, q.withdrawn FROM public.problems q WHERE q.code = ANY($1)"
    ))
        .bind(codes)
        .fetch_all(db)
        .await
        .map(|rows| {
            rows.into_iter()
                .map(|(code, approved, waiting, withdrawn)| (code, Standing { approved, waiting, withdrawn }))
                .collect()
        })
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::free_name;

    #[test]
    fn a_taken_file_name_gets_the_next_free_number() {
        let taken = vec!["tree.png".to_string(), "tree-2.png".to_string(), "notes".to_string()];
        assert_eq!(free_name("graph.png", &taken), "graph.png");
        assert_eq!(free_name("tree.png", &taken), "tree-3.png");
        assert_eq!(free_name("notes", &taken), "notes-2");
    }
}
