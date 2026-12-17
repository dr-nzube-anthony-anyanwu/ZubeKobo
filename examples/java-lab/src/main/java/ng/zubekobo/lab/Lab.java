package ng.zubekobo.lab;

import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Loopback-only teaching adapter. No external accounts, infrastructure or API keys. */
public final class Lab {
    static final Map<String,Session> sessions = new ConcurrentHashMap<>();
    static final SecureRandom random = new SecureRandom();
    record Session(Ledger ledger, long expires) {}
    static String origin;
    // The HTTP test runs in its own JVM and advances this clock between requests.
    static volatile Clock clock = Clock.systemUTC();
    static final long SESSION_MILLIS = Duration.ofMinutes(30).toMillis();

    public static void main(String[] args) throws IOException {
        int port = args.length == 0 ? 8068 : Integer.parseInt(args[0]);
        if (port < 1024 || port > 65535) throw new IllegalArgumentException("Use port 1024-65535");
        origin = "http://127.0.0.1:" + port;
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 16);
        server.createContext("/", Lab::handle);
        server.setExecutor(Executors.newFixedThreadPool(6));
        server.start();
        System.out.println("ZubeKobo | Local simulation | " + origin + " | Ctrl+C to stop");
    }

    static void send(HttpExchange x, int code, String type, String body) throws IOException {
        byte[] bytes = body.getBytes(UTF_8);
        var h = x.getResponseHeaders();
        h.set("Content-Type", type+"; charset=utf-8");
        h.set("Cache-Control","no-store");
        h.set("X-Content-Type-Options","nosniff");
        h.set("Content-Security-Policy","default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
        x.sendResponseHeaders(code, bytes.length);
        x.getResponseBody().write(bytes);
    }
    static void json(HttpExchange x,int code,String body) throws IOException {
        send(x,code,"application/json",body);
    }
    static void error(HttpExchange x,int code,String reason) throws IOException {
        json(x,code,"{\"error\":\""+reason+"\"}");
    }
    static String view(Ledger ledger, Ledger.Result result) {
        var s = ledger.snapshot();
        var rows = new StringJoiner(",", "[", "]");
        for (var r : s.entries()) rows.add("""
            {"id":"%s","debit":%d,"credit":%d}""".formatted(r.id(),r.debit(),r.credit()));
        String status = result == null ? "READY" : result.receipt().posted() ? "POSTED" : "DECLINED";
        return """
            {"ada":%d,"emeka":%d,"entries":%s,"status":"%s","replay":%b,"id":"%s"}
            """.formatted(s.ada(),s.emeka(),rows,status,result!=null && result.replay(),
                result==null ? "" : result.receipt().id());
    }
    // Reset and posting share this short critical section. Never wait for a body here.
    static Ledger.Result postIfActive(String token, Session session, UUID key, Money amount) {
        synchronized (sessions) {
            if (sessions.get(token) != session || session.expires() <= clock.millis())
                return null;
            return session.ledger().transfer(key, amount);
        }
    }
    static void handle(HttpExchange x) throws IOException {
        try (x) {
            String path = x.getRequestURI().getPath();
            var h = x.getRequestHeaders();
            if (!origin.equals("http://"+h.getFirst("Host"))) {error(x,403,"HOST");return;}
            if ("GET".equals(x.getRequestMethod()) && Set.of("/","/app.js","/style.css").contains(path)) {
                String file = path.equals("/") ? "index.html" : path.substring(1);
                String type = path.equals("/") ? "text/html" : path.endsWith("js") ? "text/javascript":"text/css";
                send(x,200,type,Files.readString(Path.of("examples/java-lab/src/main/resources/lab",file)));
                return;
            }
            // The tab keeps its random capability in memory. No ambient cookie or CORS.
            if (!"POST".equals(x.getRequestMethod()) || !origin.equals(h.getFirst("Origin"))
                || !"1".equals(h.getFirst("X-Lab"))) {error(x,403,"ORIGIN");return;}
            long now = clock.millis();
            String token = h.getFirst("X-Session");
            if (path.equals("/start")) {
                synchronized(sessions) {
                    sessions.values().removeIf(s -> s.expires() <= now);
                    if (token!=null) sessions.remove(token);
                    if (sessions.size() >= 64) {error(x,429,"LIMIT"); return;}
                    byte[] key = new byte[32];
                    random.nextBytes(key);
                    String id = HexFormat.of().formatHex(key);
                    var session = new Session(new Ledger(),now+SESSION_MILLIS);
                    sessions.put(id,session);
                    x.getResponseHeaders().set("X-Session",id);
                    json(x,200,view(session.ledger(),null));
                }
                return;
            }
            Session session = token == null ? null : sessions.get(token);
            if (session == null || session.expires() <= now) {error(x,401,"EXPIRED"); return;}
            if (!path.equals("/send")) {error(x,404,"UNKNOWN");return;}
            byte[] buf = x.getRequestBody().readNBytes(33);
            if (buf.length > 32) {error(x,413,"TOO_LARGE");return;}
            try {
                String key = h.getFirst("Idempotency-Key");
                if (key==null || !key.matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"))
                    throw new IllegalArgumentException();
                Money amount = Money.fromNaira(new String(buf, UTF_8));
                var result = postIfActive(token, session, UUID.fromString(key), amount);
                if (result == null) {error(x,401,"EXPIRED");return;}
                json(x,200,view(session.ledger(),result));
            } catch (IllegalArgumentException e) {
                if ("KEY_CONFLICT".equals(e.getMessage())) error(x,409,"KEY_CONFLICT");
                else if ("RESET_REQUIRED".equals(e.getMessage())) error(x,429,"RESET_REQUIRED");
                else error(x,422,"INVALID_AMOUNT_OR_KEY");
            }
        }
    }
}
