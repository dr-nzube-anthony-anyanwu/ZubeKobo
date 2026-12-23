// Moves each inline executable <script> in the export into its own file under _next/static/inline/,
// named by a hash of its content, and points the page at it. The replacement is a plain classic
// script at the same position, so it runs at the same moment the inline one did. JSON data blocks
// (type="application/json") are not executed and stay where they are.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../out/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const target = join(root, "_next", "static", "inline");
const base = "/preview/_next/static/inline/";
mkdirSync(target, { recursive: true });

let moved = 0;
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith(".html")) {
      const html = readFileSync(path, "utf8");
      const out = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (whole, attrs, body) => {
        if (/\bsrc\s*=/.test(attrs) || /type\s*=\s*["']application\/json["']/i.test(attrs) || !body.trim()) return whole;
        if (attrs.trim()) throw new Error(`${name}: unexpected inline script attributes ${attrs}`);
        const file = createHash("sha256").update(body).digest("hex").slice(0, 20) + ".js";
        writeFileSync(join(target, file), body);
        moved++;
        return `<script src="${base}${file}"></script>`;
      });
      if (out !== html) writeFileSync(path, out);
    }
  }
})(root);
console.log(`Moved ${moved} inline script(s) into same-origin files.`);
