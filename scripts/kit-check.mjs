// scripts/kit-check.mjs — dashboard kit gate: layout, fidelity, safety rules and fonts.
//
// Checks one packed dashboard kit (a .zip, or the unpacked folder) against what the
// consuming dashboard accepts. Every check prints PASS or FAIL; any FAIL (or a missing
// input) exits 1.
//
//   Layout    exactly the agreed files; SHA256SUMS lists every other file and verifies;
//             VERSION is `kit <semver>` and `artifact <version id>` and matches kits/dashboard/kit.json.
//   Fidelity  the verbatim files match the sha256 recorded in kit.json ("copy, do not edit");
//             tokens.css + fonts-berkeley.css equal kit-split-berkeley run on the pinned original.
//   Safety    the consumer's content-safety rules 1, 3, 4 and 5 (see SAFETY below), on the kit;
//             rules 1 to 4 on the smoke page in kits/dashboard/smoke/.
//   Fonts     no Berkeley Mono file or face outside fonts-berkeley.css; every free family in
//             fonts/ ships its OFL licence and nothing else does.
//   Neutral   the kit scripts carry no fixed IANA time zone outside comments.
//
// Usage: node scripts/kit-check.mjs <kit.zip | kit folder> [--manifest kits/dashboard/kit.json]

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { splitBerkeley } from "./kit-split-berkeley.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const KIT_SRC = join(ROOT, "kits", "dashboard");
const SMOKE_DIR = join(KIT_SRC, "smoke");

