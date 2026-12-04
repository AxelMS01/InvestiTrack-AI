package com.example.aiservice.client;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class IdentityServiceClientTests {
    @Test void acceptsOnlyActiveProfilesWithAnAiRole() {
        var builder=RestClient.builder().baseUrl("http://identity.test");
        var server=MockRestServiceServer.bindTo(builder).build();
        var client=new IdentityServiceClient(builder.build());
        String id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
        for (String role : new String[]{"RESEARCHER","AUDITOR"}) {
            server.expect(requestTo("http://identity.test/api/v1/me"))
                .andExpect(header("Authorization","Bearer signed-token"))
                .andRespond(withSuccess("{\"id\":\""+id+"\",\"status\":\"ACTIVE\",\"roles\":[\""+role+"\"]}",MediaType.APPLICATION_JSON));
        }
        assertEquals(id,client.applicationId("signed-token"));
        assertThrows(ResponseStatusException.class,()->client.applicationId("signed-token"));
        server.verify();
    }
}
