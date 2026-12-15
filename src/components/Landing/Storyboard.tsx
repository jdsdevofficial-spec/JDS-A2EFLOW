"use client";

/**
 * The product demo: a looping, annotated storyboard of the core loop —
 * prompt → wire → cost estimate → run → result. Pure CSS/SVG animation on a
 * 12s timeline (every phase shares the duration, so they stay in step). It
 * shows HOW the canvas works, which a reel of model names cannot.
 */

const T = 12; // seconds — every animation below shares this duration

const fade = (delay: number, dur = 0.8) =>
  `sb-fade ${T}s ease-in-out ${delay}s infinite`;

export default function Storyboard() {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_24px_80px_-28px_rgba(0,0,0,0.75)]">
      <style>{`
        @keyframes sb-fade {
          0% { opacity: 0; transform: translateY(8px); }
          6% { opacity: 1; transform: translateY(0); }
          92% { opacity: 1; transform: translateY(0); }
          100% { opacity: 0; transform: translateY(8px); }
        }
        @keyframes sb-draw {
          0% { stroke-dashoffset: 260; opacity: 0; }
          8% { opacity: 1; }
          22% { stroke-dashoffset: 0; opacity: 1; }
          92% { stroke-dashoffset: 0; opacity: 1; }
          100% { stroke-dashoffset: 0; opacity: 0; }
        }
        @keyframes sb-pop {
          0% { opacity: 0; transform: scale(0.7); }
          30% { opacity: 1; transform: scale(1.06); }
          36% { transform: scale(1); }
          92% { opacity: 1; transform: scale(1); }
          100% { opacity: 0; transform: scale(1); }
        }
        @keyframes sb-run {
          0% { box-shadow: 0 0 0 0 rgba(139,92,246,0.55); }
          36% { box-shadow: 0 0 0 14px rgba(139,92,246,0); }
          100% { box-shadow: 0 0 0 0 rgba(139,92,246,0); }
        }
        @keyframes sb-result {
          0% { opacity: 0; transform: scale(0.86); }
          56% { opacity: 1; transform: scale(1.03); }
          62% { transform: scale(1); }
          92% { opacity: 1; transform: scale(1); }
          100% { opacity: 0; transform: scale(1); }
        }
        @media (prefers-reduced-motion: reduce) {
          .sb-anim { animation: none !important; opacity: 1 !important; transform: none !important; stroke-dashoffset: 0 !important; }
        }
      `}</style>

      {/* window chrome */}
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <span className="flex gap-1.5">
          <i className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <i className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <i className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        </span>
        <span className="mx-auto rounded-md bg-field px-3 py-0.5 text-[11px] text-mute">
          a2eflow-jdsdev.vercel.app/demo
        </span>
      </div>

      <div className="relative px-4 py-6">
        <svg viewBox="0 0 760 260" className="w-full" aria-label="Animated walkthrough: prompt wired to an image model, then a video model, with a live cost estimate, running and landing a result in the shelf">
          {/* wires */}
          <path className="sb-anim" style={{ animation: `sb-draw ${T}s ease-in-out 1s infinite`, strokeDasharray: 260 }} d="M188 78 C245 78 255 118 310 118" fill="none" stroke="#34d399" strokeWidth="2.5" />
          <path className="sb-anim" style={{ animation: `sb-draw ${T}s ease-in-out 2s infinite`, strokeDasharray: 260 }} d="M452 118 C510 118 515 158 570 158" fill="none" stroke="#a78bfa" strokeWidth="2.5" />

          {/* Prompt node */}
          <g className="sb-anim" style={{ animation: fade(0) }}>
            <rect x="36" y="46" width="152" height="64" rx="14" fill="#171b24" stroke="#252a37" />
            <text x="56" y="72" fill="#e8ebf3" fontSize="14" fontFamily="inherit" fontWeight="600">Prompt</text>
            <text x="56" y="92" fill="#8a93a8" fontSize="11" fontFamily="inherit">“a fox in the snow”</text>
            <circle cx="188" cy="78" r="5" fill="#34d399" />
          </g>

          {/* Image model node */}
          <g className="sb-anim" style={{ animation: fade(1.2) }}>
            <rect x="310" y="80" width="142" height="76" rx="14" fill="#171b24" stroke="#8b5cf6" strokeWidth="1.5" />
            <text x="330" y="108" fill="#e8ebf3" fontSize="14" fontFamily="inherit" fontWeight="600">A2E Image</text>
            <text x="330" y="128" fill="#8a93a8" fontSize="11" fontFamily="inherit">Z-Image</text>
            <circle cx="310" cy="118" r="5" fill="#34d399" />
            <circle cx="452" cy="118" r="5" fill="#a78bfa" />
          </g>

          {/* cost badge */}
          <g className="sb-anim" style={{ animation: `sb-pop ${T}s ease-out 3.2s infinite`, transformOrigin: "452px 62px" }}>
            <rect x="356" y="48" width="132" height="28" rx="10" fill="#8b5cf6" opacity="0.92" />
            <text x="371" y="67" fill="#fff" fontSize="12" fontFamily="inherit" fontWeight="600">≈ cost estimate</text>
          </g>

          {/* Video model node */}
          <g className="sb-anim" style={{ animation: fade(2.2) }}>
            <rect x="570" y="120" width="152" height="76" rx="14" fill="#171b24" stroke="#8b5cf6" strokeWidth="1.5" />
            <text x="590" y="148" fill="#e8ebf3" fontSize="14" fontFamily="inherit" fontWeight="600">A2E Video</text>
            <text x="590" y="168" fill="#8a93a8" fontSize="11" fontFamily="inherit">animate the frame</text>
            <circle cx="570" cy="158" r="5" fill="#a78bfa" />
          </g>

          {/* Run button */}
          <g className="sb-anim" style={{ animation: fade(3) }}>
            <rect className="sb-anim" style={{ animation: `sb-run ${T}s ease-out 3.6s infinite` }} x="614" y="212" width="104" height="34" rx="10" fill="#8b5cf6" />
            <text x="641" y="234" fill="#fff" fontSize="13" fontFamily="inherit" fontWeight="700">▶ Run</text>
          </g>

          {/* Result card */}
          <g className="sb-anim" style={{ animation: `sb-result ${T}s ease-out 5.4s infinite`, transformOrigin: "150px 190px" }}>
            <rect x="36" y="140" width="228" height="96" rx="14" fill="#171b24" stroke="#34d399" strokeWidth="1.5" />
            <rect x="52" y="156" width="64" height="64" rx="8" fill="#0c0f15" stroke="#252a37" />
            <text x="66" y="193" fill="#34d399" fontSize="20" fontFamily="inherit">✓</text>
            <text x="130" y="182" fill="#e8ebf3" fontSize="12" fontFamily="inherit" fontWeight="600">result.png</text>
            <text x="130" y="200" fill="#8a93a8" fontSize="10" fontFamily="inherit">in the results shelf</text>
          </g>
        </svg>

        {/* callouts */}
        <div className="pointer-events-none absolute left-[4%] top-[8%] rounded-full border border-line bg-panel2/90 px-2.5 py-1 text-[10px] text-mute sb-anim" style={{ animation: fade(0.5) }}>
          outputs wire into inputs
        </div>
        <div className="pointer-events-none absolute right-[6%] top-[8%] rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[10px] text-ink sb-anim" style={{ animation: fade(3.4) }}>
          live cost estimate — before you spend
        </div>
        <div className="pointer-events-none absolute bottom-[6%] left-[4%] rounded-full border border-line bg-panel2/90 px-2.5 py-1 text-[10px] text-mute sb-anim" style={{ animation: fade(5.8) }}>
          every result lands in one shelf
        </div>
      </div>
    </div>
  );
}
