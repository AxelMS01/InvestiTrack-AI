package com.example.aiservice.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.client.RestClient;
import java.util.function.Supplier;

/**
 * Provides RestClients that use the authenticated caller's JWT for InvestiTrack
 * requests, including tool calls that run outside the servlet request thread.
 */
@Configuration
public class RestClientConfig {

    /**
     * Prefer the explicit Spring AI tool context; use servlet request context
     * for synchronous controller calls.
     */
    @Bean
    public RestClient.Builder investiTrackRestClientBuilder() {
        return RestClient.builder()
                .requestInterceptor((request, body, execution) -> {
                    String auth = CallerToolContext.currentAuthorization();
                    if (auth == null) {
                        var attrs = RequestContextHolder.getRequestAttributes();
                        if (attrs instanceof ServletRequestAttributes servletAttrs) {
                            auth = servletAttrs.getRequest().getHeader("Authorization");
                        }
                    }
                    if (auth != null && !auth.isBlank()) {
                        request.getHeaders().set("Authorization", auth);
                    }
                    return execution.execute(request, body);
                });
    }

    public RestClient.Builder workloadRestClientBuilder(String bearerToken) {
        if (bearerToken == null || bearerToken.isBlank()) {
            throw new IllegalArgumentException("A workload bearer token is required.");
        }
        return workloadRestClientBuilder(() -> bearerToken);
    }

    public RestClient.Builder workloadRestClientBuilder(Supplier<String> tokenSupplier) {
        return RestClient.builder()
                .requestInterceptor((request, body, execution) -> {
                    String bearerToken = tokenSupplier.get();
                    if (bearerToken == null || bearerToken.isBlank()) {
                        throw new IllegalStateException("A workload bearer token is required.");
                    }
                    request.getHeaders().set(HttpHeaders.AUTHORIZATION, "Bearer " + bearerToken);
                    return execution.execute(request, body);
                });
    }
}
