package com.flowpilot.collaboration;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.List;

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
 * Integration tests for the project activity feed: task and project events land as activity rows
 * (TASK_CREATED, TASK_STATUS_CHANGED, MEMBER_ADDED, MEMBER_REMOVED, MILESTONE_COMPLETED), a
 * non-member gets 404, and the {@code before} cursor pages through the feed.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@Import(RecordingInvitationMailer.Config.class)
class ActivityIT extends PostgresIntegrationTest {

    @Value("${local.server.port}")
    int port;

    @Autowired
    RecordingInvitationMailer mailer;

    private TestHttp http;
    private TestUser alice;
    private String orgA;
    private String one;

    @BeforeEach
    void setUp() {
        http = new TestHttp(port);
        alice = TestUsers.registerAndLogin(http, "Alice");
        orgA = JsonPath.read(http.postJson("/api/v1/orgs", "{\"name\":\"Org A\"}", alice.auth()).body(), "$.id");
        one = JsonPath.read(http.postJson("/api/v1/orgs/" + orgA + "/projects",
                "{\"key\":\"ONE\",\"name\":\"Project One\"}", alice.auth()).body(), "$.id");
    }

    // ------------------------------------------------------------------ helpers

    private String activityUrl() {
        return "/api/v1/orgs/" + orgA + "/projects/" + one + "/activity";
    }

    private String tasksUrl() {
        return "/api/v1/orgs/" + orgA + "/projects/" + one + "/tasks";
    }

    private String taskUrl(String taskId) {
        return tasksUrl() + "/" + taskId;
    }

    private String membersUrl() {
        return "/api/v1/orgs/" + orgA + "/projects/" + one + "/members";
    }

    private String createTask(String title) {
        HttpResponse<String> created = http.postJson(tasksUrl(), "{\"title\":\"" + title + "\"}",
                alice.auth());
        assertThat(created.statusCode()).as(created.body()).isEqualTo(201);
        return JsonPath.read(created.body(), "$.id");
    }

    /** All activity types, newest first. */
    private List<String> feedTypes() {
        HttpResponse<String> feed = http.get(activityUrl(), alice.auth());
        assertThat(feed.statusCode()).as(feed.body()).isEqualTo(200);
        return JsonPath.read(feed.body(), "$[*].type");
    }

    private TestUser orgMember(String name, String orgRole) {
        TestUser user = TestUsers.registerAndLogin(http, name);
        http.postJson("/api/v1/orgs/" + orgA + "/invitations",
                "{\"email\":\"%s\",\"role\":\"%s\"}".formatted(user.email(), orgRole), alice.auth());
        HttpResponse<String> accepted = http.postJson("/api/v1/invitations/accept",
                "{\"token\":\"%s\"}".formatted(mailer.tokenFor(user.email())), user.auth());
        assertThat(accepted.statusCode()).as(accepted.body()).isEqualTo(200);
        return user;
    }

    // ------------------------------------------------------------------ task events

    @Test
    void taskCreation_and_statusChange_appearInFeed() {
        String taskId = createTask("Write the design doc");

        HttpResponse<String> feed = http.get(activityUrl(), alice.auth());
        assertThat(feed.statusCode()).as(feed.body()).isEqualTo(200);
        assertThat(JsonPath.<List<String>>read(feed.body(), "$[*].type"))
                .containsExactly("TASK_CREATED");
        assertThat(JsonPath.<String>read(feed.body(), "$[0].summary"))
                .contains("ONE-1").contains("Write the design doc");
        assertThat(JsonPath.<String>read(feed.body(), "$[0].actorName")).isEqualTo("Alice");
        assertThat(JsonPath.<String>read(feed.body(), "$[0].taskId")).isEqualTo(taskId);

        int version = JsonPath.<Integer>read(http.get(taskUrl(taskId), alice.auth()).body(), "$.version");
        HttpResponse<String> moved = http.postJson(taskUrl(taskId) + "/status",
                "{\"status\":\"IN_PROGRESS\",\"version\":" + version + "}", alice.auth());
        assertThat(moved.statusCode()).as(moved.body()).isEqualTo(200);

        assertThat(feedTypes()).containsExactly("TASK_STATUS_CHANGED", "TASK_CREATED");
        HttpResponse<String> feedAfter = http.get(activityUrl(), alice.auth());
        assertThat(JsonPath.<String>read(feedAfter.body(), "$[0].summary"))
                .contains("ONE-1").contains("from TODO").contains("to IN_PROGRESS");
    }

