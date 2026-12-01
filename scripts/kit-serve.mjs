// scripts/kit-serve.mjs — serve an unpacked dashboard kit for the smoke test.
//
// Serves the kit folder at / and kits/dashboard/smoke/ at /smoke/, with the consuming dashboard's
// exact Content-Security-Policy, security headers and MIME types, so the smoke test sees what the
// dashboard's browser sees. Anything else is a 404. Read-only; binds to 127.0.0.1.
//
// Usage: node scripts/kit-serve.mjs <unpacked kit folder> [port]

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SMOKE = join(ROOT, "kits", "dashboard", "smoke");

export const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
  "font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const HEADERS = {
  "Content-Security-Policy": CSP,
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

const [kitDir, portArg] = process.argv.slice(2);
if (!kitDir || !existsSync(kitDir) || !statSync(kitDir).isDirectory()) {
  console.error("usage: node scripts/kit-serve.mjs <unpacked kit folder> [port]");
  process.exit(1);
}
const port = Number(portArg || 8125);

/** Resolve a URL path inside a base folder, or null if it escapes it or is not a file. */
function inside(base, rel) {
  const full = normalize(join(base, rel));
  if (full !== base && !full.startsWith(base + sep)) return null;
  return existsSync(full) && statSync(full).isFile() ? full : null;
}

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.startsWith("/smoke/")
    ? inside(SMOKE, path.slice(7))
    : inside(normalize(kitDir), path.slice(1));
  const type = file && TYPES[extname(file)];
  if (!file || !type || req.method !== "GET") {
    res.writeHead(404, { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    res.end("not found");
    return;
  }
  res.writeHead(200, { ...HEADERS, "Content-Type": type });
  res.end(readFileSync(file));
}).listen(port, "127.0.0.1", () =>
  console.log(`kit-serve: http://127.0.0.1:${port}/smoke/index.html`),
);
