"use strict";

const BLOCKED_MODEL_IDS = ["faceSwap", "headSwap", "actorSwap", "tryOn"];

/**
 * Source gate for the optional safe build. next.config scopes this loader to
 * src/lib/registry/audio-tools.ts and src/lib/registry/image.ts only.
 * Ordinary builds must remain byte-for-byte unchanged.
 */
module.exports = function safeGateLoader(source) {
  if (process.env.NEXT_PUBLIC_SAFE_GATE !== "1") return source;

  let output = source;

  // Fail closed if a removed likeness model is reintroduced into either scoped registry file.
  // Its definition must be removed from the source rather than left in a gated bundle.
  for (const id of BLOCKED_MODEL_IDS) {
    if (output.includes(`id: "${id}"`) || output.includes(`id: '${id}'`)) {
      throw new Error(`Safe build blocked: remove likeness model ${id} from the registry source.`);
    }
  }

  // Remove the provider-specific force_generate field control and any serialized body property
  // from these scoped files in the safe build. The ordinary build returns above without changes.
  output = output.replace(/^[\t ]*tog\(\s*["']force_generate["'][^\r\n]*\r?\n/gm, "");
  output = output.replace(/,\s*force_generate\s*:\s*[^,\r\n}]+/g, "");
  output = output.replace(/force_generate\s*:\s*[^,\r\n}]+,\s*/g, "");

  return output;
};
