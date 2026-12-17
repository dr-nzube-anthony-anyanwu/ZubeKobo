package ng.zubekobo.lab;
import java.net.*;
import java.net.http.*;
import java.util.UUID;
import java.time.*;

public class HttpTest {
    static final HttpClient client = HttpClient.newHttpClient();
    static String base;
    static final String key=UUID.randomUUID().toString();
    static HttpResponse<String> post(String path,String token,String value,int expected) throws Exception {
        return post(path,token,value,expected,key);
    }
    static HttpResponse<String> post(String path,String token,String value,int expected,String commandKey) throws Exception {
        var req=HttpRequest.newBuilder(URI.create(base+path))
            .header("Origin",token.equals("bad")?"https://invalid.example":base)
            .header("X-Lab","1").header("Idempotency-Key",commandKey);
        if(!token.isEmpty()) req.header("X-Session",token);
        var response=client.send(req.POST(HttpRequest.BodyPublishers.ofString(value)).build(),HttpResponse.BodyHandlers.ofString());
        if(response.statusCode()!=expected) throw new AssertionError(path+" returned "+response.statusCode());
        return response;
    }
    public static void main(String[] args) throws Exception {
        try {
            int port;
            try(var socket=new ServerSocket(0,1,InetAddress.getByName("127.0.0.1"))){port=socket.getLocalPort();}
            Instant opening = Instant.parse("2026-12-18T00:00:00Z");
            Lab.clock = Clock.fixed(opening, ZoneOffset.UTC);
            Lab.main(new String[]{Integer.toString(port)});
            base=Lab.origin;
            for(String path:new String[]{"/","/app.js","/style.css"}){
                var r=client.send(HttpRequest.newBuilder(URI.create(base+path)).GET().build(),HttpResponse.BodyHandlers.ofString());
                LedgerTest.check(r.statusCode()==200 && !r.body().isBlank());
            }
            post("/start","bad","",403);
            post("/send","","1",401);
            String a=post("/start","","",200).headers().firstValue("X-Session").orElseThrow();
            LedgerTest.check(post("/send",a,"20000",200).body().contains("\"ada\":8000000"));
            LedgerTest.check(post("/send",a,"20000",200).body().contains("\"replay\":true"));
            post("/send",a,"20001",409);
            post("/send",a,"0.001",422);
            post("/send",a,"1".repeat(33),413);
            post("/send",a,"1",422,"000000000-000-0000-0000-000000000000");
            String b=post("/start","","",200).headers().firstValue("X-Session").orElseThrow();
            LedgerTest.check(post("/send",b,"90000",200).body().contains("\"ada\":1000000"));
            // A handler can already hold the session while waiting for the request body.
            var pending = Lab.sessions.get(a);
            var before = pending.ledger().snapshot();
            post("/start",a,"",200);
            LedgerTest.check(Lab.postIfActive(a,pending,UUID.randomUUID(),new Money(1))==null);
            LedgerTest.check(before.equals(pending.ledger().snapshot()));
            post("/send",a,"20000",401);
            // Replaying near expiry must not extend the original 30-minute lifetime.
            Lab.clock = Clock.fixed(opening.plusSeconds(1799), ZoneOffset.UTC);
            post("/send",b,"90000",200);
            String newer=post("/start","","",200).headers().firstValue("X-Session").orElseThrow();
            var prior = Lab.sessions.get(b);
            var balance = prior.ledger().snapshot();
            Lab.clock = Clock.fixed(opening.plusSeconds(1800), ZoneOffset.UTC);
            post("/send",b,"90000",401);
            LedgerTest.check(Lab.postIfActive(b,prior,UUID.randomUUID(),new Money(1))==null);
            LedgerTest.check(balance.equals(prior.ledger().snapshot()));
            post("/start","","",200);
            LedgerTest.check(!Lab.sessions.containsKey(b));
            post("/send",newer,"1",200);
            System.out.println("PASS | browser assets, origin, authorization, replay, validation, session isolation, reset and absolute expiry");
        } catch(Throwable e) {
            e.printStackTrace();
            System.exit(1);
        }
        System.exit(0);
    }
}
