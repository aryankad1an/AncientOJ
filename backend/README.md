# backend

FastAPI. Not built yet — only the app object exists.

    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt
    .venv/bin/uvicorn app.main:app --reload --port 8000

    app/api/       routes
    app/core/      config, security
    app/models/    schemas + persistence
    app/services/  judging, indexing
