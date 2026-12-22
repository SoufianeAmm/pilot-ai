-- Notifications module: in-app notifications (backlog G3).
-- Depends on V25__projects.sql (project with UNIQUE(id, org_id), app_user)
-- and V26__tasks.sql (task with UNIQUE(id, org_id)).
--
-- A notification is one row per recipient, written once by the notifications module's
-- NotificationService when a domain event concerns this user: TaskAssignedEvent (the assignee is
-- told they own the task), CollaborationEvents.CommentAddedEvent (the task's reporter and assignee
-- hear about the comment) and OrganizationEvents.MemberJoinedEvent (every organization owner hears
-- about the new member). Rows are only ever updated to set read_at; summaries are rendered at
-- write time and keep the human task key ("FP-3").
--
-- actor_id is nullable by convention (it is always set today) and recipient_id is a hard
-- reference: deleting a user removes their notifications. org_id is denormalized so children use
-- composite foreign keys:
--   notification (project_id, org_id) -> project(id, org_id)
--   notification (task_id,    org_id) -> task(id, org_id)
-- making a row that points at a project/task of another organization impossible. Both are nullable
-- composite FKs (MATCH SIMPLE): the member-joined notification has no project and no task, while a
-- task notification still cannot cross tenants.

CREATE TABLE notification (
    id           uuid         PRIMARY KEY,
    org_id       uuid         NOT NULL REFERENCES organization (id) ON DELETE CASCADE,
    recipient_id uuid         NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    actor_id     uuid         REFERENCES app_user (id),
    type         varchar(40)  NOT NULL,
    project_id   uuid,
    task_id      uuid,
    summary      varchar(500) NOT NULL,
    read_at      timestamptz,
    created_at   timestamptz  NOT NULL,
    CONSTRAINT fk_notification_project FOREIGN KEY (project_id, org_id)
        REFERENCES project (id, org_id) ON DELETE CASCADE,
    -- nullable composite FK (MATCH SIMPLE): enforced only when task_id is not null
    CONSTRAINT fk_notification_task FOREIGN KEY (task_id, org_id)
        REFERENCES task (id, org_id) ON DELETE CASCADE,
    CONSTRAINT ck_notification_type CHECK (type IN (
        'TASK_ASSIGNED', 'TASK_COMMENT', 'MEMBER_JOINED'))
);

-- the bell: newest first for one recipient
CREATE INDEX ix_notification_recipient_created ON notification (recipient_id, created_at DESC);
-- the unread count, polled by the UI — a partial index stays tiny
CREATE INDEX ix_notification_recipient_unread ON notification (recipient_id) WHERE read_at IS NULL;
