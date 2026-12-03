package com.example.aiservice.config;

import org.springframework.ai.chat.model.ToolContext;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Map;

import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;
import static org.junit.jupiter.api.Assertions.assertThrows;

class RestClientConfigTests {
    @AfterEach
    void clearRequestContext() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void propagatesCallerAuthorizationToOutboundServices() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer caller-token");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        RestClient.Builder builder = new RestClientConfig().investiTrackRestClientBuilder()
                .baseUrl("http://service.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("http://service.test/authorized-resource"))
                .andExpect(header("Authorization", "Bearer caller-token"))
                .andRespond(withSuccess("{}", org.springframework.http.MediaType.APPLICATION_JSON));

        builder.build().get().uri("/authorized-resource").retrieve().body(String.class);
        server.verify();
    }

    @Test
    void propagatesExplicitToolContextWhenServletRequestContextIsUnavailable() {
        RestClient.Builder builder = new RestClientConfig().investiTrackRestClientBuilder()
                .baseUrl("http://service.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("http://service.test/authorized-resource"))
                .andExpect(header("Authorization", "Bearer delegated-caller-token"))
                .andRespond(withSuccess("{}", org.springframework.http.MediaType.APPLICATION_JSON));
        ToolContext toolContext = new ToolContext(Map.of(
                CallerToolContext.AUTHORIZATION, "delegated-caller-token",
                CallerToolContext.SUBJECT_ID, "user-1",
                CallerToolContext.AUTHORIZED_DOCUMENTS, Map.of()));

        CallerToolContext.with(toolContext, () -> {
            builder.build().get().uri("/authorized-resource").retrieve().body(String.class);
            return null;
        });

        server.verify();
    }

    @Test
    void workloadClientUsesOnlyItsConfiguredBearerToken() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer caller-token");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        RestClient.Builder builder = new RestClientConfig().workloadRestClientBuilder("service-token")
                .baseUrl("http://service.test");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        server.expect(requestTo("http://service.test/internal-resource"))
                .andExpect(header("Authorization", "Bearer service-token"))
                .andRespond(withSuccess("{}", org.springframework.http.MediaType.APPLICATION_JSON));

        builder.build().get().uri("/internal-resource").retrieve().body(String.class);
        server.verify();
    }

    @Test
    void rejectsAnEmptyWorkloadToken() {
        assertThrows(IllegalArgumentException.class,
                () -> new RestClientConfig().workloadRestClientBuilder(" "));
    }
}
