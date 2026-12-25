//! The judge's HTTP front: queue a solution or an execution, then poll for it.

use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::json;

use crate::model::{Execute, Execution, Outputs, Solution, Submit};
use crate::store::{Job, Queue, Store, Work, new_id};
use crate::validate::{validate, validate_execute};

/// L1's 64 MB of tests, with room for the escaping JSON adds.
const BODY_LIMIT: usize = 80 * 1024 * 1024;

#[derive(Clone)]
pub struct App {
    pub queue: Arc<Queue>,
    pub solutions: Arc<Store<Solution>>,
    pub executions: Arc<Store<Execution>>,
    pub outputs: Arc<Store<Outputs>>,
    pub workers: usize,
}

pub fn router(app: App) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/submissions", post(submit))
        .route("/submissions/{id}", get(fetch))
        .route("/submissions/{id}/outputs", get(fetch_outputs))
        .route("/executions", post(execute))
        .route("/executions/{id}", get(fetch_execution))
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .with_state(app)
}

fn detail(status: StatusCode, msg: impl Into<String>) -> Response {
    (status, Json(json!({ "detail": msg.into() }))).into_response()
}

async fn health(State(app): State<App>) -> Response {
    Json(json!({ "status": "ok", "queued": app.queue.len(), "workers": app.workers }))
        .into_response()
}

async fn submit(State(app): State<App>, body: Result<Json<Submit>, JsonRejection>) -> Response {
    let sub = match body {
        Ok(Json(sub)) => sub,
        Err(e) => return detail(e.status(), e.body_text()),
    };
    if let Err(why) = validate(&sub) {
        return detail(StatusCode::UNPROCESSABLE_ENTITY, why);
    }
    let id = new_id();
    // stored first, so a worker that takes it at once has somewhere to report
    app.solutions
        .insert(&id, Solution::new(id.clone(), sub.language, sub.tests.len()));
    queue(&app, id, Work::Submit(sub), |id| app.solutions.remove(id))
}

/// Queues stored work, or takes it back out of the store when the queue is full.
fn queue(app: &App, id: String, work: Work, forget: impl FnOnce(&str)) -> Response {
    if app.queue.push(Job { id: id.clone(), work }).is_err() {
        forget(&id);
        return detail(
            StatusCode::SERVICE_UNAVAILABLE,
            "the queue is full; try again shortly",
        );
    }
    (
        StatusCode::ACCEPTED,
        Json(json!({ "id": id, "status": "queued" })),
    )
        .into_response()
}

async fn fetch(State(app): State<App>, Path(id): Path<String>) -> Response {
    match app.solutions.get(&id) {
        Some(s) => Json(s).into_response(),
        None => detail(StatusCode::NOT_FOUND, "no such submission"),
    }
}

/// What the solution printed on each test, for as long as it is among the last few judged.
async fn fetch_outputs(State(app): State<App>, Path(id): Path<String>) -> Response {
    match app.outputs.get(&id) {
        Some(o) => {
            let texts: Vec<&str> = o.iter().map(|t| &**t).collect();
            Json(json!({ "outputs": texts })).into_response()
        }
        None => detail(StatusCode::NOT_FOUND, "no such submission"),
    }
}

async fn execute(State(app): State<App>, body: Result<Json<Execute>, JsonRejection>) -> Response {
    let ex = match body {
        Ok(Json(ex)) => ex,
        Err(e) => return detail(e.status(), e.body_text()),
    };
    if let Err(why) = validate_execute(&ex) {
        return detail(StatusCode::UNPROCESSABLE_ENTITY, why);
    }
    let id = new_id();
    app.executions.insert(&id, Execution::new(id.clone()));
    queue(&app, id, Work::Execute(ex), |id| app.executions.remove(id))
}

async fn fetch_execution(State(app): State<App>, Path(id): Path<String>) -> Response {
    match app.executions.get(&id) {
        Some(e) => Json(e).into_response(),
        None => detail(StatusCode::NOT_FOUND, "no such execution"),
    }
}
