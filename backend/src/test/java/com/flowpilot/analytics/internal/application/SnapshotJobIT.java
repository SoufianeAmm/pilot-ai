package com.flowpilot.analytics.internal.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.jdbc.core.simple.JdbcClient;

import com.flowpilot.support.PostgresIntegrationTest;
import com.flowpilot.support.TestHttp;
import com.flowpilot.support.TestUsers;
import com.flowpilot.support.TestUsers.TestUser;
import com.jayway.jsonpath.JsonPath;

/**
 * The nightly snapshot job on a real database: it stores one snapshot per active project, leaves
 * archived projects alone, runs only once while the shared lock is held, and replaces (never
 * duplicates) the snapshot of the day when it runs again.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class SnapshotJobIT extends PostgresIntegrationTest {

    @Value("${local.server.port}")
    int port;

    @Autowired
    SnapshotJob job;

    @Autowired
    JdbcClient jdbc;

    private TestHttp http;
    private TestUser owner;
    private String orgId;

    @BeforeEach
    void setUp() {
        jdbc.sql("DELETE FROM shedlock").update();
        http = new TestHttp(port);
        owner = TestUsers.registerAndLogin(http, "Owner");
        orgId = id(http.postJson("/api/v1/orgs", "{\"name\":\"Acme\"}", owner.auth()));
    }

    @Test
    void storesOneSnapshotForEachActiveProjectAndSkipsArchivedOnes() {
        String active = createProject("ACT");
        String archived = createProject("OLD");
        createTask(active, "First");
        createTask(active, "Second");
        jdbc.sql("UPDATE project SET status = 'ARCHIVED' WHERE id = :id")
                .param("id", UUID.fromString(archived)).update();

        int stored = job.runOnce();

        assertThat(stored).isGreaterThanOrEqualTo(1);
        assertThat(snapshots(active)).isEqualTo(1);
        assertThat(snapshots(archived)).isZero();
        assertThat(jdbc.sql("SELECT total_tasks FROM project_metric_snapshot WHERE project_id = :id")
                .param("id", UUID.fromString(active)).query(Integer.class).single()).isEqualTo(2);
    }

    @Test
    void runsOnlyOnceWhileTheLockIsHeld() {
        String project = createProject("LCK");

        assertThat(job.runOnce()).isGreaterThanOrEqualTo(1);
        createTask(project, "Added after the first run");
        assertThat(job.runOnce()).isEqualTo(-1);

        assertThat(jdbc.sql("SELECT total_tasks FROM project_metric_snapshot WHERE project_id = :id")
                .param("id", UUID.fromString(project)).query(Integer.class).single()).isZero();
    }

    @Test
    void runsAgainOnceTheLockHasExpiredAndReplacesTheSnapshotOfTheDay() {
        String project = createProject("RUN");
        job.runOnce();
        createTask(project, "Added later");
        jdbc.sql("UPDATE shedlock SET lock_until = lock_until - interval '1 hour'").update();

        assertThat(job.runOnce()).isGreaterThanOrEqualTo(1);

        assertThat(snapshots(project)).isEqualTo(1);
        assertThat(jdbc.sql("SELECT total_tasks FROM project_metric_snapshot WHERE project_id = :id")
                .param("id", UUID.fromString(project)).query(Integer.class).single()).isEqualTo(1);
    }

    // ------------------------------------------------------------------ helpers

    private static String id(HttpResponse<String> response) {
        return JsonPath.read(response.body(), "$.id");
    }

    private String createProject(String key) {
        HttpResponse<String> created = http.postJson("/api/v1/orgs/" + orgId + "/projects",
                "{\"key\":\"%s\",\"name\":\"Project %s\"}".formatted(key, key), owner.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return id(created);
    }

    private void createTask(String projectId, String title) {
        HttpResponse<String> created = http.postJson(
                "/api/v1/orgs/" + orgId + "/projects/" + projectId + "/tasks",
                "{\"title\":\"%s\"}".formatted(title), owner.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
    }

    private long snapshots(String projectId) {
        return jdbc.sql("SELECT count(*) FROM project_metric_snapshot WHERE project_id = :id")
                .param("id", UUID.fromString(projectId)).query(Long.class).single();
    }
}
