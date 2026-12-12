package com.flowpilot.analytics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.http.HttpResponse;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

import com.flowpilot.support.PostgresIntegrationTest;
import com.flowpilot.support.RecordingInvitationMailer;
import com.flowpilot.support.TestHttp;
import com.flowpilot.support.TestUsers;
import com.flowpilot.support.TestUsers.TestUser;
import com.jayway.jsonpath.JsonPath;

/**
 * Project analytics over real HTTP and a real database: the numbers, the health score, access rules
 * (outsiders get 404, viewers cannot store snapshots), isolation between projects, and the database
 * foreign key on snapshots.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(RecordingInvitationMailer.Config.class)
class AnalyticsIT extends PostgresIntegrationTest {

    @Value("${local.server.port}")
    int port;

    @Autowired
    RecordingInvitationMailer mailer;

    @Autowired
    JdbcClient jdbc;

    private TestHttp http;
    private TestUser owner;
    private String orgId;
    private String project;

    @BeforeEach
    void setUp() {
        http = new TestHttp(port);
        owner = TestUsers.registerAndLogin(http, "Owner");
        orgId = json(http.postJson("/api/v1/orgs", "{\"name\":\"Acme\"}", owner.auth()), "$.id");
        project = createProject("FP", "FlowPilot");
    }

    // ------------------------------------------------------------------ numbers

    @Test
    void summary_countsTasksAndComputesTheHealthScore() {
        TaskRef done = createTask(project, "{\"title\":\"Done task\"}");
        setStatus(project, done, "DONE");
        TaskRef late = createTask(project, "{\"title\":\"Late task\",\"dueDate\":\"2020-01-01\"}");
        TaskRef blocked = createTask(project, "{\"title\":\"Blocked task\"}");
        TaskRef cancelled = createTask(project, "{\"title\":\"Cancelled task\"}");
        setStatus(project, cancelled, "CANCELLED");
        createTask(project, "{\"title\":\"Plain open task\"}");
        HttpResponse<String> dependency = http.send("PUT", tasks(project) + "/" + blocked.id()
                + "/dependencies/" + late.id(), null, owner.auth());
        assertThat(dependency.statusCode()).as(dependency.body()).isEqualTo(204);

        HttpResponse<String> response = http.get(analytics(project) + "/summary", owner.auth());

        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        assertThat(json(response, "$.source")).isEqualTo("CALCULATED");
        // cancelled tasks are not counted
        assertThat(number(response, "$.tasks.total")).isEqualTo(4);
        assertThat(number(response, "$.tasks.done")).isEqualTo(1);
        assertThat(number(response, "$.tasks.open")).isEqualTo(3);
        assertThat(number(response, "$.tasks.overdue")).isEqualTo(1);
        assertThat(number(response, "$.tasks.blocked")).isEqualTo(1);
        assertThat(JsonPath.<Double>read(response.body(), "$.tasks.completionRatio")).isEqualTo(0.25);
        // 100 - 35 * (1/3) - 25 * (1/3) = 80
        assertThat(number(response, "$.health.score")).isEqualTo(80);
        assertThat(json(response, "$.health.band")).isEqualTo("GREEN");
        assertThat(JsonPath.<List<String>>read(response.body(), "$.health.factors[*].name"))
                .containsExactly("overdue", "blocked", "scheduleSlip", "overload");
    }

    @Test
    void summary_blockedFollowsTheBlockerStatus() {
        TaskRef blocker = createTask(project, "{\"title\":\"Blocker\"}");
        TaskRef waiting = createTask(project, "{\"title\":\"Waiting\"}");
        http.send("PUT", tasks(project) + "/" + waiting.id() + "/dependencies/" + blocker.id(), null, owner.auth());
        assertThat(number(http.get(analytics(project) + "/summary", owner.auth()), "$.tasks.blocked")).isEqualTo(1);

        setStatus(project, blocker, "DONE");

        assertThat(number(http.get(analytics(project) + "/summary", owner.auth()), "$.tasks.blocked")).isZero();
    }

    @Test
    void summary_listsOpenMilestones() {
        createMilestone(project, "{\"name\":\"Beta\"}");

        HttpResponse<String> response = http.get(analytics(project) + "/summary", owner.auth());

        assertThat(number(response, "$.milestones.open")).isEqualTo(1);
        assertThat(JsonPath.<List<String>>read(response.body(), "$.milestones.upcoming[*].name"))
                .containsExactly("Beta");
    }

    @Test
    void summary_ignoresTasksOfAnotherProject() {
        String other = createProject("OTH", "Other");
        createTask(other, "{\"title\":\"Elsewhere\"}");
        createTask(other, "{\"title\":\"Elsewhere too\"}");

        HttpResponse<String> response = http.get(analytics(project) + "/summary", owner.auth());

        assertThat(number(response, "$.tasks.total")).isZero();
        assertThat(number(response, "$.health.score")).isEqualTo(100);
    }

    @Test
    void workload_flagsAnOverloadedMember() {
        TestUser carol = orgMember("Carol", "MEMBER");
        addMember(project, carol, "CONTRIBUTOR", 10);
        createTask(project, "{\"title\":\"Big one\",\"assigneeId\":\"%s\",\"estimatePoints\":15}".formatted(carol.id()));
        createTask(project, "{\"title\":\"Nobody's\"}");

        HttpResponse<String> response = http.get(analytics(project) + "/workload", owner.auth());

        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        String member = "$.members[?(@.userId == '%s')]".formatted(carol.id());
        assertThat(JsonPath.<List<Boolean>>read(response.body(), member + ".overloaded")).containsExactly(true);
        assertThat(JsonPath.<List<Integer>>read(response.body(), member + ".openEstimatePoints")).containsExactly(15);
        assertThat(JsonPath.<List<Integer>>read(response.body(), member + ".openTasks")).containsExactly(1);
        assertThat(number(response, "$.unassignedOpenTasks")).isEqualTo(1);
    }

    // ------------------------------------------------------------------ snapshots and trend

    @Test
    void snapshot_isStoredOncePerDayAndShownInTheTrend() {
        createTask(project, "{\"title\":\"One\"}");
        createTask(project, "{\"title\":\"Two\"}");

        HttpResponse<String> first = http.post(analytics(project) + "/snapshots", owner.auth());
        assertThat(first.statusCode()).as(first.body()).isEqualTo(200);
        assertThat(number(first, "$.totalTasks")).isEqualTo(2);

        createTask(project, "{\"title\":\"Three\"}");
        HttpResponse<String> second = http.post(analytics(project) + "/snapshots", owner.auth());
        assertThat(number(second, "$.totalTasks")).isEqualTo(3);

        HttpResponse<String> trend = http.get(analytics(project) + "/trend?days=7", owner.auth());
        assertThat(trend.statusCode()).as(trend.body()).isEqualTo(200);
        // the second call replaced the first: still one point for today
        assertThat(JsonPath.<List<Object>>read(trend.body(), "$.points")).hasSize(1);
        assertThat(number(trend, "$.points[0].totalTasks")).isEqualTo(3);
        assertThat(number(trend, "$.days")).isEqualTo(7);
    }

    @Test
    void trend_withoutSnapshots_isEmpty() {
        HttpResponse<String> trend = http.get(analytics(project) + "/trend", owner.auth());

        assertThat(trend.statusCode()).as(trend.body()).isEqualTo(200);
        assertThat(JsonPath.<List<Object>>read(trend.body(), "$.points")).isEmpty();
        assertThat(number(trend, "$.days")).isEqualTo(30);
    }

    @Test
    void trend_rejectsADaysValueOutOfRange() {
        assertThat(http.get(analytics(project) + "/trend?days=0", owner.auth()).statusCode()).isEqualTo(400);
        assertThat(http.get(analytics(project) + "/trend?days=366", owner.auth()).statusCode()).isEqualTo(400);
    }

    // ------------------------------------------------------------------ access

    @Test
    void outsider_getsNotFoundEverywhere() {
        TestUser mallory = TestUsers.registerAndLogin(http, "Mallory");

        assertThat(http.get(analytics(project) + "/summary", mallory.auth()).statusCode()).isEqualTo(404);
        assertThat(http.get(analytics(project) + "/workload", mallory.auth()).statusCode()).isEqualTo(404);
        assertThat(http.get(analytics(project) + "/trend", mallory.auth()).statusCode()).isEqualTo(404);
        assertThat(http.post(analytics(project) + "/snapshots", mallory.auth()).statusCode()).isEqualTo(404);
        assertThat(rowCount()).isZero();
    }

    @Test
    void orgMemberWhoIsNotOnTheProject_getsNotFound() {
        TestUser carol = orgMember("Carol", "MEMBER");

        assertThat(http.get(analytics(project) + "/summary", carol.auth()).statusCode()).isEqualTo(404);
        assertThat(http.get(analytics(project) + "/workload", carol.auth()).statusCode()).isEqualTo(404);
    }

    @Test
    void unknownProject_getsNotFoundEvenForTheOrgOwner() {
        String path = "/api/v1/orgs/" + orgId + "/projects/" + UUID.randomUUID() + "/analytics/summary";

        assertThat(http.get(path, owner.auth()).statusCode()).isEqualTo(404);
    }

    @Test
    void viewer_canReadButCannotStoreSnapshots() {
        TestUser victor = orgMember("Victor", "MEMBER");
        addMember(project, victor, "VIEWER", 0);

        assertThat(http.get(analytics(project) + "/summary", victor.auth()).statusCode()).isEqualTo(200);
        assertThat(http.get(analytics(project) + "/workload", victor.auth()).statusCode()).isEqualTo(200);
        assertThat(http.get(analytics(project) + "/trend", victor.auth()).statusCode()).isEqualTo(200);
        assertThat(http.post(analytics(project) + "/snapshots", victor.auth()).statusCode()).isEqualTo(403);
        assertThat(rowCount()).isZero();
    }

    @Test
    void contributor_cannotStoreSnapshots() {
        TestUser mia = orgMember("Mia", "MEMBER");
        addMember(project, mia, "CONTRIBUTOR", 10);

        assertThat(http.post(analytics(project) + "/snapshots", mia.auth()).statusCode()).isEqualTo(403);
    }

    @Test
    void memberOfOneProject_cannotReadAnother() {
        String other = createProject("OTH", "Other");
        TestUser mia = orgMember("Mia", "MEMBER");
        addMember(other, mia, "CONTRIBUTOR", 10);

        assertThat(http.get(analytics(other) + "/summary", mia.auth()).statusCode()).isEqualTo(200);
        assertThat(http.get(analytics(project) + "/summary", mia.auth()).statusCode()).isEqualTo(404);
    }

    // ------------------------------------------------------------------ database

    @Test
    void database_refusesSnapshotsOfUnknownOrForeignProjects() {
        UUID org = UUID.fromString(orgId);
        UUID real = UUID.fromString(project);
        UUID foreignOrg = UUID.fromString(json(http.postJson("/api/v1/orgs", "{\"name\":\"Other Org\"}",
                owner.auth()), "$.id"));

        assertThat(insertSnapshot(org, real)).isEqualTo(1);
        assertThatThrownBy(() -> insertSnapshot(org, UUID.randomUUID()))
                .isInstanceOf(DataIntegrityViolationException.class);
        // right project, wrong organization
        assertThatThrownBy(() -> insertSnapshot(foreignOrg, real))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    // ------------------------------------------------------------------ helpers

    private record TaskRef(String id, long version) {
    }

    private static String json(HttpResponse<String> response, String path) {
        return String.valueOf((Object) JsonPath.read(response.body(), path));
    }

    private static int number(HttpResponse<String> response, String path) {
        return ((Number) JsonPath.read(response.body(), path)).intValue();
    }

    private String projects() {
        return "/api/v1/orgs/" + orgId + "/projects";
    }

    private String analytics(String projectId) {
        return projects() + "/" + projectId + "/analytics";
    }

    private String tasks(String projectId) {
        return projects() + "/" + projectId + "/tasks";
    }

    private String createProject(String key, String name) {
        HttpResponse<String> created = http.postJson(projects(),
                "{\"key\":\"%s\",\"name\":\"%s\"}".formatted(key, name), owner.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json(created, "$.id");
    }

    private TaskRef createTask(String projectId, String body) {
        HttpResponse<String> created = http.postJson(tasks(projectId), body, owner.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return new TaskRef(json(created, "$.id"), ((Number) JsonPath.read(created.body(), "$.version")).longValue());
    }

    private void setStatus(String projectId, TaskRef task, String status) {
        HttpResponse<String> changed = http.postJson(tasks(projectId) + "/" + task.id() + "/status",
                "{\"status\":\"%s\",\"version\":%d}".formatted(status, task.version()), owner.auth());
        assertThat(changed.statusCode()).as(changed.body()).isEqualTo(200);
    }

    private void createMilestone(String projectId, String body) {
        HttpResponse<String> created = http.postJson(projects() + "/" + projectId + "/milestones", body, owner.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(200);
    }

    private TestUser orgMember(String name, String orgRole) {
        TestUser user = TestUsers.registerAndLogin(http, name);
        http.postJson("/api/v1/orgs/" + orgId + "/invitations",
                "{\"email\":\"%s\",\"role\":\"%s\"}".formatted(user.email(), orgRole), owner.auth());
        HttpResponse<String> accepted = http.postJson("/api/v1/invitations/accept",
                "{\"token\":\"%s\"}".formatted(mailer.tokenFor(user.email())), user.auth());
        assertThat(accepted.statusCode()).as(accepted.body()).isEqualTo(200);
        return user;
    }

    private void addMember(String projectId, TestUser user, String role, int weeklyCapacity) {
        HttpResponse<String> added = http.postJson(projects() + "/" + projectId + "/members",
                "{\"userId\":\"%s\",\"role\":\"%s\",\"weeklyCapacityPoints\":%d}"
                        .formatted(user.id(), role, weeklyCapacity),
                owner.auth());
        assertThat(added.statusCode()).as(added.body()).isIn(200, 201);
    }

    private long rowCount() {
        return jdbc.sql("SELECT count(*) FROM project_metric_snapshot WHERE project_id = :p")
                .param("p", UUID.fromString(project))
                .query(Long.class)
                .single();
    }

    private int insertSnapshot(UUID org, UUID projectId) {
        return jdbc.sql("""
                INSERT INTO project_metric_snapshot
                    (project_id, snapshot_date, org_id, total_tasks, done_tasks, overdue_tasks, blocked_tasks,
                     health_score, created_at)
                VALUES (:project, CURRENT_DATE, :org, 0, 0, 0, 0, 100, :now)
                """)
                .param("project", projectId)
                .param("org", org)
                .param("now", OffsetDateTime.now())
                .update();
    }
}
