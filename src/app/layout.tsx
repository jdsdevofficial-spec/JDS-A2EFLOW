import type { Metadata } from "next";
import "@/styles/globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://a2eflow-jdsdev.vercel.app"),
  title: "A2E Flow — Node Workflow Canvas",
  description: "Visual node-based workflow canvas for AI video, image and audio models through Cheap.dev.",
  openGraph: {
    title: "A2E Flow — Build AI video workflows like LEGO",
    description:
      "A free visual node canvas for video, image and audio models through Cheap.dev. Generation usage is billed separately by Cheap.dev.",
    url: "https://a2eflow-jdsdev.vercel.app",
    siteName: "A2E Flow",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "A2E Flow — node workflow canvas for AI models through Cheap.dev",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "A2E Flow — Build AI video workflows like LEGO",
    description: "Free visual canvas; API generation costs are billed separately by Cheap.dev.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
