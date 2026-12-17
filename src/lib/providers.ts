export type ProviderId = "cheapdev" | "fal" | "wavespeed" | "openai-compatible";

export interface ProviderAdapter {
  id: ProviderId;
  label: string;
  defaultBaseUrl: string;
  description: string;
  liveCatalog: boolean;
  keyHint: string;
}

export const PROVIDERS: ProviderAdapter[] = [
  {
    id: "cheapdev",
    label: "Cheap.dev (Default)",
    defaultBaseUrl: "https://cheap.dev",
    description: "Native A2E Flow backend with verified live USD catalog pricing across video, image, and audio models.",
    liveCatalog: true,
    keyHint: "Configured in API Key settings",
  },
  {
    id: "fal",
    label: "Fal.ai (BYOK)",
    defaultBaseUrl: "https://queue.fal.run",
    description: "Optional BYOK fallback endpoint for multi-provider redundancy.",
    liveCatalog: false,
    keyHint: "Bring your own Fal API key (stored locally in browser only)",
  },
  {
    id: "wavespeed",
    label: "WaveSpeed (BYOK)",
    defaultBaseUrl: "https://api.wavespeed.ai",
    description: "Optional BYOK fallback endpoint for Wan/Seedance/Kling failover.",
    liveCatalog: false,
    keyHint: "Bring your own WaveSpeed API key (stored locally in browser only)",
  },
  {
    id: "openai-compatible",
    label: "OpenAI-Compatible (BYOK)",
    defaultBaseUrl: "https://api.openai.com/v1",
    description: "Custom OpenAI-compatible gateway for text enhancement, scripts, or self-hosted routers.",
    liveCatalog: false,
    keyHint: "Bring your own bearer key + custom base URL",
  },
];

export function getProvider(id?: ProviderId): ProviderAdapter {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];
}

export function resolveProviderChain(primary?: ProviderId): ProviderAdapter[] {
  const first = getProvider(primary);
  return [first, ...PROVIDERS.filter((p) => p.id !== first.id)];
}
