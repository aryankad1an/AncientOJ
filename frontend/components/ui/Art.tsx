import type { ReactNode } from "react";

/** Diagrams for posts. Vector only, drawn from theme tokens. Add one by adding a key. */
const ART: Record<string, ReactNode> = {
  histogram: (
    <svg viewBox="0 0 348 180" className="art__svg">
      <g stroke="var(--line)" strokeDasharray="2 3">
        {[32, 60, 88, 116].map((y) => <path key={y} d={`M14 ${y}h320`} />)}
      </g>
      {[2, 1, 5, 6, 4, 3, 2, 1].map((h, i) => (
        <g key={i} transform={`translate(${18 + 40 * i} 144)`}>
          <rect y={-h * 21} width="32" height={h * 21} fill="currentColor" opacity=".18" />
          <text x="16" y="19" className="art__label">{h}</text>
        </g>
      ))}
      <path d="M14 144h320" stroke="currentColor" />
      <g stroke="var(--accent)" fill="var(--accent)">
        <rect x="98" y="60" width="112" height="84" fillOpacity=".16" strokeWidth="1.5" />
        <path d="M210 60l24 -24h12" fill="none" />
        <circle cx="210" cy="60" r="2.5" />
      </g>
      <text className="art__label" style={{ fill: "var(--accent)" }} x="287" y="39">3 × 4 = 12</text>
    </svg>
  ),
  tree: (
    <svg viewBox="0 0 240 130" className="art__svg">
      <g stroke="currentColor" strokeWidth="1.5">
        <line x1="120" y1="24" x2="70" y2="70" />
        <line x1="120" y1="24" x2="170" y2="70" />
        <line x1="70" y1="70" x2="40" y2="112" />
        <line x1="70" y1="70" x2="100" y2="112" />
        <line x1="170" y1="70" x2="140" y2="112" />
        <line x1="170" y1="70" x2="200" y2="112" />
      </g>
      <g fill="currentColor">
        <circle cx="120" cy="24" r="8" />
        <circle cx="70" cy="70" r="6.5" />
        <circle cx="170" cy="70" r="6.5" />
      </g>
      <g fill="var(--accent)">
        <circle cx="40" cy="112" r="5.5" />
        <circle cx="100" cy="112" r="5.5" />
        <circle cx="140" cy="112" r="5.5" />
        <circle cx="200" cy="112" r="5.5" />
      </g>
    </svg>
  ),

  "search-range": (
    <svg viewBox="0 0 240 120" className="art__svg">
      <line x1="16" y1="86" x2="224" y2="86" stroke="currentColor" strokeWidth="1.5" />
      {[16, 42, 68, 94, 120, 146, 172, 198, 224].map((x) => (
        <line key={x} x1={x} y1="80" x2={x} y2="92" stroke="currentColor" strokeWidth="1.5" />
      ))}
      <rect x="16" y="30" width="208" height="12" fill="currentColor" opacity="0.16" />
      <rect x="68" y="48" width="104" height="12" fill="currentColor" opacity="0.3" />
      <rect x="94" y="66" width="52" height="12" fill="var(--accent)" />
      <line x1="120" y1="20" x2="120" y2="100" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="3 4" />
    </svg>
  ),

  "stack-bars": (
    <svg viewBox="0 0 240 120" className="art__svg">
      {[
        [16, 40],
        [42, 68],
        [68, 30],
        [94, 52],
        [120, 88],
        [146, 44],
        [172, 62],
        [198, 100],
      ].map(([x, h], i) => (
        <rect
          key={x}
          x={x}
          y={108 - h}
          width="18"
          height={h}
          fill={i === 4 || i === 7 ? "var(--accent)" : "currentColor"}
          opacity={i === 4 || i === 7 ? 1 : 0.3}
        />
      ))}
      <line x1="8" y1="108" x2="232" y2="108" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  ),

  "flow-graph": (
    <svg viewBox="0 0 240 120" className="art__svg">
      <g stroke="currentColor" strokeWidth="1.5" fill="none">
        <path d="M40 60 L100 30" />
        <path d="M40 60 L100 90" />
        <path d="M100 30 L160 30" />
        <path d="M100 90 L160 90" />
        <path d="M100 30 L160 90" />
        <path d="M160 30 L206 60" />
        <path d="M160 90 L206 60" />
      </g>
      <g fill="currentColor">
        <circle cx="100" cy="30" r="7" />
        <circle cx="100" cy="90" r="7" />
        <circle cx="160" cy="30" r="7" />
        <circle cx="160" cy="90" r="7" />
      </g>
      <g fill="var(--accent)">
        <circle cx="40" cy="60" r="9" />
        <circle cx="206" cy="60" r="9" />
      </g>
      <text x="40" y="88" className="art__label">
        S
      </text>
      <text x="206" y="88" className="art__label">
        T
      </text>
    </svg>
  ),
};

export function Art({ name, caption }: { name: string; caption?: string }) {
  const art = ART[name];
  if (!art) return null;
  return (
    <figure className="art">
      {art}
      {caption && <figcaption className="mono dim">{caption}</figcaption>}
    </figure>
  );
}
