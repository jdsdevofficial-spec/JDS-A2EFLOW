import { redirect } from "next/navigation";

/** Legacy owner billing desk; product access is no longer sold or gated. */
export default function LegacyAdminPage() {
  redirect("/dashboard");
}
