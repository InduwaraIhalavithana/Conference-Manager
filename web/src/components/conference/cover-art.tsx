import type { Category } from "@/graphql/generated/graphql";
import { cn } from "@/lib/utils";

/* Cover art for a conference without an uploaded picture: drawn here (so there is no licence to worry about), one
   motif per topic, laid out from the slug so two conferences never look the same. Colours come from the logo. */

const GROUNDS = ["#0c4a6e", "#075985", "#1e3a8a", "#312e81", "#3730a3", "#0369a1", "#1e1b4b"];
const INKS = ["#7dd3fc", "#a5b4fc", "#38bdf8", "#e0f2fe"];
const W = 400;
const H = 220;

type Rand = (min: number, max: number) => number;

/** A small seeded generator: the same slug draws the same picture on the server and in the browser. */
function random(seed: string): Rand {
  let state = 2166136261;
  for (const ch of seed) state = Math.imul(state ^ ch.codePointAt(0)!, 16777619) >>> 0;
  return (min, max) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + Math.floor((state / 4294967296) * (max - min + 1));
  };
}

type Draw = (r: Rand, ink: () => string) => React.ReactNode;
const times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

const MOTIFS: Record<Category, Draw> = {
  // Circuit traces.
  TECH: (r, ink) =>
    times(9, (i) => {
      const x = r(0, 6) * 20;
      const y = 14 + i * 24;
      const bend = x + r(4, 9) * 20;
      const rise = (r(0, 1) ? 1 : -1) * r(1, 2) * 20;
      const end = bend + Math.abs(rise) + r(3, 8) * 20;
      const color = ink();
      return (
        <g key={i} stroke={color} fill={color}>
          <path d={`M${x} ${y}H${bend}l${Math.abs(rise)} ${rise}H${end}`} fill="none" strokeWidth="3" />
          <circle cx={x} cy={y} r="5" />
          <circle cx={end} cy={y + rise} r="7" fill="none" strokeWidth="3" />
        </g>
      );
    }),
  // Heartbeat lines.
  HEALTH: (r, ink) =>
    times(4, (i) => {
      const y = 34 + i * 52;
      const at = r(3, 24) * 10;
      return (
        <g key={i} fill="none" stroke={ink()} strokeWidth={i % 2 ? 2 : 4} strokeLinejoin="round" strokeLinecap="round">
          <path d={`M0 ${y}H${at}l12 -${r(16, 34)}l16 ${r(46, 62)}l14 -${r(28, 40)}l10 10H${W}`} />
          <path d={`M${(at + r(14, 22) * 10) % 370} ${y - 24}h18m-9 -9v18`} />
        </g>
      );
    }),
  // Books on two shelves.
  EDUCATION: (r, ink) =>
    times(2, (shelf) => {
      const base = shelf ? 214 : 108;
      let x = r(-8, 6);
      const books: React.ReactNode[] = [];
      for (let i = 0; x < W; i++) {
        const width = r(14, 34);
        const height = r(46, 94);
        const color = ink();
        books.push(
          <g key={i}>
            <rect x={x} y={base - height} width={width} height={height} rx="3" fill={color} fillOpacity={r(3, 9) / 10} />
            <path d={`M${x + 4} ${base - height + 12}h${width - 8}M${x + 4} ${base - 14}h${width - 8}`} stroke={color} strokeWidth="2" />
          </g>,
        );
        x += width + r(2, 7);
      }
      return (
        <g key={shelf}>
          {books}
          <rect x="0" y={base} width={W} height="6" fill="#e0f2fe" fillOpacity="0.7" />
        </g>
      );
    }),
  // Rising blocks with a trend line.
  BUSINESS: (r, ink) => {
    const tops = times(9, (i) => 180 - i * 13 - r(0, 34));
    return (
      <>
        {tops.map((top, i) => (
          <rect key={i} x={12 + i * 43} y={top} width="30" height={H - top} rx="4" fill={ink()} fillOpacity={r(2, 6) / 10} />
        ))}
        <polyline points={tops.map((top, i) => `${27 + i * 43},${top - 18}`).join(" ")} fill="none" stroke="#e0f2fe" strokeWidth="4" strokeLinejoin="round" />
        {tops.map((top, i) => (
          <circle key={i} cx={27 + i * 43} cy={top - 18} r="5" fill="#e0f2fe" />
        ))}
      </>
    );
  },
  // Orbits and molecules.
  SCIENCE: (r, ink) => {
    const cx = r(130, 290);
    const turn = r(0, 59);
    return (
      <>
        {times(3, (i) => (
          <ellipse key={i} cx={cx} cy="110" rx="128" ry="42" fill="none" stroke={ink()} strokeWidth="3" transform={`rotate(${turn + i * 60} ${cx} 110)`} />
        ))}
        <circle cx={cx} cy="110" r="22" fill="#e0f2fe" />
        {times(9, (i) => {
          const x = r(10, 390);
          const y = r(10, 210);
          const color = ink();
          return (
            <g key={i} stroke={color} fill={color}>
              <path d={`M${x} ${y}l${r(-34, 34)} ${r(-34, 34)}`} strokeWidth="2" />
              <circle cx={x} cy={y} r={r(4, 9)} />
            </g>
          );
        })}
      </>
    );
  },
  // A tile wall of arches, quarters and dots.
  ARTS: (r, ink) =>
    times(15, (i) => {
      const x = (i % 5) * 80;
      const y = Math.floor(i / 5) * 80 - 10;
      const shape = r(0, 3);
      const paint = { fill: ink(), fillOpacity: r(4, 10) / 10 };
      if (shape === 0) return <path key={i} d={`M${x} ${y + 80}a40 40 0 0 1 80 0z`} {...paint} />;
      if (shape === 1) return <path key={i} d={`M${x} ${y}a80 80 0 0 1 80 80H${x}z`} {...paint} />;
      if (shape === 2) return <circle key={i} cx={x + 40} cy={y + 40} r="26" {...paint} />;
      return <path key={i} d={`M${x + 80} ${y}a80 80 0 0 1 -80 80V${y}z`} {...paint} />;
    }),
  // People joined up, like the logo.
  OTHER: (r, ink) => {
    const people = times(11, (i) => [20 + i * 36, r(70, 150)] as const);
    return (
      <>
        {people.map(([x, y], i) => {
          const [nx, ny] = people[(i + r(1, 3)) % people.length];
          return <path key={i} d={`M${x} ${y}L${nx} ${ny}`} stroke={ink()} strokeWidth="2" />;
        })}
        {people.map(([x, y], i) => (
          <g key={i} fill={ink()}>
            <circle cx={x} cy={y - 8} r="8" />
            <path d={`M${x - 14} ${y + 14}a14 13 0 0 1 28 0z`} />
          </g>
        ))}
      </>
    );
  },
};

export function CoverArt({ category, seed, className }: { category: Category; seed: string; className?: string }) {
  const r = random(seed);
  const ground = GROUNDS[r(0, GROUNDS.length - 1)];
  const ink = () => INKS[r(0, INKS.length - 1)];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className={cn("size-full", className)} aria-hidden focusable="false">
      <rect width={W} height={H} fill={ground} />
      {MOTIFS[category](r, ink)}
    </svg>
  );
}

/** The organizer's picture when there is one, otherwise the drawn cover. */
export function Cover({ conference, className }: { conference: { coverUrl: string | null; category: Category; slug: string }; className?: string }) {
  if (!conference.coverUrl) return <CoverArt category={conference.category} seed={conference.slug} className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- uploads are already re-encoded to WebP by the API and served from /api; next/image would need remote patterns and a local-address allowance for little gain
  return <img src={`/api${conference.coverUrl}`} alt="" loading="lazy" decoding="async" className={cn("size-full object-cover", className)} />;
}
