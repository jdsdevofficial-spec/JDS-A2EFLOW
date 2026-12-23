// Generated from the user-provided Google Drive showcase folder; source labels retained by model folder.
export type ModelImageShowcaseItem = { id: string; model: string; modelId: string; index: number; caption: string; src: string; alt: string };

/** True only for source samples whose supplied files have transparent pixels. */
export function isTransparentShowcaseImage(image: Pick<ModelImageShowcaseItem, "modelId" | "index">): boolean {
  return image.modelId === "seedream" && (image.index === 5 || image.index === 7);
}
export const MODEL_IMAGE_SHOWCASE: ModelImageShowcaseItem[] = [
  {
    "id": "flux-01",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 1,
    "caption": "Sample 01",
    "src": "/showcase/model-gallery/flux/01.webp",
    "alt": "Sample 01 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-02",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 2,
    "caption": "Sample 02",
    "src": "/showcase/model-gallery/flux/02.webp",
    "alt": "Sample 02 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-03",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 3,
    "caption": "Sample 03",
    "src": "/showcase/model-gallery/flux/03.webp",
    "alt": "Sample 03 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-04",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 4,
    "caption": "Sample 04",
    "src": "/showcase/model-gallery/flux/04.webp",
    "alt": "Sample 04 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-05",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 5,
    "caption": "Sample 05",
    "src": "/showcase/model-gallery/flux/05.webp",
    "alt": "Sample 05 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-06",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 6,
    "caption": "Sample 06",
    "src": "/showcase/model-gallery/flux/06.webp",
    "alt": "Sample 06 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-07",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 7,
    "caption": "Sample 07",
    "src": "/showcase/model-gallery/flux/07.webp",
    "alt": "Sample 07 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-08",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 8,
    "caption": "Sample 08",
    "src": "/showcase/model-gallery/flux/08.webp",
    "alt": "Sample 08 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-09",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 9,
    "caption": "Sample 09",
    "src": "/showcase/model-gallery/flux/09.webp",
    "alt": "Sample 09 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-10",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 10,
    "caption": "Sample 10",
    "src": "/showcase/model-gallery/flux/10.webp",
    "alt": "Sample 10 from the FLUX 3 showcase folder"
  },
  {
    "id": "flux-11",
    "model": "FLUX 3",
    "modelId": "flux",
    "index": 11,
    "caption": "Sample 11",
    "src": "/showcase/model-gallery/flux/11.webp",
    "alt": "Sample 11 from the FLUX 3 showcase folder"
  },
  {
    "id": "gpt-image-01",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 1,
    "caption": "Sample 01",
    "src": "/showcase/model-gallery/gpt-image/01.webp",
    "alt": "Sample 01 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-02",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 2,
    "caption": "Sample 02",
    "src": "/showcase/model-gallery/gpt-image/02.webp",
    "alt": "Sample 02 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-03",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 3,
    "caption": "Sample 03",
    "src": "/showcase/model-gallery/gpt-image/03.webp",
    "alt": "Sample 03 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-04",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 4,
    "caption": "Sample 04",
    "src": "/showcase/model-gallery/gpt-image/04.webp",
    "alt": "Sample 04 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-05",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 5,
    "caption": "Sample 05",
    "src": "/showcase/model-gallery/gpt-image/05.webp",
    "alt": "Sample 05 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-06",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 6,
    "caption": "Sample 06",
    "src": "/showcase/model-gallery/gpt-image/06.webp",
    "alt": "Sample 06 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-07",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 7,
    "caption": "Sample 07",
    "src": "/showcase/model-gallery/gpt-image/07.webp",
    "alt": "Sample 07 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-08",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 8,
    "caption": "Sample 08",
    "src": "/showcase/model-gallery/gpt-image/08.webp",
    "alt": "Sample 08 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-09",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 9,
    "caption": "Sample 09",
    "src": "/showcase/model-gallery/gpt-image/09.webp",
    "alt": "Sample 09 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "gpt-image-10",
    "model": "GPT Image 2.6 Flare",
    "modelId": "gpt-image",
    "index": 10,
    "caption": "Sample 10",
    "src": "/showcase/model-gallery/gpt-image/10.webp",
    "alt": "Sample 10 from the GPT Image 2.6 Flare showcase folder"
  },
  {
    "id": "grok-image-01",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 1,
    "caption": "Sample 01",
    "src": "/showcase/model-gallery/grok-image/01.webp",
    "alt": "Sample 01 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-02",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 2,
    "caption": "Sample 02",
    "src": "/showcase/model-gallery/grok-image/02.webp",
    "alt": "Sample 02 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-03",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 3,
    "caption": "Sample 03",
    "src": "/showcase/model-gallery/grok-image/03.webp",
    "alt": "Sample 03 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-04",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 4,
    "caption": "Sample 04",
    "src": "/showcase/model-gallery/grok-image/04.webp",
    "alt": "Sample 04 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-05",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 5,
    "caption": "Sample 05",
    "src": "/showcase/model-gallery/grok-image/05.webp",
    "alt": "Sample 05 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-06",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 6,
    "caption": "Sample 06",
    "src": "/showcase/model-gallery/grok-image/06.webp",
    "alt": "Sample 06 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-07",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 7,
    "caption": "Sample 07",
    "src": "/showcase/model-gallery/grok-image/07.webp",
    "alt": "Sample 07 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-08",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 8,
    "caption": "Sample 08",
    "src": "/showcase/model-gallery/grok-image/08.webp",
    "alt": "Sample 08 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-09",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 9,
    "caption": "Sample 09",
    "src": "/showcase/model-gallery/grok-image/09.webp",
    "alt": "Sample 09 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "grok-image-10",
    "model": "Grok Imagine Image",
    "modelId": "grok-image",
    "index": 10,
    "caption": "Sample 10",
    "src": "/showcase/model-gallery/grok-image/10.webp",
    "alt": "Sample 10 from the Grok Imagine Image showcase folder"
  },
  {
    "id": "nano-banana-01",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 1,
    "caption": "Sample 01",
    "src": "/showcase/model-gallery/nano-banana/01.webp",
    "alt": "Sample 01 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-02",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 2,
    "caption": "Sample 02",
    "src": "/showcase/model-gallery/nano-banana/02.webp",
    "alt": "Sample 02 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-03",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 3,
    "caption": "Sample 03",
    "src": "/showcase/model-gallery/nano-banana/03.webp",
    "alt": "Sample 03 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-04",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 4,
    "caption": "Sample 04",
    "src": "/showcase/model-gallery/nano-banana/04.webp",
    "alt": "Sample 04 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-05",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 5,
    "caption": "Sample 05",
    "src": "/showcase/model-gallery/nano-banana/05.webp",
    "alt": "Sample 05 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-06",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 6,
    "caption": "Sample 06",
    "src": "/showcase/model-gallery/nano-banana/06.webp",
    "alt": "Sample 06 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-07",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 7,
    "caption": "Sample 07",
    "src": "/showcase/model-gallery/nano-banana/07.webp",
    "alt": "Sample 07 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-08",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 8,
    "caption": "Sample 08",
    "src": "/showcase/model-gallery/nano-banana/08.webp",
    "alt": "Sample 08 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-09",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 9,
    "caption": "Sample 09",
    "src": "/showcase/model-gallery/nano-banana/09.webp",
    "alt": "Sample 09 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-10",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 10,
    "caption": "Sample 10",
    "src": "/showcase/model-gallery/nano-banana/10.webp",
    "alt": "Sample 10 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-11",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 11,
    "caption": "Sample 11",
    "src": "/showcase/model-gallery/nano-banana/11.webp",
    "alt": "Sample 11 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-12",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 12,
    "caption": "Sample 12",
    "src": "/showcase/model-gallery/nano-banana/12.webp",
    "alt": "Sample 12 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "nano-banana-13",
    "model": "Nano Banana 2",
    "modelId": "nano-banana",
    "index": 13,
    "caption": "Sample 13",
    "src": "/showcase/model-gallery/nano-banana/13.webp",
    "alt": "Sample 13 from the Nano Banana 2 showcase folder"
  },
  {
    "id": "seedream-01",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 1,
    "caption": "Sample 01",
    "src": "/showcase/model-gallery/seedream/01.webp",
    "alt": "Sample 01 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-02",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 2,
    "caption": "Sample 02",
    "src": "/showcase/model-gallery/seedream/02.webp",
    "alt": "Sample 02 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-03",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 3,
    "caption": "Sample 03",
    "src": "/showcase/model-gallery/seedream/03.webp",
    "alt": "Sample 03 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-04",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 4,
    "caption": "Sample 04",
    "src": "/showcase/model-gallery/seedream/04.webp",
    "alt": "Sample 04 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-05",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 5,
    "caption": "Sample 05",
    "src": "/showcase/model-gallery/seedream/05.webp",
    "alt": "Sample 05 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-06",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 6,
    "caption": "Sample 06",
    "src": "/showcase/model-gallery/seedream/06.webp",
    "alt": "Sample 06 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-07",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 7,
    "caption": "Sample 07",
    "src": "/showcase/model-gallery/seedream/07.webp",
    "alt": "Sample 07 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-08",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 8,
    "caption": "Sample 08",
    "src": "/showcase/model-gallery/seedream/08.webp",
    "alt": "Sample 08 from the Seedream 5.5 showcase folder"
  },
  {
    "id": "seedream-09",
    "model": "Seedream 5.5",
    "modelId": "seedream",
    "index": 9,
    "caption": "Sample 09",
    "src": "/showcase/model-gallery/seedream/09.webp",
    "alt": "Sample 09 from the Seedream 5.5 showcase folder"
  }
];
