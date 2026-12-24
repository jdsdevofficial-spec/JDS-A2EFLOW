import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "@/styles/globals.css";

// DESIGN.md: one family, Archivo, self-hosted with its width and weight axes.
const archivo = localFont({
  src: "./fonts/archivo-var-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-archivo",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://a2eflow.com"),
  title: "A2EFlow — Node Workflow Canvas",
  description: "Visual node-based workflow canvas for AI video, image and audio with Cheap.dev or A2E.ai API access.",
  openGraph: {
    title: "A2EFlow — Build AI video workflows like LEGO",
    description:
      "A free visual node canvas for video, image and audio models. Connect Cheap.dev or compatible A2E.ai API access; generation usage is billed by the selected provider.",
    url: "https://a2eflow.com",
    siteName: "A2EFlow",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "A2EFlow — visual workflow canvas for AI media models",
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "A2EFlow — Build AI video workflows like LEGO",
    description: "Free visual canvas; API generation costs are billed separately by your selected provider.",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" className={archivo.variable} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
