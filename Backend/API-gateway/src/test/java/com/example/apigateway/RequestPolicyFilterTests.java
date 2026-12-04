package com.example.apigateway;

import com.example.apigateway.config.GatewayProperties;
import com.example.apigateway.web.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.security.authentication.TestingAuthenticationToken;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Flux;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;

import java.net.URI;
import java.time.*;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;

class RequestPolicyFilterTests {
    @Test void fixedLengthUploadIsForwardedInChunks() {
        var properties = new GatewayProperties("issuer", "jwks", "audience", List.of("http://localhost"), 100,
                new GatewayProperties.RateLimit(10, 60, 10), java.util.Set.of(), Map.of("identity", URI.create("http://localhost")));
        var policy=new RequestPolicyFilter(properties,new Problems(new ObjectMapper()),Clock.systemUTC());
        var factory=new DefaultDataBufferFactory();
        var request=MockServerHttpRequest.put("/api/v1/document-uploads/12345678-1234-1234-1234-123456789012/content")
                .header("Content-Length","6").body(Flux.just(factory.wrap(new byte[3]),factory.wrap(new byte[3])));
        var exchange=MockServerWebExchange.from(request);
        var user=exchange.mutate().principal(Mono.just(new TestingAuthenticationToken("alice",null))).build();
        var count=new AtomicLong();
        policy.filter(user,next->next.getRequest().getBody().doOnNext(buffer->{count.incrementAndGet();org.springframework.core.io.buffer.DataBufferUtils.release(buffer);}).then()).block();
        assertThat(count.get()).isEqualTo(2);
    }
    @Test void documentUploadRejectsOversizedDeclaredAndChunkedBodies() {
        var properties = new GatewayProperties("issuer", "jwks", "audience", List.of("http://localhost"), 100,
                new GatewayProperties.RateLimit(10, 60, 10), java.util.Set.of(), Map.of("identity", URI.create("http://localhost")));
        var policy = new RequestPolicyFilter(properties, new Problems(new ObjectMapper()), Clock.systemUTC());
        String path="/api/v1/document-uploads/12345678-1234-1234-1234-123456789012/content";
        var declared=MockServerWebExchange.from(MockServerHttpRequest.put(path).header("Content-Length","50000001").build());
        var authenticated=declared.mutate().principal(Mono.just(new TestingAuthenticationToken("alice",null))).build();
        policy.filter(authenticated,next->{throw new AssertionError("oversized request was forwarded");}).block();
        assertThat(declared.getResponse().getStatusCode()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE);
        var factory=new DefaultDataBufferFactory();
        var chunks=Flux.range(0,51).map(i->factory.wrap(new byte[1_000_000]));
        var chunked=MockServerWebExchange.from(MockServerHttpRequest.put(path).body(chunks));
        var user=chunked.mutate().principal(Mono.just(new TestingAuthenticationToken("bob",null))).build();
        policy.filter(user,next->{throw new AssertionError("oversized chunked request was forwarded");}).block();
        assertThat(chunked.getResponse().getStatusCode()).isEqualTo(HttpStatus.LENGTH_REQUIRED);
    }
    @Test void limitsPerSubjectBoundsMemoryAndRecoversAfterWindowExpires() {
        var now = new AtomicLong(1000);
        var clock = new Clock() {
            @Override public ZoneId getZone() { return ZoneOffset.UTC; }
            @Override public Clock withZone(ZoneId zone) { return this; }
            @Override public Instant instant() { return Instant.ofEpochMilli(now.get()); }
        };
        var properties = new GatewayProperties("issuer", "jwks", "audience", List.of("http://localhost"), 100,
                new GatewayProperties.RateLimit(2, 60, 2), java.util.Set.of(),
                Map.of("identity", URI.create("http://localhost")));
        var policy = new RequestPolicyFilter(properties, new Problems(new ObjectMapper()), clock);
        assertThat(request(policy, "alice").getResponse().getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(request(policy, "alice").getResponse().getStatusCode()).isEqualTo(HttpStatus.OK);
        var rejected = request(policy, "alice");
        assertThat(rejected.getResponse().getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(rejected.getResponse().getHeaders().getFirst("Retry-After")).isEqualTo("60");
        assertThat(request(policy, "bob").getResponse().getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(request(policy, "carol").getResponse().getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        now.addAndGet(60000);
        assertThat(request(policy, "carol").getResponse().getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(request(policy, "alice").getResponse().getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private MockServerWebExchange request(RequestPolicyFilter policy, String subject) {
        var exchange = MockServerWebExchange.from(MockServerHttpRequest.get("/api/v1/me").build());
        var authenticated = exchange.mutate().principal(Mono.just(new TestingAuthenticationToken(subject, null))).build();
        policy.filter(authenticated, next -> {
            next.getResponse().setStatusCode(HttpStatus.OK);
            return next.getResponse().setComplete();
        }).block();
        return exchange;
    }
}
