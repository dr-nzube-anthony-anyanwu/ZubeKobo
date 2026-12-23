package ng.zubekobo.core;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;

// Only the Go interop test supplies the transient key and reads the private pipe.
final class ProviderWireFixture {
    public static void main(String[] args) throws IOException {
        byte[] key = System.in.readNBytes(32);
        Clock clock = Clock.fixed(Instant.ofEpochMilli(1800000000000L), ZoneOffset.UTC);
        var signer = new ProviderSigner(key, clock);
        UUID payment = UUID.randomUUID();
        for (long amount : new long[]{100, 100, 101}) {
            emit(signer.submit("ref-1", payment, amount, ProviderSigner.Scenario.DELAYED_SUCCESS, "trace-1"));
        }
        var later = new ProviderSigner(key, Clock.offset(clock, Duration.ofSeconds(5)));
        emit(later.lookup("ref-1", "trace-2"));
    }

    private static void emit(ProviderSigner.Request request) throws IOException {
        byte[] body = request.body().getBytes(StandardCharsets.UTF_8);
        var wire = new StringBuilder(request.method()).append(' ').append(request.path())
                .append(" HTTP/1.1\r\nHost: simulator.invalid\r\n");
        request.headers().forEach((name, value) -> wire.append(name).append(": ").append(value).append("\r\n"));
        wire.append("Content-Length: ").append(body.length).append("\r\n\r\n");
        System.out.write(wire.toString().getBytes(StandardCharsets.US_ASCII));
        System.out.write(body);
        System.out.flush();
    }
}
