-- Collaboration module: task comments and the project activity feed.
-- Depends on V25__projects.sql (project with UNIQUE(id, org_id), app_user)
-- and V26__tasks.sql (task with UNIQUE(id, org_id)).
--
-- Comments are soft-deleted (deleted_at) and track edits (edited_at). Writing requires the
-- COMMENT_WRITE permission (manager-only per the role matrix); edit and delete are author-only
-- (service-enforced, like every other ownership rule — see ProjectPermission's javadoc).
--
-- activity_event is a write-once projection of TaskEvents / ProjectEvents (see the collaboration
-- module's ActivityService): the listener runs AFTER COMMIT in its own transaction and stores one
-- rendered row per event, so the UI can show "who did what" on a project. Summaries are rendered
-- at write time and keep the human task key ("FP-3"); rows are immutable and never updated.
-- actor_id and task_id are nullable: member and milestone events have no task, and milestone
-- completion events carry no acting user.
--
-- org_id is denormalized so children use composite foreign keys:
-- task_comment   (task_id,    org_id) -> task(id, org_id)
-- activity_event (project_id, org_id) -> project(id, org_id)
-- making a row that points at a task/project of another organization impossible.

CREATE TABLE task_comment (
    id         uuid        PRIMARY KEY,
    org_id     uuid        NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
    task_id    uuid        NOT NULL,
    author_id  uuid        NOT NULL REFERENCES app_user (id),
    body       text        NOT NULL,
    edited_at  timestamptz,
    deleted_at timestamptz,
    created_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL,
    version    bigint      NOT NULL,
    CONSTRAINT fk_comment_task FOREIGN KEY (task_id, org_id)
        REFERENCES task (id, org_id) ON DELETE CASCADE,
    CONSTRAINT ck_comment_body CHECK (length(btrim(body)) > 0)
);
-- comment list for a task, only non-deleted
CREATE INDEX ix_comment_task_created ON task_comment (task_id, created_at) WHERE deleted_at IS NULL;
-- "my comments" lookup
CREATE INDEX ix_comment_author ON task_comment (author_id) WHERE deleted_at IS NULL;

CREATE TABLE activity_event (
    id         uuid         PRIMARY KEY,
    org_id     uuid         NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
    project_id uuid         NOT NULL,
    actor_id   uuid         REFERENCES app_user (id),
    type       varchar(40)  NOT NULL,
    task_id    uuid,
    summary    varchar(500) NOT NULL,
    created_at timestamptz  NOT NULL,
    CONSTRAINT fk_activity_project FOREIGN KEY (project_id, org_id)
        REFERENCES project (id, org_id) ON DELETE CASCADE,
    -- nullable composite FK (MATCH SIMPLE): enforced only when task_id is not null, so a
    -- member/milestone event skips it while a task event still cannot cross tenants
    CONSTRAINT fk_activity_task FOREIGN KEY (task_id, org_id)
        REFERENCES task (id, org_id) ON DELETE CASCADE,
    CONSTRAINT ck_activity_type CHECK (type IN (
        'TASK_CREATED', 'TASK_STATUS_CHANGED', 'TASK_DELETED', 'TASK_DEPENDENCY_ADDED',
        'MEMBER_ADDED', 'MEMBER_REMOVED', 'MILESTONE_COMPLETED'))
);
-- the feed: newest first for one project
CREATE INDEX ix_activity_project_created ON activity_event (project_id, created_at DESC);
