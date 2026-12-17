# ZubeKobo | Security and privacy plan

**04 / 12 · Design v1.0 · 17 December 2026 · Simulation only**

## Threat model from the first commit

Protect session boundaries, ledger integrity, build credentials, OpenRouter credits and the reputation of the demo. Treat every browser input, model response and provider message as untrusted. The following controls cover the STRIDE threat categories.

### Threats and controls

- **Spoofing.** Java issues opaque random tokens with at least 256 bits of entropy. Store only token hashes. The web tier sets a Secure, HttpOnly, SameSite=Lax host-only cookie in deployment. Require CSRF tokens and origin checks for writes.
- **Tampering.** Reconstruct amounts and permissions server-side. Validate signed service messages over TLS using a distinct secret per service pair, timestamp, nonce, HTTP method, path and body digest. Reject expired messages and reused nonces. Sign retries afresh with the same business key.
- **Repudiation.** Record actor scope, action, time, result and trace in an append-only audit table. Deny runtime UPDATE and DELETE. Keep the privileged session cleanup role separate.
- **Information disclosure.** Check session and resource ownership on every lookup, including nested ledger entries and exports. Use generic 404 for foreign objects. Scrub cookies, prompts, credentials and raw identifiers from logs.
- **Denial of service.** Start with 10 session creations per minute per trusted client address, 30 writes per minute per session and five explanations per session. Use shared counters with TTL. Restrict payloads to 16 KiB and cap pagination at 50.
- **Privilege escalation.** A reviewer receives a separate, narrowly scoped sandbox grant for the seeded Lab case only. Derive rights from server state. Ignore client role claims. No public infrastructure or shell controls.

Maintain a separate threat record per feature with asset, entry point, mitigation, test ID and owner. Review it whenever data crosses a new boundary.

## Security gates and incident response

### Data and secrets

Use generated names, references and payment records exclusively. Never ask for BVN, NIN, phone numbers or real bank details. Treat visitor metadata as sensitive. Use short-lived keyed hashes for rate limiting. Disclose that minimized synthetic evidence may reach an AI provider.

Keep placeholder names in .env.example. Ignore actual env files and generated credentials. Inject keys through platform secret settings. Use separate development and demo keys. Keep OpenRouter credentials in Python only. Rotate on suspected exposure. Do not transmit secrets to a coding assistant.

### Automated checks

1. Before the first commit add ignore rules, secret scanning and fixture validation. Check the staged diff for sensitive values.
2. On pull requests run Gitleaks, applicable language tests, Semgrep, govulncheck and Bandit. Scan dependencies, images and infrastructure with Trivy as they appear. Use read-only CI permissions by default. Never share deployment secrets with untrusted builds.
3. Block a release for any exposed credential, failing isolation or ledger test, or unresolved exploitable high or critical defect. Record false-positive rationale and review date. Test authorization after fixing findings.
4. Run controlled ZAP baseline checks only against the local disposable app. Validate redaction using synthetic canary values. Archive sanitized reports and an image inventory.

### Incident drill

If a visitor sees a foreign receipt, disable demo writes and session issuance, revoke sessions, preserve sanitized trace evidence and isolate the affected build. Reproduce locally with two sessions. Patch the ownership check and add the failing test to CI. Reopen only after a clean reconciliation and repeat test. For unexpected AI spend, disable the feature and revoke its key independently.

Reference controls against [OWASP ASVS](https://asvs.owasp.org/) and [OWASP API object authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/). This plan does not certify compliance.

[Project index and coding instructions](../AGENTS.md)
