package com.flowpilot.notifications;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;

import com.flowpilot.support.PostgresIntegrationTest;
import com.flowpilot.support.RecordingInvitationMailer;
import com.flowpilot.support.TestHttp;
import com.flowpilot.support.TestUsers;
import com.flowpilot.support.TestUsers.TestUser;
import com.jayway.jsonpath.JsonPath;

/**
 * In-app notifications over real HTTP against a real database (backlog G3): assigning a task
 * notifies the assignee (not the assigner, not twice), a comment notifies the task's reporter and
 * assignee (not the author), a new organization member notifies the owners. Every lookup is
 * recipient-scoped, so users cannot see or touch each other's notifications.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(RecordingInvitationMailer.Config.class)
class NotificationsIT extends PostgresIntegrationTest {

    @Value("${local.server.port}")
    int port;

    @Autowired
    RecordingInvitationMailer mailer;

    private TestHttp http;
    private TestUser owner;
    private TestUser contributor;
    private TestUser manager;
    private TestUser outsider;
    private String orgId;
    private String projectId;

    @BeforeEach
    void setUp() {
        http = new TestHttp(port);
        owner = TestUsers.registerAndLogin(http, "Owner");
        outsider = TestUsers.registerAndLogin(http, "Outsider");

        orgId = json(http.postJson("/api/v1/orgs", "{\"name\":\"Acme\"}", owner.auth()), "$.id");
        projectId = createProject("ONE", "Project One");

        contributor = orgMember("Carol");
        addMember(contributor, "CONTRIBUTOR");
        manager = orgMember("Dan");
        addMember(manager, "MANAGER");
    }

    // ------------------------------------------------------------------ assignment

    @Test
    void assigningTask_notifiesTheAssigneeButNotWhoAssignedIt() {
        // setUp already joined two members, so the owner has their notifications: count deltas only
        long ownerUnreadBefore = unreadCount(owner);
        String task = createTask("Write the charter", contributor.id());

        var forAssignee = listNotifications(contributor);
        assertThat(JsonPath.<Integer>read(forAssignee, "$.totalElements")).isEqualTo(1);
        assertThat(JsonPath.<String>read(forAssignee, "$.items[0].type")).isEqualTo("TASK_ASSIGNED");
        assertThat(JsonPath.<String>read(forAssignee, "$.items[0].summary"))
                .contains("assigned you").contains("ONE-1").contains("Write the charter");
        assertThat(JsonPath.<String>read(forAssignee, "$.items[0].taskId")).isEqualTo(task);
        assertThat(JsonPath.<String>read(forAssignee, "$.items[0].readAt")).isNull();

        assertThat(unreadCount(owner)).isEqualTo(ownerUnreadBefore); // the assigner is never notified
        assertThat(unreadCount(contributor)).isEqualTo(1);
    }

    @Test
    void reassigningTask_notifiesOnlyTheNewAssignee() {
        String task = createTask("Changing hands", contributor.id());
        long version = JsonPath.<Integer>read(http.get(taskPath(task), owner.auth()).body(), "$.version");
        var reassigned = http.send("PATCH", taskPath(task),
                "{\"assigneeId\":\"%s\",\"version\":%d}".formatted(manager.id(), version), owner.auth());
        assertThat(reassigned.statusCode()).as(reassigned.body()).isEqualTo(200);

        assertThat(JsonPath.<Integer>read(listNotifications(manager), "$.totalElements")).isEqualTo(1);
        assertThat(JsonPath.<String>read(listNotifications(manager), "$.items[0].type"))
                .isEqualTo("TASK_ASSIGNED");
        // the first assignee was notified once, at creation — a reassignment elsewhere does not repeat it
        assertThat(JsonPath.<Integer>read(listNotifications(contributor), "$.totalElements")).isEqualTo(1);
    }

    @Test
    void updatingWithoutChangingTheAssignee_notifiesNobody() {
        String task = createTask("Stable assignment", contributor.id());
        long version = JsonPath.<Integer>read(http.get(taskPath(task), owner.auth()).body(), "$.version");
        http.send("PATCH", taskPath(task),
                "{\"title\":\"Renamed but same assignee\",\"assigneeId\":\"%s\",\"version\":%d}"
                        .formatted(contributor.id(), version),
                owner.auth());

        assertThat(JsonPath.<Integer>read(listNotifications(contributor), "$.totalElements")).isEqualTo(1);
    }

    // ------------------------------------------------------------------ comments

    @Test
    void comment_notifiesReporterAndAssigneeButNotTheAuthor() {
        String task = createTask("Commented task", contributor.id());
        long ownerUnreadBefore = unreadCount(owner);
        var added = http.postJson(taskPath(task) + "/comments", "{\"body\":\"Looks good to me\"}",
                manager.auth());
        assertThat(added.statusCode()).as(added.body()).isEqualTo(201);

        // the reporter (owner) hears about the comment — it is the newest notification for them
        assertThat(unreadCount(owner)).isEqualTo(ownerUnreadBefore + 1);
        assertThat(JsonPath.<String>read(listNotifications(owner), "$.items[0].type")).isEqualTo("TASK_COMMENT");
        assertThat(JsonPath.<String>read(listNotifications(owner), "$.items[0].summary"))
                .contains("commented on").contains("ONE-1");
        assertThat(JsonPath.<Integer>read(listNotifications(contributor), "$.totalElements")).isEqualTo(2);
        assertThat(unreadCount(manager)).isZero(); // the author already knows what they wrote
    }

    // ------------------------------------------------------------------ organization members

    @Test
    void memberJoining_notifiesOrganizationOwners() {
        long ownerUnreadBefore = unreadCount(owner);
        TestUser joiner = TestUsers.registerAndLogin(http, "Joiner");
        http.postJson("/api/v1/orgs/" + orgId + "/invitations",
                "{\"email\":\"%s\",\"role\":\"MEMBER\"}".formatted(joiner.email()), owner.auth());
        var accepted = http.postJson("/api/v1/invitations/accept",
                "{\"token\":\"%s\"}".formatted(mailer.tokenFor(joiner.email())), joiner.auth());
        assertThat(accepted.statusCode()).as(accepted.body()).isEqualTo(200);

        assertThat(unreadCount(owner)).isEqualTo(ownerUnreadBefore + 1);
        assertThat(JsonPath.<String>read(listNotifications(owner), "$.items[0].type")).isEqualTo("MEMBER_JOINED");
        assertThat(JsonPath.<String>read(listNotifications(owner), "$.items[0].summary"))
                .contains("joined the organization");
        assertThat(unreadCount(joiner)).isZero();
    }

    // ------------------------------------------------------------------ privacy and read state

    @Test
    void anotherUsersNotification_cannotBeReadOrMarked() {
        createTask("Private task", contributor.id());
        String notificationId = JsonPath.<String>read(listNotifications(contributor), "$.items[0].id");

        assertThat(http.get("/api/v1/notifications", outsider.auth()).statusCode()).isEqualTo(200);
        assertThat(JsonPath.<Integer>read(listNotifications(outsider), "$.totalElements")).isZero();

        var denied = http.post("/api/v1/notifications/" + notificationId + "/read", owner.auth());
        assertThat(denied.statusCode()).as(denied.body()).isEqualTo(404);
        assertThat(unreadCount(contributor)).isEqualTo(1);
    }

    @Test
    void markRead_andMarkAllRead_clearTheUnreadCount() {
        createTask("First task", contributor.id());
        createTask("Second task", contributor.id());
        String notificationId = JsonPath.<String>read(listNotifications(contributor), "$.items[0].id");

        var marked = http.post("/api/v1/notifications/" + notificationId + "/read", contributor.auth());
        assertThat(marked.statusCode()).as(marked.body()).isEqualTo(204);
        assertThat(unreadCount(contributor)).isEqualTo(1);
        assertThat(JsonPath.<String>read(listNotifications(contributor), "$.items[0].readAt")).isNotNull();

        var all = http.post("/api/v1/notifications/read-all", contributor.auth());
        assertThat(all.statusCode()).as(all.body()).isEqualTo(204);
        assertThat(unreadCount(contributor)).isZero();
        assertThat(JsonPath.<Integer>read(listNotifications(contributor, true), "$.totalElements")).isZero();
    }

    // ------------------------------------------------------------------ helpers

    private String listNotifications(TestUser user) {
        return http.get("/api/v1/notifications?page=0&size=20", user.auth()).body();
    }

    private String listNotifications(TestUser user, boolean unreadOnly) {
        return http.get("/api/v1/notifications?page=0&size=20&unreadOnly=" + unreadOnly, user.auth()).body();
    }

    private long unreadCount(TestUser user) {
        return Long.parseLong(json(http.get("/api/v1/notifications/unread-count", user.auth()), "$.count"));
    }

    private String createTask(String title, UUID assigneeId) {
        var created = http.postJson(
                "/api/v1/orgs/" + orgId + "/projects/" + projectId + "/tasks",
                "{\"title\":\"%s\",\"assigneeId\":\"%s\"}".formatted(title, assigneeId),
                owner.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json(created, "$.id");
    }

    private String taskPath(String taskId) {
        return "/api/v1/orgs/" + orgId + "/projects/" + projectId + "/tasks/" + taskId;
    }

    private String createProject(String key, String name) {
        var created = http.postJson("/api/v1/orgs/" + orgId + "/projects",
                "{\"key\":\"%s\",\"name\":\"%s\"}".formatted(key, name), owner.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return json(created, "$.id");
    }

    /** Registers a user and makes them a plain member of the organization (no project role yet). */
    private TestUser orgMember(String name) {
        TestUser user = TestUsers.registerAndLogin(http, name);
        http.postJson("/api/v1/orgs/" + orgId + "/invitations",
                "{\"email\":\"%s\",\"role\":\"MEMBER\"}".formatted(user.email()), owner.auth());
        var accepted = http.postJson("/api/v1/invitations/accept",
                "{\"token\":\"%s\"}".formatted(mailer.tokenFor(user.email())), user.auth());
        assertThat(accepted.statusCode()).as(accepted.body()).isEqualTo(200);
        return user;
    }

    private void addMember(TestUser user, String role) {
        var added = http.postJson(
                "/api/v1/orgs/" + orgId + "/projects/" + projectId + "/members",
                "{\"userId\":\"%s\",\"role\":\"%s\",\"weeklyCapacityPoints\":10}".formatted(user.id(), role),
                owner.auth());
        assertThat(added.statusCode()).as(added.body()).isEqualTo(200);
    }

    private static String json(HttpResponse<String> response, String path) {
        return String.valueOf((Object) JsonPath.read(response.body(), path));
    }
}
