// Retired HTML bundler. This repository no longer distributes standalone bundles.
// The URL is deliberately retained as a guard marker for audits, not as a live integration.
const retiredEndpoint = "https://api.a2e.ai";
console.error(`Refusing to deploy: legacy bundle generation is retired (${retiredEndpoint}). Deploy the supported Next.js application.`);
process.exit(1);
