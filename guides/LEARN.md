# Read the code like a story

Begin at services/core/src. The package folders main/java/ng/zubekobo/lab hold Java code. The folders tell the editor where each class belongs. The tutorial below follows one click.

1. **main/resources/lab/index.html** draws the form and two account cards. Its button submits a form. **style.css** controls spacing and the narrow layout.
2. **app.js** sends the typed naira amount and a new random request ID. Think of the ID as a ticket number. Clicking Replay reuses the ticket and amount. A new Send means a new payment even when the amount is identical.
3. **Lab.java** starts a local HTTP server. POST /start issues a temporary session. POST /send checks the session and request ID. These teaching routes are separate from the future /api/v1 JSON contract. No cross-origin requests are accepted.
4. **Money.java** turns 19.05 into 1,905 whole kobo. Reading the original text as BigDecimal avoids rounding through a binary floating-point value. A record is a compact Java type with named values. Try 19.055 and explain why it fails.
5. **Ledger.java** stores each decision once in a map. A UUID is the lookup key. The synchronized method makes a second caller wait while the first checks and records a transfer. It protects one object in this process. It cannot lock a second server.
6. **snapshot()** starts from opening balances and applies paired movements from posted receipts. A decline carries the attempted values but never enters the posted list. Adding a debit and a credit gives zero. The total customer funds stay at 13,000,000 kobo.
7. **test/java/ng/zubekobo/lab/LedgerTest.java** makes two workers attempt ₦70,000 simultaneously. Predict each possible winner. **HttpTest.java** checks the same local server using a temporary port.
8. **scripts/Build.java** invokes the JDK compiler, writes generated classes to build/classes and starts tests or the server. **scripts/Guard.java** is a limited secret-pattern check. **.github/workflows/java.yml** is a proposed CI job, unverified on GitHub.

## First exercise before Spring Boot

Open LedgerTest.java. In main, create a fresh Ledger, send exactly ₦100,000 and assert zero for Ada. Try one additional kobo and assert a decline. Verify there is still one entry. Run `java scripts/Build.java test`. In your own words explain why an exact balance payment is accepted.

## Migration lesson

In M2 preserve these examples as regression fixtures. Replace the map with PostgreSQL constraints, ordered account locks, durable command records and balanced journal entries. Use Spring transactions. Treat the current server as a separate local lesson and move it out of the production build. Never reuse its in-memory session scheme as public authentication.
