# First session with Codex or Claude Code

Use this historical M0/M1 checklist for a first installation or standalone lab verification. For ongoing work, read [the latest handoff](../docs/implementation.md) and follow [the active phase](NEXT.md). Update README.md and docs/implementation.md when completing work.

---

Act as my senior Java mentor and security-minded engineering partner for ZubeKobo. I am Dr. Tony, an AI engineer learning Java and Go. I work in VS Code on Windows with 16 GB RAM and a Transcend external SSD. Discover the actual root instead of assuming a drive letter. Explain each new idea in everyday English, then show the exact file and the small piece of code that implements it.

Read AGENTS.md, its eleven linked design files, README.md, docs/implementation.md, PHASES.md, guides/THREATS.md and guides/CHECKS.md. Inspect the existing lab before proposing changes. Treat the original documents as the target architecture and PHASES.md as current implementation status. Respect existing work and inspect Git status if a repository exists. Do not read or print hidden secrets, actual environment files, tokens or unrelated external-drive contents.

For this session complete the M0/M1 verification and one learning exercise only.

1. State the absolute project root and verify the expected scripts and Java sources. Check java -version, javac -version and git --version. Explain any missing tools and give the Windows correction. Do not install global packages or change system policy.
2. Read the scripts first. Run java scripts/Guard.java and java scripts/Build.java test from the root. Keep a record of the actual exit codes. If an issue occurs, reproduce it and make only a minimal safe fix inside the project. Retest. Distinguish a missing tool from an application bug.
3. Explain Money, Ledger, Lab, the two test classes and the browser code with a ₦20,000 example. Ask me to predict the outcome of a repeat click with the same key versus a separate transfer with a new key.
4. Add one regression test in LedgerTest.java for Ada sending exactly ₦100,000 and then attempting one more kobo. Assert zero remaining for Ada, ₦130,000 for Emeka, one posted record and a decline on the second request. Reuse existing code if already covered. Run all the checks again. Do not weaken tests.
5. Show me how to start and stop the server, the exact local URL, and what to look for in guides/CHECKS.md. If browser tools are available, run the checks with simulated money, then stop only processes you started. Mark any unperformed check pending.
6. Report changed files, tests actually run, remaining risks and one question for me. Map each change to FR02, FR03 or N01 where applicable. Identify the first small M2 change without implementing it in this session.

Do not generate a full application in one pass, deploy, push, create accounts, make real transfers, buy services or invoke OpenRouter. No Supabase, Contabo or Ollama. Do not replace the lab, rewrite the original 12 documents or mark an untested milestone complete.
