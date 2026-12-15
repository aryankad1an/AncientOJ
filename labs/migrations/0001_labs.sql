-- Labs keeps its own schema; it reads public.users and public.problems, and
-- never writes them.
CREATE SCHEMA IF NOT EXISTS labs;

CREATE TABLE labs.projects (
    id             text PRIMARY KEY,
    owner_id       bigint NOT NULL,
    name           text NOT NULL,
    kind           text NOT NULL DEFAULT 'problem',
    doc            jsonb NOT NULL,
    revision       integer NOT NULL DEFAULT 1,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    published_code text,
    published_at   timestamptz
);
CREATE INDEX projects_owner ON labs.projects (owner_id);

CREATE TABLE labs.coauthors (
    project_id text NOT NULL REFERENCES labs.projects (id) ON DELETE CASCADE,
    user_id    bigint NOT NULL,
    position   integer NOT NULL,
    PRIMARY KEY (project_id, user_id)
);
CREATE INDEX coauthors_user ON labs.coauthors (user_id);

CREATE TABLE labs.files (
    id         text PRIMARY KEY,
    project_id text NOT NULL REFERENCES labs.projects (id) ON DELETE CASCADE,
    name       text NOT NULL,
    type       text NOT NULL,
    bytes      integer NOT NULL,
    w          integer NOT NULL,
    h          integer NOT NULL,
    data       bytea NOT NULL,
    added      date NOT NULL DEFAULT current_date,
    UNIQUE (project_id, name)
);

CREATE TABLE labs.builds (
    project_id  text NOT NULL REFERENCES labs.projects (id) ON DELETE CASCADE,
    test_id     text NOT NULL,
    fingerprint text NOT NULL,
    input       text NOT NULL DEFAULT '',
    answer      text,
    output      text,
    valid       boolean,
    fault       text,
    verdict     text,
    message     text,
    ms          integer NOT NULL DEFAULT 0,
    memory_kb   integer NOT NULL DEFAULT 0,
    at          timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, test_id)
);

CREATE TABLE labs.runs (
    project_id  text PRIMARY KEY REFERENCES labs.projects (id) ON DELETE CASCADE,
    state       text NOT NULL,
    step        text NOT NULL DEFAULT '',
    done        integer NOT NULL DEFAULT 0,
    "of"        integer NOT NULL DEFAULT 0,
    message     text,
    started_at  timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz
);
