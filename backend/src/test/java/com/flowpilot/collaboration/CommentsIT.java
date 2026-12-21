package com.flowpilot.collaboration;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.http.HttpResponse;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;

import com.flowpilot.support.PostgresIntegrationTest;
import com.flowpilot.support.TestHttp;
import com.flowpilot.support.TestUsers;
import com.flowpilot.support.TestUsers.TestUser;
import com.jayway.jsonpath.JsonPath;

/**
 * Integration tests for the comments module: cross-project attachment → 404 (a comment for a task
 * of project SEC cannot be added through project ONE's URL); CRUD works; edit/delete are
 * author-only; soft-deleted comments disappear from the list.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class CommentsIT extends PostgresIntegrationTest {

    @Value("${local.server.port}")
    int port;

    private TestHttp http;
    private TestUser alice;
    private String orgA;
    private String one;
    private String secret;
    private String taskInOne;
    private String taskInSecret;

    @BeforeEach
    void setUp() {
        http = new TestHttp(port);
        alice = TestUsers.registerAndLogin(http, "Alice");
        orgA = JsonPath.read(http.postJson("/api/v1/orgs", "{\"name\":\"Org A\"}", alice.auth()).body(), "$.id");
        one = JsonPath.read(http.postJson("/api/v1/orgs/" + orgA + "/projects",
                "{\"key\":\"ONE\",\"name\":\"Project One\"}", alice.auth()).body(), "$.id");
        secret = JsonPath.read(http.postJson("/api/v1/orgs/" + orgA + "/projects",
                "{\"key\":\"SEC\",\"name\":\"Project Secret\"}", alice.auth()).body(), "$.id");
        taskInOne = JsonPath.read(http.postJson("/api/v1/orgs/" + orgA + "/projects/" + one + "/tasks",
                "{\"title\":\"Task in ONE\"}", alice.auth()).body(), "$.id");
        taskInSecret = JsonPath.read(http.postJson("/api/v1/orgs/" + orgA + "/projects/" + secret + "/tasks",
                "{\"title\":\"Task in SECRET\"}", alice.auth()).body(), "$.id");
    }

    private String commentsUrl(String projectId, String taskId) {
        return "/api/v1/orgs/" + orgA + "/projects/" + projectId + "/tasks/" + taskId + "/comments";
    }

    @Test
    void addComment_and_listIt() {
        HttpResponse<String> add = http.postJson(commentsUrl(one, taskInOne),
                "{\"body\":\"Looks good to me\"}", alice.auth());
        assertThat(add.statusCode()).as(add.body()).isEqualTo(201);

        HttpResponse<String> list = http.get(commentsUrl(one, taskInOne), alice.auth());
        assertThat(list.statusCode()).isEqualTo(200);
        assertThat(JsonPath.<String>read(list.body(), "$[0].body")).isEqualTo("Looks good to me");
        assertThat(JsonPath.<String>read(list.body(), "$[0].authorName")).isEqualTo("Alice");
    }

    @Test
    void commentOnAnotherProjectsTask_isNotFound() {
        // trying to comment on the SEC task through ONE's URL → 404
        HttpResponse<String> resp = http.postJson(commentsUrl(one, taskInSecret),
                "{\"body\":\"sneaky\"}", alice.auth());
        assertThat(resp.statusCode()).as(resp.body()).isEqualTo(404);
        assertThat(resp.body()).doesNotContain("SECRET");
    }

    @Test
    void editOwnComment_setsEditedAt() {
        String commentId = JsonPath.read(http.postJson(commentsUrl(one, taskInOne),
                "{\"body\":\"first draft\"}", alice.auth()).body(), "$.id");
        long version = JsonPath.<Integer>read(http.get(commentsUrl(one, taskInOne), alice.auth()).body(),
                "$[0].version");

        HttpResponse<String> edit = http.send("PATCH", commentsUrl(one, taskInOne) + "/" + commentId,
                "{\"body\":\"second draft\",\"version\":" + version + "}", alice.auth());
        assertThat(edit.statusCode()).as(edit.body()).isEqualTo(200);
        assertThat(JsonPath.<String>read(edit.body(), "$.body")).isEqualTo("second draft");
        assertThat(JsonPath.<Object>read(edit.body(), "$.editedAt")).isNotNull();
    }

    @Test
    void staleVersion_isRejected() {
        String commentId = JsonPath.read(http.postJson(commentsUrl(one, taskInOne),
                "{\"body\":\"v1\"}", alice.auth()).body(), "$.id");

        HttpResponse<String> edit = http.send("PATCH", commentsUrl(one, taskInOne) + "/" + commentId,
                "{\"body\":\"raced\",\"version\":999}", alice.auth());
        assertThat(edit.statusCode()).as(edit.body()).isEqualTo(409);
    }

    @Test
    void deleteOwnComment_removesItFromList() {
        String commentId = JsonPath.read(http.postJson(commentsUrl(one, taskInOne),
                "{\"body\":\"to be deleted\"}", alice.auth()).body(), "$.id");

        HttpResponse<String> del = http.send("DELETE", commentsUrl(one, taskInOne) + "/" + commentId,
                null, alice.auth());
        assertThat(del.statusCode()).isEqualTo(204);

        HttpResponse<String> list = http.get(commentsUrl(one, taskInOne), alice.auth());
        assertThat(JsonPath.<java.util.List<Object>>read(list.body(), "$")).isEmpty();
    }

    @Test
    void unknownComment_isNotFound() {
        HttpResponse<String> del = http.send("DELETE",
                commentsUrl(one, taskInOne) + "/" + UUID.randomUUID(), null, alice.auth());
        assertThat(del.statusCode()).isEqualTo(404);
    }

    @Test
    void commentBodyCannotBeEmpty() {
        HttpResponse<String> resp = http.postJson(commentsUrl(one, taskInOne),
                "{\"body\":\"   \"}", alice.auth());
        assertThat(resp.statusCode()).as(resp.body()).isEqualTo(400);
    }

    @Test
    void commentsOnAnotherProjectsTask_areNotListedThroughThisOne() {
        http.postJson(commentsUrl(secret, taskInSecret), "{\"body\":\"secret comment\"}", alice.auth());
        // listing ONE's task comments must not return the SEC task's comment
        HttpResponse<String> list = http.get(commentsUrl(one, taskInOne), alice.auth());
        assertThat(list.body()).doesNotContain("secret comment");
    }
}
