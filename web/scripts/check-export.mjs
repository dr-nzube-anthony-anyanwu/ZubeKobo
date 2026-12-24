// Checks the static export against the rules Java enforces when it serves these files:
// Content-Security-Policy "default-src 'none'; script-src 'self'; style-src 'self'; ..." and
// "no third-party scripts, fonts or trackers". Run after `next build`. Exits non-zero on a finding.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("../out/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else files.push(path);
  }
})(root);

const problems = [];
const remote = /(?:src|href)\s*=\s*["']\s*(?:https?:)?\/\//i;
const cssRemote = /url\(\s*["']?\s*(?:https?:)?\/\//i;

for (const file of files) {
  const name = relative(root, file).replaceAll("\\", "/");
  if (name.endsWith(".map")) problems.push(`${name}: source maps must not ship`);
  if (name.endsWith(".html")) {
    const html = readFileSync(file, "utf8");
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      const attrs = match[1] ?? "";
      const body = (match[2] ?? "").trim();
      const data = /type\s*=\s*["']application\/json["']/i.test(attrs);
      if (!/\bsrc\s*=/.test(attrs) && !data && body) problems.push(`${name}: inline script would be blocked by script-src 'self'`);
    }
    if (/<style\b/i.test(html)) problems.push(`${name}: inline <style> would be blocked by style-src 'self'`);
    if (/\sstyle\s*=\s*["']/i.test(html)) problems.push(`${name}: style attribute would be blocked by style-src 'self'`);
    if (remote.test(html)) problems.push(`${name}: loads something from another origin`);
    if (!html.includes('href="/_next/') && !name.startsWith("404")) problems.push(`${name}: expected assets under /_next/`);
    if (html.includes('/preview/')) problems.push(`${name}: still refers to the old /preview address`);
  }
  if (name.endsWith(".css") && cssRemote.test(readFileSync(file, "utf8"))) problems.push(`${name}: CSS loads from another origin`);
}

const pages = files.filter((f) => f.endsWith(".html")).map((f) => relative(root, f).replaceAll("\\", "/"));
for (const expected of ["index.html", "login.html", "signup.html", "dashboard.html", "send.html", "receipt.html", "verify.html", "bills.html", "savings.html", "loans.html", "statement.html", "inbox.html", "security.html", "insights.html", "404.html"]) {
  if (!pages.includes(expected)) problems.push(`missing page ${expected}`);
}

if (problems.length) {
  console.error("Export check failed:\n - " + problems.join("\n - "));
  process.exit(1);
}
console.log(`Export check passed: ${pages.length} pages, ${files.length} files, no inline scripts or styles, nothing from other origins.`);
