// scripts/kit-pack.mjs — pack the dashboard kit release zip.
//
// Builds dist/dashboard-kit-<kit>/ and dist/dashboard-kit-<kit>.zip from kits/dashboard/:
//   files/**                verbatim copies of the design system artifact's files (kit.json "verbatim")
//   tokens.css              upstream-tokens.css with the Berkeley Mono faces split out (kit-split-berkeley)
//   fonts-berkeley.css      those faces, for consumers who hold a Berkeley Mono licence
//   fonts/*.woff2           the free fonts, copied from the pinned @fontsource devDependencies (kit.json "fonts")
//   README.md               kits/dashboard/README.md
//   VERSION                 `kit <semver>` and `artifact <version id>`, from kit.json
//   SHA256SUMS              the sha256 of every other file
// plus dist/dashboard-kit-<kit>.zip.sha256, the hash of the zip itself. Deterministic: entries are
// sorted and carry a fixed timestamp, so two packs of the same inputs give the same bytes.
//
// Usage: node scripts/kit-pack.mjs

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";
import { splitBerkeley } from "./kit-split-berkeley.mjs";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const KIT = join(ROOT, "kits", "dashboard");
const require = createRequire(join(ROOT, "package.json"));

const manifest = JSON.parse(readFileSync(join(KIT, "kit.json"), "utf8"));
const name = `dashboard-kit-${manifest.kit}`;
const outDir = join(ROOT, "dist", name);
const zipPath = join(ROOT, "dist", `${name}.zip`);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** @type {Map<string, Buffer>} kit path -> bytes */
const files = new Map();
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );
for (const f of walk(join(KIT, "files")))
  files.set(relative(join(KIT, "files"), f).split(sep).join("/"), readFileSync(f));

const { tokens, berkeley } = splitBerkeley(readFileSync(join(KIT, "upstream-tokens.css"), "utf8"));
files.set("tokens.css", Buffer.from(tokens));
files.set("fonts-berkeley.css", Buffer.from(berkeley));
for (const [kitPath, pkgPath] of Object.entries(manifest.fonts)) {
  let src;
  try {
    src = require.resolve(pkgPath);
  } catch {
    throw new Error(
      `kit-pack: cannot find ${pkgPath} (run pnpm install; the font packages are pinned devDependencies)`,
    );
  }
  files.set(kitPath, readFileSync(src));
}
files.set("README.md", readFileSync(join(KIT, "README.md")));
files.set("VERSION", Buffer.from(`kit ${manifest.kit}\nartifact ${manifest.artifact}\n`));
const listed = [...files.keys()].sort();
files.set("SHA256SUMS", Buffer.from(listed.map((p) => `${sha256(files.get(p))}  ${p}\n`).join("")));

// ---- unpacked folder (the smoke test serves it)
rmSync(outDir, { recursive: true, force: true });
for (const [p, buf] of files) {
  mkdirSync(dirname(join(outDir, p)), { recursive: true });
  writeFileSync(join(outDir, p), buf);
}

// ---- zip: files only, sorted, deflated, fixed DOS time 1980-01-01 00:00
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
const locals = [];
const centrals = [];
let offset = 0;
for (const p of [...files.keys()].sort()) {
  const data = files.get(p);
  const body = deflateRawSync(data, { level: 9 });
  const nameBuf = Buffer.from(p, "utf8");
  const crc = crc32(data);
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0);
  head.writeUInt16LE(20, 4);
  head.writeUInt16LE(0x0800, 6); // UTF-8 names
  head.writeUInt16LE(8, 8); // deflate
  head.writeUInt16LE(DOS_TIME, 10);
  head.writeUInt16LE(DOS_DATE, 12);
  head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(body.length, 18);
  head.writeUInt32LE(data.length, 22);
  head.writeUInt16LE(nameBuf.length, 26);
  head.writeUInt16LE(0, 28);
  locals.push(head, nameBuf, body);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0);
  cen.writeUInt16LE(0x031e, 4); // made by: Unix, spec 3.0
  cen.writeUInt16LE(20, 6);
  cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(8, 10);
  cen.writeUInt16LE(DOS_TIME, 12);
  cen.writeUInt16LE(DOS_DATE, 14);
  cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(body.length, 20);
  cen.writeUInt32LE(data.length, 24);
  cen.writeUInt16LE(nameBuf.length, 28);
  cen.writeUInt32LE((0o100644 << 16) >>> 0, 38); // -rw-r--r--
  cen.writeUInt32LE(offset, 42);
  centrals.push(cen, nameBuf);
  offset += head.length + nameBuf.length + body.length;
}
const central = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.size, 8);
end.writeUInt16LE(files.size, 10);
end.writeUInt32LE(central.length, 12);
end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...locals, central, end]);
writeFileSync(zipPath, zip);
writeFileSync(`${zipPath}.sha256`, `${sha256(zip)}  ${name}.zip\n`);
console.log(
  `kit-pack: ${relative(ROOT, zipPath)} (${files.size} files, ${zip.length} bytes, sha256 ${sha256(zip)})`,
);
