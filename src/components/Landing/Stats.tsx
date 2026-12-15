"use client";

import { useEffect, useState } from "react";

/**
 * Hero stat strip: real numbers from the model registry, counted up on mount.
 * The count-up is the hero's ambient motion — and every figure is a fact the
 * registry can prove, never a fabricated usage metric.
 */

function CountUp({ to, ms = 1200 }: { to: number; ms?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setN(to);
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); // ease-out cubic
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{n}</>;
}

function Card({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-xl border border-line bg-panel/70 px-4 py-3">
      <div className="text-2xl font-bold tabular-nums text-ink">{children}</div>
      <div className="text-[10px] font-medium uppercase tracking-wider text-mute">{label}</div>
    </div>
  );
}

export default function Stats({ counts }: { counts: { video: number; image: number; audio: number; tool: number; total: number } }) {
  return (
    <div className="grid w-full max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
      <Card label="video models">
        <CountUp to={counts.video} ms={1500} />
      </Card>
      <Card label="image models">
        <CountUp to={counts.image} ms={1700} />
      </Card>
      <Card label="audio & tools">
        <CountUp to={counts.audio + counts.tool} ms={1900} />
      </Card>
      <Card label="Canvas access">Free</Card>
    </div>
  );
}
