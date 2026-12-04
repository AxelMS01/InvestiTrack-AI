package com.example.documentservice.api;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class AiDelegationTests {
    private Jwt user(String subject) {
        return Jwt.withTokenValue("user").header("alg", "none").subject(subject)
                .audience(List.of("research-platform-api")).build();
    }
    private Jwt exchanged(String subject) {
        return Jwt.withTokenValue("delegated").header("alg", "none").subject(subject)
                .audience(List.of("document-service")).claim("client_id", "ai-service").build();
    }
    @Test void onlyAcceptsMatchingValidatedUser() {
        var decoder=mock(JwtDecoder.class);
        when(decoder.decode("signed-user")).thenReturn(user("subject-a"));
        var request=new MockHttpServletRequest();
        request.addHeader("X-Delegated-Authorization", "Bearer signed-user");
        assertNotNull(SecurityConfiguration.aiDelegatedUser(request,decoder,"research-platform-api",exchanged("subject-a")));
        assertNull(SecurityConfiguration.aiDelegatedUser(request,decoder,"research-platform-api",exchanged("subject-b")));
        assertNull(SecurityConfiguration.aiDelegatedUser(request,decoder,"research-platform-api",exchanged("ai-service")));
        request.addHeader("X-Delegated-Authorization", "Bearer another");
        assertNull(SecurityConfiguration.aiDelegatedUser(request,decoder,"research-platform-api",exchanged("subject-a")));
    }
    @Test void rejectsExpiredOrInvalidSignature() {
        var decoder=mock(JwtDecoder.class);
        when(decoder.decode("invalid")).thenThrow(new JwtException("invalid"));
        var request=new MockHttpServletRequest();
        request.addHeader("X-Delegated-Authorization", "Bearer invalid");
        assertNull(SecurityConfiguration.aiDelegatedUser(request,decoder,"research-platform-api",exchanged("subject-a")));
    }
}
