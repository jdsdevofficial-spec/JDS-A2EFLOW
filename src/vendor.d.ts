declare module "*?raw" {
  const content: string;
  export default content;
}

/**
 * Vite exposes build-time env on `import.meta.env`. Only the flags this project reads are declared;
 * adding one here keeps the type honest instead of casting at the use site.
 */
interface ImportMetaEnv {
  /** "1" when building the gated (safe) variant — see src/lib/safety.ts. */
  readonly VITE_SAFE_GATE?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
