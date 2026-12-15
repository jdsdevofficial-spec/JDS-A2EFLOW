import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // The canvas restores its session from localStorage at module scope, so it can
  // never be rendered on the server. Listing the packages here keeps them out of
  // the server bundle entirely.
  serverExternalPackages: [],

  webpack(config) {
    // Safe gate, ported from the old Vite plugin. A no-op unless
    // NEXT_PUBLIC_SAFE_GATE=1; strips the four likeness models and the
    // force_generate parameter on their way into the bundle.
    config.module.rules.push({
      test: /\.tsx?$/,
      include: [
        path.resolve("src/lib/registry/audio-tools.ts"),
        path.resolve("src/lib/registry/image.ts"),
      ],
      use: [{ loader: path.resolve("scripts/safe-gate-loader.cjs") }],
    });
    return config;
  },

  async headers() {
    return [
      {
        // The auth-gated app is never indexed — but the marketing pages must be.
        source: "/dashboard/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          {
            // The Cheap.dev API token lives in localStorage, so XSS is the main way it
            // leaks. connect-src stays https-wide because an explicitly acknowledged
            // custom API host is supported.
            // script-src carries no 'unsafe-eval': the shipped chunks were
            // audited (2026-12-07) and contain zero eval()/new Function —
            // 'unsafe-inline' remains for Next's inline bootstrap scripts.
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https:",
              // Without media-src the fallback is default-src 'self': the browser plays
              // nothing but same-origin media — remote results and local blob: previews
              // stayed black while their downloads worked (fetch goes via connect-src).
              "media-src 'self' blob: data: https:",
              "font-src 'self' data:",
              "connect-src 'self' https: wss:",
              "frame-src 'self'",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
