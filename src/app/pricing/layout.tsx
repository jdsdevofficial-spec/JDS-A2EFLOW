import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Canvas access — A2E Flow",
  description: "A2E Flow has no product purchase or paid access tier. Cheap.dev API usage remains separately billed.",
};

export default function LegacyPricingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
