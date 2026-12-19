import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Live Cheap.dev API Pricing — A2E Flow",
  description: "Current USD model rates and billing units from Cheap.dev's public catalog, refreshed automatically.",
};

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
