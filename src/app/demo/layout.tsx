import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Demo canvas — A2E Flow",
  description:
    "Try the A2E Flow node canvas with a ready-made setup — prompts written, sample media on the nodes, cost shown before every run.",
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