/** Files every kit release carries, besides fonts/ and licences/. */
const FIXED = [
  "VERSION",
  "SHA256SUMS",
  "README.md",
  "tokens.css",
  "fonts-berkeley.css",
  "components/bundle.css",
  "components/lib/mc-charts.js",
  "components/lib/mc-ui.js",
];
const SCRIPTS = ["components/lib/mc-charts.js", "components/lib/mc-ui.js"];
const BERKELEY_CSS = "fonts-berkeley.css";

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `\n      ${detail}` : ""}`);
};
const die = (msg) => {
  console.error(`kit-check: ${msg}`);
  process.exit(1);
};
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const show = (v) => JSON.stringify(v).slice(0, 600);

// ---------------------------------------------------------------- input

const args = process.argv.slice(2);
const mIdx = args.indexOf("--manifest");
const manifestPath = mIdx >= 0 ? args[mIdx + 1] : join(KIT_SRC, "kit.json");
const target = args.find((a, i) => !a.startsWith("--") && (mIdx < 0 || i !== mIdx + 1));
if (!target)
  die("usage: node scripts/kit-check.mjs <kit.zip | kit folder> [--manifest <kit.json>]");
if (!existsSync(target)) die(`no kit at ${target}`);
if (!manifestPath || !existsSync(manifestPath))
  die(`no kit manifest at ${manifestPath} (written by the import step)`);

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
for (const key of ["kit", "artifact", "scripts", "verbatim", "upstreamTokens"]) {
  if (manifest[key] == null) die(`kit manifest ${manifestPath} has no "${key}"`);
}

let kitDir = target;
let entries;
let scratch = null;
if (statSync(target).isFile()) {
  if (!target.endsWith(".zip")) die(`${target} is neither a .zip nor a folder`);
  let listing;
  try {
    listing = execFileSync("unzip", ["-Z1", target], { encoding: "utf8" });
  } catch (e) {
    die(`cannot list ${target} with unzip: ${e.message}`);
  }
  const all = listing.split("\n").filter(Boolean);
  const dirs = all.filter((e) => e.endsWith("/"));
  check("zip holds no directory entries (files only)", dirs.length === 0, show(dirs));
  entries = all.filter((e) => !e.endsWith("/")).sort();
  scratch = mkdtempSync(join(tmpdir(), "kit-check-"));
  execFileSync("unzip", ["-q", target, "-d", scratch]);
  kitDir = scratch;
} else {
  const walk = (d) =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? walk(join(d, e.name))
        : [relative(target, join(d, e.name)).split(sep).join("/")],
    );
  entries = walk(target).sort();
}
const has = new Set(entries);
const read = (name) => readFileSync(join(kitDir, name));
const text = (name) => (has.has(name) ? read(name).toString("utf8") : "");

// ---------------------------------------------------------------- layout (M1)

const tokensCss = text("tokens.css");
const faceUrls = [...tokensCss.matchAll(/url\(\s*["']?([^"')]+)/g)].map((m) => m[1]);
const fonts = faceUrls.filter((u) => u.startsWith("fonts/")).sort();
const family = (file) =>
  file
    .split("/")
    .pop()
    .replace(/-\d.*|\.woff2$/, "");
const families = [...new Set(fonts.map(family))].sort();
const licences = families.map((f) => `licences/OFL-${f}.txt`);
const expected = [...new Set([...FIXED, ...fonts, ...licences])].sort();

check(
  "tokens.css names at least one font file",
  fonts.length > 0,
  "no url(fonts/...) in tokens.css",
);
check(
  "the kit holds exactly the agreed files",
  JSON.stringify(entries) === JSON.stringify(expected),
  show({
    missing: expected.filter((e) => !has.has(e)),
    extra: entries.filter((e) => !expected.includes(e)),
  }),
);

const sums = new Map();
const badLines = [];
for (const line of text("SHA256SUMS").split("\n").filter(Boolean)) {
  const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
  if (m) sums.set(m[2].replace(/^\.\//, ""), m[1]);
  else badLines.push(line);
}
const toSum = entries.filter((e) => e !== "SHA256SUMS");
check("SHA256SUMS is well formed", has.has("SHA256SUMS") && badLines.length === 0, show(badLines));
check(
  "SHA256SUMS lists every other file, once",
  JSON.stringify([...sums.keys()].sort()) === JSON.stringify(toSum) && sums.size === toSum.length,
  show({
    unlisted: toSum.filter((e) => !sums.has(e)),
    extra: [...sums.keys()].filter((k) => !has.has(k)),
  }),
);
const wrongSum = [...sums].filter(([f, h]) => has.has(f) && sha256(read(f)) !== h).map(([f]) => f);
check("SHA256SUMS verifies", sums.size > 0 && wrongSum.length === 0, show(wrongSum));

const version = text("VERSION");
const vm = /^kit (\d+\.\d+\.\d+)\nartifact (\S+)\n?$/.exec(version);
check("VERSION is `kit <semver>` and `artifact <version id>`", vm !== null, show(version));
check(
  "VERSION matches kits/dashboard/kit.json",
  vm !== null && vm[1] === manifest.kit && vm[2] === manifest.artifact,
  show({ zip: vm?.slice(1), manifest: [manifest.kit, manifest.artifact] }),
);

// ---------------------------------------------------------------- fidelity (M1)

const notVerbatim = Object.entries(manifest.verbatim)
  .filter(([f, h]) => !has.has(f) || sha256(read(f)) !== h)
  .map(([f]) => f);
check(
  "verbatim files match the pinned originals byte for byte",
  Object.keys(manifest.verbatim).length > 0 && notVerbatim.length === 0,
  show(notVerbatim),
);
const upstreamTokensPath = join(KIT_SRC, "upstream-tokens.css");
const upstreamTokens = existsSync(upstreamTokensPath) ? readFileSync(upstreamTokensPath) : null;
check(
  "kits/dashboard/upstream-tokens.css is the pinned original",
  upstreamTokens !== null && sha256(upstreamTokens) === manifest.upstreamTokens,
  upstreamTokens === null
    ? "missing"
    : `sha256 ${sha256(upstreamTokens)} != ${manifest.upstreamTokens}`,
);
let split = null;
try {
  split = upstreamTokens ? splitBerkeley(upstreamTokens.toString("utf8")) : null;
} catch (e) {
  check("the Berkeley split runs on the pinned original", false, e.message);
}
check(
  "tokens.css and fonts-berkeley.css are the split of the pinned original",
  split !== null && tokensCss === split.tokens && text(BERKELEY_CSS) === split.berkeley,
);
// kit.json "scripts" names each script's own version: the two scripts are versioned apart upstream.
const scriptVersions = SCRIPTS.map((f) => /\bversion:\s*'([^']+)'/.exec(text(f))?.[1] ?? null);
check(
  `each script is the version kit.json names (${show(manifest.scripts)})`,
  SCRIPTS.every(
    (f, i) => typeof manifest.scripts[f] === "string" && scriptVersions[i] === manifest.scripts[f],
  ),
  show(scriptVersions),
);

// ---------------------------------------------------------------- safety rules (M3)
// The consuming dashboard's content-safety rules, reproduced from its source. Its checker is
// Python: files are read in text mode (CRLF and CR become LF), lines are split as Python's
// str.splitlines() splits them, and the patterns below are the same expressions.

// Python's str.splitlines() also breaks on these control characters, on purpose.
// eslint-disable-next-line no-control-regex
const SPLITLINES = /\n|[\v\f\x1c\x1d\x1e\x85\u2028\u2029]/;
const pyText = (buf) => buf.toString("utf8").replace(/\r\n?/g, "\n");
const lines = (t) => {
  const out = t.split(SPLITLINES);
  if (out.length && out[out.length - 1] === "") out.pop();
  return out;
};
const blank = (m) => m.replace(/[^\n]/g, " ");
function codeOnly(name, t) {
  if (name.endsWith(".js") || name.endsWith(".css")) t = t.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (name.endsWith(".js")) t = t.replace(/(?<![^\n])\s*\/\/[^\n]*/g, blank);
  if (name.endsWith(".html")) t = t.replace(/<!--[\s\S]*?-->/g, blank);
  return t;
}
const SAFETY = {
  banned:
    /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new\s+Function|setTimeout\s*\(\s*['"]|setInterval\s*\(\s*['"]/,
  inlineHandler: /<[^>]+\son[a-z]+\s*=/i,
  styleAttr: /<[^>]+\sstyle\s*=/i,
  inlineScript: /<script(?![^>]*\bsrc=)[^>]*>/i,
  scriptAttr: /setAttribute\(\s*['"](?:style|on[a-z]+)['"]|\.on[a-z]+\s*=\s*['"]/,
  absolute:
    /(?:src|href|action)\s*=\s*["']\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\/|@import|fetch\(\s*["']\s*(?:https?:)?\/\/|\bimportScripts\b/i,
};
/** Python os.path.normpath for a relative POSIX path. */
function normpath(p) {
  const out = [];
  for (const part of p.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else out.push("..");
    } else out.push(part);
  }
  return out.join("/") || ".";
}

function safety(
  label,
  files,
  readFile,
  { pages = false, urlTargets = false, on_disk = new Set() },
) {
  const code = files.filter((n) => /\.(js|html|css)$/.test(n));
  const texts = new Map(code.map((n) => [n, pyText(readFile(n))]));
  const perLine = (filter, rx, pre = (n, t) => t, skip = () => false) =>
    [...texts]
      .filter(([n]) => filter(n))
      .flatMap(([n, t]) =>
        lines(pre(n, t))
          .map((ln, i) => (rx.test(ln) && !skip(ln) ? `${n}:${i + 1}` : null))
          .filter(Boolean),
      );
  check(`${label}: code files found`, code.length > 0, "none");
  const r1 = perLine(() => true, SAFETY.banned, codeOnly);
  check(
    `${label}: rule 1, no banned calls (innerHTML, eval, string timers, ...)`,
    r1.length === 0,
    show(r1),
  );
  if (pages) {
    const r2 = [...texts]
      .filter(([n]) => n.endsWith(".html"))
      .flatMap(([n, t]) =>
        [
          ["inline handler", SAFETY.inlineHandler],
          ["style attribute", SAFETY.styleAttr],
          ["inline script", SAFETY.inlineScript],
        ]
          .filter(([, rx]) => rx.test(t))
          .map(([k]) => `${n}: ${k}`),
      );
    const nPages = [...texts.keys()].filter((n) => n.endsWith(".html")).length;
    check(
      `${label}: rule 2, pages have no inline handler, style attribute or inline script`,
      nPages > 0 && r2.length === 0,
      nPages ? show(r2) : "no .html page",
    );
  }
  const r3 = perLine((n) => n.endsWith(".js"), SAFETY.scriptAttr);
  check(
    `${label}: rule 3, no script writes a style attribute or a string handler`,
    r3.length === 0,
    show(r3),
  );
  const r4 = perLine(
    () => true,
    SAFETY.absolute,
    undefined,
    (ln) => ln.includes("www.w3.org/2000/svg"),
  );
  check(
    `${label}: rule 4, nothing loads from an absolute URL, no @import`,
    r4.length === 0,
    show(r4),
  );
  if (urlTargets) {
    const missing = [];
    for (const [n, t] of texts) {
      if (!n.endsWith(".css") || n === BERKELEY_CSS) continue;
      const base = n.includes("/") ? n.slice(0, n.lastIndexOf("/") + 1) : "";
      for (const m of t.matchAll(/url\(\s*["']?([^"')]+)/g)) {
        if (m[1].startsWith("data:")) continue;
        if (!on_disk.has(normpath(base + m[1]))) missing.push(`${n}: ${m[1]}`);
      }
    }
    check(
      `${label}: rule 5, every url() is a file in the kit or a data: URL`,
      missing.length === 0,
      show(missing),
    );
  }
}

safety("kit", entries, read, { urlTargets: true, on_disk: has });
if (existsSync(SMOKE_DIR)) {
  const smokeFiles = readdirSync(SMOKE_DIR).filter((n) => statSync(join(SMOKE_DIR, n)).isFile());
  safety("smoke page", smokeFiles, (n) => readFileSync(join(SMOKE_DIR, n)), { pages: true });
} else {
  check("smoke page: kits/dashboard/smoke/ exists", false, "missing");
}

// ---------------------------------------------------------------- fonts (M4)

const berkeleyFiles = entries.filter((e) => /berkeley/i.test(e) && e !== BERKELEY_CSS);
check("no Berkeley Mono file in the kit", berkeleyFiles.length === 0, show(berkeleyFiles));
const berkeleyFaces = entries
  .filter((e) => e.endsWith(".css") && e !== BERKELEY_CSS)
  .filter((e) =>
    [...text(e).matchAll(/@font-face\s*\{[^}]*\}/g)].some((m) => /berkeley/i.test(m[0])),
  );
check(
  "no Berkeley Mono @font-face outside fonts-berkeley.css",
  berkeleyFaces.length === 0,
  show(berkeleyFaces),
);
const shippedFamilies = [
  ...new Set(entries.filter((e) => e.endsWith(".woff2")).map(family)),
].sort();
const shippedLicences = entries.filter((e) => e.startsWith("licences/")).sort();
check(
  "every font family in fonts/ ships its OFL licence, and no other licence ships",
  shippedFamilies.length > 0 &&
    JSON.stringify(shippedLicences) ===
      JSON.stringify(shippedFamilies.map((f) => `licences/OFL-${f}.txt`)),
  show({ families: shippedFamilies, licences: shippedLicences }),
);
const notOfl = shippedLicences.filter(
  (l) => !text(l).includes("SIL OPEN FONT LICENSE Version 1.1"),
);
check("every licence file is the SIL Open Font License 1.1", notOfl.length === 0, show(notOfl));

// ---------------------------------------------------------------- neutral (DS-21)

const zones = SCRIPTS.flatMap((f) =>
  lines(codeOnly(f, pyText(Buffer.from(text(f)))))
    .map((ln, i) =>
      /['"](?:Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)\/[A-Za-z_]+['"]/.test(
        ln,
      )
        ? `${f}:${i + 1}`
        : null,
    )
    .filter(Boolean),
);
check("the kit scripts fix no IANA time zone outside comments", zones.length === 0, show(zones));

// ---------------------------------------------------------------- result

if (scratch) rmSync(scratch, { recursive: true, force: true });
const failed = results.filter((r) => !r.ok);
console.log(`\nkit-check: ${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
