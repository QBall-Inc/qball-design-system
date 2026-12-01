// scripts/kit-split-berkeley.mjs — dashboard kit: split Berkeley Mono out of tokens.css.
//
// The design system artifact's tokens.css declares every font face, Berkeley Mono included.
// Berkeley Mono is licensed for serving, not for redistribution, so the public kit must not
// ship it. This script moves every `@font-face { ... }` block whose family is Berkeley Mono,
// unchanged and in order, into fonts-berkeley.css, and leaves every other byte of tokens.css
// as it was. A consumer who holds a Berkeley Mono licence and the font files can load
// fonts-berkeley.css after tokens.css; everyone else gets the next family in --font-display.
//
// Scripted (not hand-edited) because the artifact regenerates tokens.css on every save:
// kit-check re-runs this split on the pinned original to prove the shipped pair matches it.
//
// Usage: node scripts/kit-split-berkeley.mjs <original tokens.css> <out tokens.css> <out fonts-berkeley.css>

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BLOCK = /@font-face \{[^}]*\}\n?/g;
const BERKELEY_FAMILY = /font-family:\s*["']Berkeley Mono["']/;

export const BERKELEY_HEADER =
  "/* Optional: the Berkeley Mono faces split out of tokens.css. Berkeley Mono is a licensed font and its\n" +
  "   files are not in this kit. Load this after tokens.css only if you hold a licence and serve the\n" +
  "   files yourself at fonts/BerkeleyMono-*.woff2; without it, --font-display falls back to Fira Code. */\n";

/**
 * Split the Berkeley Mono @font-face blocks out of a tokens.css text.
 * @param {string} text the original tokens.css
 * @returns {{ tokens: string, berkeley: string, moved: number }}
 */
export function splitBerkeley(text) {
  const moved = [];
  const tokens = text.replace(BLOCK, (block) => {
    if (!BERKELEY_FAMILY.test(block)) return block;
    moved.push(block);
    return "";
  });
  if (moved.length === 0) {
    throw new Error(
      "kit-split-berkeley: no Berkeley Mono @font-face block found; is this the artifact's tokens.css?",
    );
  }
  if (/Berkeley/i.test(tokens.match(BLOCK)?.join("") ?? "")) {
    throw new Error(
      "kit-split-berkeley: a Berkeley Mono @font-face block in an unexpected shape was left behind.",
    );
  }
  return { tokens, berkeley: BERKELEY_HEADER + moved.join(""), moved: moved.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [src, outTokens, outBerkeley] = process.argv.slice(2);
  if (!src || !outTokens || !outBerkeley) {
    console.error(
      "usage: node scripts/kit-split-berkeley.mjs <original tokens.css> <out tokens.css> <out fonts-berkeley.css>",
    );
    process.exit(1);
  }
  const { tokens, berkeley, moved } = splitBerkeley(readFileSync(src, "utf8"));
  writeFileSync(outTokens, tokens);
  writeFileSync(outBerkeley, berkeley);
  console.log(`kit-split-berkeley: moved ${moved} Berkeley Mono @font-face blocks`);
}
