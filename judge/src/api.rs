//! The judge's HTTP front: queue a solution, then poll for it.

use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde_json::json;

use crate::model::{Solution, Submit};
use crate::store::{Job, Queue, Store, new_id};
use crate::validate::validate;

/// L1's 64 MB of tests, with room for the escaping JSON adds.
const BODY_LIMIT: usize = 80 * 1024 * 1024;

#[derive(Clone)]
pub struct App {
    pub queue: Arc<Queue>,
    pub store: Arc<Store>,
    pub workers: usize,
}

pub fn router(app: App) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/submissions", post(submit))
        .route("/submissions/{id}", get(fetch))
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
    app.store
        .insert(Solution::new(id.clone(), sub.language, sub.tests.len()));
    if app
        .queue
        .push(Job {
            id: id.clone(),
            submit: sub,
        })
        .is_err()
    {
        app.store.remove(&id);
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
    match app.store.get(&id) {
        Some(s) => Json(s).into_response(),
        None => detail(StatusCode::NOT_FOUND, "no such submission"),
    }
}
