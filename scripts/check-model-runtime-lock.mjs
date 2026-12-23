import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const lock = JSON.parse(readFileSync(new URL("../model-runtime-lock.json", import.meta.url), "utf8"));
const failures = [];

if (lock.version !== 2) {
  failures.push(`unsupported lock manifest version: ${lock.version}`);
}

const requiredFiles = [
  "src/components/ModelNode.tsx",
  "src/lib/engine.ts",
  "src/lib/build.ts",
  "src/lib/quote.ts",
  "src/lib/providerPricing.ts",
  "src/lib/registry/index.ts",
  "src/lib/registry/video.ts",
  "src/lib/registry/image.ts",
  "src/lib/registry/audio-tools.ts",
  "src/lib/registry/helpers.ts",
  "src/lib/api.ts",
  "src/lib/providers.ts",
  "src/lib/happyWanStart.ts",
  "src/lib/batch.ts",
  "src/lib/a2eCreditPricing.ts",
  "src/lib/usdPricing.ts",
  "src/lib/keyProfiles.ts",
  "src/lib/media.ts",
  "src/lib/duration.ts",
  "src/lib/videoDurations.ts",
  "src/lib/store.ts",
  "src/lib/types.ts"
];

let trackedRegistryFiles = [];
try {
  trackedRegistryFiles = execFileSync("git", ["ls-files", "-z", "--", "src/lib/registry"], {
    encoding: "utf8"
  }).split("\0").filter((path) => path.endsWith(".ts"));
} catch {
  failures.push("unable to enumerate tracked registry files");
}

const lockedPaths = new Set(Object.keys(lock.files ?? {}));
for (const path of [...requiredFiles, ...trackedRegistryFiles]) {
  if (!lockedPaths.has(path)) failures.push(`${path}: runtime file is not protected by the lock manifest`);
}

for (const [path, expected] of Object.entries(lock.files ?? {})) {
  let actual;
  try {
    actual = execFileSync("git", ["hash-object", "--", path], { encoding: "utf8" }).trim();
  } catch {
    failures.push(`${path}: missing or not readable in the checkout`);
    continue;
  }
  if (actual !== expected) failures.push(`${path}: protected model-runtime file changed`);
}

if (failures.length) {
  console.error("MODEL RUNTIME CORE LOCK FAILED");
  console.error("A protected runtime contract changed or the protection manifest is incomplete.");
  console.error("For an intentional change: add contract tests, obtain owner review, and deliberately refresh the lock.");
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log(`Model runtime core lock passed (${lockedPaths.size} protected files; all tracked registry TypeScript files covered).`);
