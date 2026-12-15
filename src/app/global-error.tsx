"use client";

import { useEffect } from "react";

/** Global shell error — the last line of defense. */
export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    console.error("A2E Flow global error:", error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#090b10", color: "#e8ebf3" }}>
        <main style={{ display: "flex", minHeight: "100vh", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, margin: 0 }}>A2E Flow hit an error</h1>
          <p style={{ maxWidth: 420, color: "#8a93a8", margin: 0 }}>
            An unexpected error broke the page shell. Reload to get back to work.
          </p>
          <button
            onClick={() => reset()}
            style={{ borderRadius: 12, border: 0, background: "#8b5cf6", color: "white", padding: "10px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
