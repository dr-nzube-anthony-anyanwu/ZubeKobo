package ng.zubekobo.lab;
import java.util.*;
import java.util.concurrent.*;

public class LedgerTest {
    static void check(boolean ok) { if (!ok) throw new AssertionError(); }
    static void reject(Runnable f) {
        try { f.run(); throw new AssertionError("Unexpected acceptance"); }
        catch (IllegalArgumentException expected) { /* correct */ }
    }
    public static void main(String[] args) throws Exception {
        check(Money.fromNaira("19.05").kobo()==1905);
        check(Money.fromNaira("0.01").kobo()==1);
        check(Money.fromNaira("1000000").kobo()==100000000);
        for (String bad : List.of("0","-1","0.001","1e3","1000000.01","NaN","", "999999999999999999"))
            reject(()->Money.fromNaira(bad));
        Ledger ledger = new Ledger();
        UUID key = UUID.randomUUID();
        var first = ledger.transfer(key, Money.fromNaira("20000"));
        var retry = ledger.transfer(key, Money.fromNaira("20000.00"));
        check(first.receipt().posted() && retry.replay() && first.receipt().equals(retry.receipt()));
        reject(()->ledger.transfer(key,new Money(1)));
        check(!ledger.transfer(UUID.randomUUID(), Money.fromNaira("80000.01")).receipt().posted());
        var s=ledger.snapshot();
        check(s.ada()==8000000 && s.emeka()==5000000 && s.entries().size()==1);
        check(new Ledger().snapshot().ada()==10000000);
        var exact = new Ledger();
        check(exact.transfer(UUID.randomUUID(), Money.fromNaira("100000")).receipt().posted());
        var empty = exact.snapshot();
        check(empty.ada()==0 && empty.emeka()==13_000_000 && empty.entries().size()==1);
        check(!exact.transfer(UUID.randomUUID(), Money.fromNaira("0.01")).receipt().posted());
        check(exact.snapshot().equals(empty));
        try (var pool=Executors.newFixedThreadPool(10)) {
            for(int i=0;i<100;i++){
                var fresh=new Ledger();
                var barrier=new CyclicBarrier(2);
                Callable<Boolean> job=()->{
                    barrier.await(3,TimeUnit.SECONDS);
                    return fresh.transfer(UUID.randomUUID(),Money.fromNaira("70000")).receipt().posted();
                };
                var a=pool.submit(job);
                var b=pool.submit(job);
                check(a.get(5,TimeUnit.SECONDS) ^ b.get(5,TimeUnit.SECONDS));
                check(fresh.snapshot().ada()==3000000 && fresh.snapshot().entries().size()==1);
            }
            var same = new Ledger();
            var gate = new CyclicBarrier(10);
            Callable<UUID> call=()->{
                gate.await(5,TimeUnit.SECONDS);
                return same.transfer(key,new Money(500)).receipt().id();
            };
            var ids = new HashSet<UUID>();
            for(var f:pool.invokeAll(Collections.nCopies(10,call))) ids.add(f.get());
            check(ids.size()==1 && same.snapshot().entries().size()==1);
        }
        System.out.println("PASS | exact amounts, replay, conflict, decline, isolation, 100 races, 10 simultaneous retries");
    }
}
