// Retired standalone HTML demo packager. The current product ships through Next.js.
// Keep a hard guard here so stale artifacts targeting the removed API can never be distributed.
const retiredEndpoint = "https://api.a2e.ai";
console.error(`Refusing to publish: standalone demo generation is retired (${retiredEndpoint}). Use the supported Next.js deployment.`);
process.exit(1);
