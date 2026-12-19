/** Model families with a bundled showcase clip and a matching registry model. */
export const MODEL_SHOWCASES = [
  { title: "PixVerse V7", modelId: "pixverse-v7", family: "PixVerse", file: "/showcase/pixverse-v7-showcase.mp4", tag: "VIDEO GENERATION", glow: "from-violet-500/25 via-fuchsia-500/10" },
  { title: "Kling 4.5 Preview", modelId: "kling-4.5", family: "Kling", file: "/showcase/kling-4-5-showcase.mp4", tag: "CINEMATIC VIDEO", glow: "from-sky-500/25 via-indigo-500/10" },
  { title: "Seedance 2.6", modelId: null, family: "Seedance", file: "/showcase/seedance-2-6-showcase.mp4", tag: "AI VIDEO", glow: "from-amber-500/25 via-orange-500/10" },
] as const;

export function showcaseForFamily(family: string) {
  return MODEL_SHOWCASES.find((item) => item.family === family) ?? null;
}