    @Test
    void memberEvents_appearInFeed() {
        TestUser bob = orgMember("Bob", "MEMBER");
        HttpResponse<String> added = http.postJson(membersUrl(),
                "{\"userId\":\"%s\",\"role\":\"CONTRIBUTOR\",\"weeklyCapacityPoints\":10}".formatted(bob.id()),
                alice.auth());
        assertThat(added.statusCode()).as(added.body()).isBetween(200, 299);

        HttpResponse<String> removed = http.send("DELETE", membersUrl() + "/" + bob.id(), null, alice.auth());
        assertThat(removed.statusCode()).as(removed.body()).isBetween(200, 299);

        assertThat(feedTypes()).containsExactly("MEMBER_REMOVED", "MEMBER_ADDED");
        HttpResponse<String> feed = http.get(activityUrl(), alice.auth());
        assertThat(JsonPath.<String>read(feed.body(), "$[1].summary"))
                .contains("Bob").contains("joined the project as CONTRIBUTOR");
        assertThat(JsonPath.<String>read(feed.body(), "$[0].summary"))
                .contains("Bob").contains("was removed from the project");
    }

    @Test
    void milestoneCompletion_appearsInFeed() {
        HttpResponse<String> milestone = http.postJson(
                "/api/v1/orgs/" + orgA + "/projects/" + one + "/milestones",
                "{\"name\":\"Alpha\"}", alice.auth());
        assertThat(milestone.statusCode()).as(milestone.body()).isBetween(200, 299);
        String milestoneId = JsonPath.read(milestone.body(), "$.id");

        HttpResponse<String> completed = http.postJson(
                "/api/v1/orgs/" + orgA + "/projects/" + one + "/milestones/" + milestoneId + "/complete",
                "{\"version\":0}", alice.auth());
        assertThat(completed.statusCode()).as(completed.body()).isEqualTo(200);

        assertThat(feedTypes()).containsExactly("MILESTONE_COMPLETED");
        HttpResponse<String> feed = http.get(activityUrl(), alice.auth());
        assertThat(JsonPath.<String>read(feed.body(), "$[0].summary")).contains("completed milestone M-1");
    }

    // ------------------------------------------------------------------ access + paging

    @Test
    void activityRequiresMembership() {
        TestUser mallory = TestUsers.registerAndLogin(http, "Mallory");
        HttpResponse<String> resp = http.get(activityUrl(), mallory.auth());
        assertThat(resp.statusCode()).isEqualTo(404);
        assertThat(resp.body()).doesNotContain("ONE");
    }

    @Test
    void beforeCursor_pagesThroughTheFeed() throws InterruptedException {
        createTask("First");
        Thread.sleep(20); // keep the two rows' created_at strictly ordered for the cursor
        createTask("Second");

        HttpResponse<String> pageOne = http.get(activityUrl() + "?limit=1", alice.auth());
        assertThat(pageOne.statusCode()).as(pageOne.body()).isEqualTo(200);
        assertThat(JsonPath.<List<Object>>read(pageOne.body(), "$")).hasSize(1);
        assertThat(JsonPath.<String>read(pageOne.body(), "$[0].summary")).contains("Second");
        String oldestSeen = JsonPath.read(pageOne.body(), "$[0].createdAt");

        HttpResponse<String> pageTwo = http.get(activityUrl() + "?before=" + oldestSeen + "&limit=10",
                alice.auth());
        assertThat(pageTwo.statusCode()).as(pageTwo.body()).isEqualTo(200);
        assertThat(JsonPath.<String>read(pageTwo.body(), "$[0].summary")).contains("First");
        assertThat(JsonPath.<String>read(pageTwo.body(), "$[0].createdAt")).isLessThan(oldestSeen);
    }
}
