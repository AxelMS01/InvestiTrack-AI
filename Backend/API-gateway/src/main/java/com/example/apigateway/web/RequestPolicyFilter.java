package com.example.apigateway.web;

import com.example.apigateway.config.GatewayProperties;
import org.springframework.core.io.buffer.*;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.http.server.reactive.ServerHttpRequestDecorator;
import org.springframework.security.core.Authentication;
import org.springframework.web.server.*;
import reactor.core.publisher.*;

import java.time.Clock;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.Semaphore;

/** Runs inside the security chain, after authentication and coarse authorization. */
public class RequestPolicyFilter implements WebFilter {
    private final GatewayProperties properties;
    private final Problems problems;
    private final Clock clock;
    private final Map<String, Window> windows = new HashMap<>();
    private final Semaphore uploadSlot = new Semaphore(1);
    private record Window(long start, int used) { }

    public RequestPolicyFilter(GatewayProperties properties, Problems problems, Clock clock) {
        this.properties = properties;
        this.problems = problems;
        this.clock = clock;
    }

    private synchronized long retryAfter(String subject) {
        long now = clock.millis();
        long duration = properties.rateLimit().windowSeconds() * 1000L;
        windows.entrySet().removeIf(entry -> now - entry.getValue().start() >= duration);
        Window window = windows.get(subject);
        if (window == null) {
            // Bound memory even during subject churn. Saturation fails closed.
            if (windows.size() >= properties.rateLimit().maxSubjects()) return properties.rateLimit().windowSeconds();
            windows.put(subject, new Window(now, 1));
            return 0;
        }
        if (window.used() >= properties.rateLimit().requests()) return Math.max(1, (duration - (now - window.start()) + 999) / 1000);
        windows.put(subject, new Window(window.start(), window.used() + 1));
        return 0;
    }

    @Override @NonNull public Mono<Void> filter(@NonNull ServerWebExchange exchange, @NonNull WebFilterChain chain) {
        if (!exchange.getRequest().getPath().value().startsWith("/api/v1/")) return chain.filter(exchange);
        return exchange.<Authentication>getPrincipal().flatMap(principal -> {
            long retry = retryAfter(principal.getName());
            if (retry > 0) {
                exchange.getResponse().getHeaders().set("Retry-After", Long.toString(retry));
                return problems.write(exchange, HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMIT_EXCEEDED", "Request rate limit exceeded.");
            }
            boolean upload = "PUT".equals(exchange.getRequest().getMethod().name()) &&
                    exchange.getRequest().getPath().value().matches("/api/v1/document-uploads/[0-9a-fA-F-]{36}/content");
            int max = upload ? 50_000_000 : properties.maxRequestBytes();
            if (exchange.getRequest().getHeaders().getContentLength() > max) return tooLarge(exchange);
            if (upload && (exchange.getRequest().getHeaders().getContentLength() < 0 || exchange.getRequest().getHeaders().containsKey("Transfer-Encoding")))
                return problems.write(exchange, HttpStatus.LENGTH_REQUIRED, "CONTENT_LENGTH_REQUIRED", "Uploads require a fixed content length.");
            if (upload && !uploadSlot.tryAcquire())
                return problems.write(exchange, HttpStatus.TOO_MANY_REQUESTS, "UPLOAD_BUSY", "Another upload is being processed.");
            if (upload) {
                var request = new ServerHttpRequestDecorator(exchange.getRequest()) {
                    @Override @NonNull public Flux<DataBuffer> getBody() {
                        return Flux.defer(() -> {
                            long[] total = {0};
                            return super.getBody().<DataBuffer>handle((buffer, sink) -> {
                                total[0] += buffer.readableByteCount();
                                if (total[0] > max) {
                                    DataBufferUtils.release(buffer);
                                    sink.error(new DataBufferLimitException("Upload exceeds the permitted size"));
                                } else sink.next(buffer);
                            });
                        });
                    }
                };
                return chain.filter(exchange.mutate().request(request).build())
                        .onErrorResume(DataBufferLimitException.class, error -> tooLarge(exchange))
                        .doFinally(signal -> uploadSlot.release());
            }
            // Check actual bytes too, including bodies using chunked transfer encoding.
            return DataBufferUtils.join(exchange.getRequest().getBody(), max)
                    .map(buffer -> {
                        byte[] bytes = new byte[buffer.readableByteCount()];
                        buffer.read(bytes);
                        DataBufferUtils.release(buffer);
                        return bytes;
                    })
                    .defaultIfEmpty(new byte[0])
                    .flatMap(bytes -> {
                        var request = new ServerHttpRequestDecorator(exchange.getRequest()) {
                            @Override @NonNull public Flux<DataBuffer> getBody() {
                                return bytes.length == 0 ? Flux.empty() : Flux.defer(() ->
                                        Flux.just(exchange.getResponse().bufferFactory().wrap(bytes)));
                            }
                        };
                        return chain.filter(exchange.mutate().request(request).build());
                    })
                    .onErrorResume(DataBufferLimitException.class, error -> tooLarge(exchange))
                    .doFinally(signal -> { if (upload) uploadSlot.release(); });
        });
    }

    private Mono<Void> tooLarge(ServerWebExchange exchange) {
        return problems.write(exchange, HttpStatus.PAYLOAD_TOO_LARGE, "REQUEST_TOO_LARGE", "Request exceeds the configured size limit.");
    }
}
