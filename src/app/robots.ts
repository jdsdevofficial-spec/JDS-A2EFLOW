import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/dashboard", "/api", "/checkout", "/auth", "/setup"],
      },
    ],
    sitemap: "https://a2eflow-jdsdev.vercel.app/sitemap.xml",
  };
}
