import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const gated = join(ROOT, "a2e-flow-safe.html");
const OUT = join(ROOT, "sale-package");
const FORBIDDEN = [
  "https://api.a2e.ai",
  "force_generate",
  "virtual-try-on",
  "legacy api.a2e.ai endpoint",
];

// Fail closed: the retired standalone bundle is not produced by this Next.js application.
if (!existsSync(gated)) {
  console.error("Refusing to ship: a2e-flow-safe.html is missing; build and verify the gated artifact first.");
  process.exit(1);
}
const html = readFileSync(gated, "utf8");
const forbiddenMatches = FORBIDDEN.filter((value) => html.includes(value));
if (forbiddenMatches.length) {
  console.error(`Refusing to ship: gated artifact contains forbidden legacy content: ${forbiddenMatches.join(", ")}`);
  process.exit(1);
}

// The output directory is not touched until every preflight check above passes.
mkdirSync(OUT, { recursive: true });
cpSync(gated, join(OUT, "a2e-flow.html"));
for (const obsolete of ["make-demo.mjs", "make-sale-package.mjs", "deploy-config.test.ts", "vercel.json"]) {
  rmSync(join(OUT, obsolete), { force: true });
}
console.log(`Safe package created at ${OUT}`);
