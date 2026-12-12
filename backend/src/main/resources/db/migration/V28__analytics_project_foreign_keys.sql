-- Analytics tables carry the tenant (org_id) and the project. Tie them to the project with a composite
-- foreign key (project_id, org_id) -> project (id, org_id), like every other project child table
-- (see V26 and V27): a snapshot or report can then never point at a project of another organization,
-- and deleting a project removes its snapshots and reports.

ALTER TABLE project_metric_snapshot
    ADD CONSTRAINT fk_snapshot_project FOREIGN KEY (project_id, org_id)
        REFERENCES project (id, org_id) ON DELETE CASCADE;

ALTER TABLE report
    ADD CONSTRAINT fk_report_project FOREIGN KEY (project_id, org_id)
        REFERENCES project (id, org_id) ON DELETE CASCADE;
