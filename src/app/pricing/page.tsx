import { redirect } from "next/navigation";

/** Legacy product-pricing URL; the canvas no longer has a paid access tier. */
export default function LegacyPricingPage() {
  redirect("/dashboard");
}
