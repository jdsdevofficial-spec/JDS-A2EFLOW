import type { Metadata } from "next";
import { LivePricingPage } from "@/components/LivePricingPage";

export const metadata: Metadata = {
  title: "Live Cheap.dev API Pricing — A2E Flow",
  description: "Browse current Cheap.dev USD model rates and billing units. The public catalog refreshes automatically every five minutes.",
};

export default function PricingPage() {
  return <LivePricingPage />;
}
