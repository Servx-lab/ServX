import { useReducedMotion } from "framer-motion";
import { Users } from "lucide-react";

type Orientation = "wide" | "tall";

type Box = { x: number; y: number; w: number; h: number };

const LAYOUT: Record<Orientation, { vb: [number, number]; users: Box; sw: { x: number; y: number; len: number; vertical: boolean }; web: Box; api: Box; db: Box; repo: Box }> = {
  wide: {
    vb: [800, 330],
    users: { x: 16, y: 190, w: 112, h: 64 },
    sw: { x: 160, y: 222, len: 64, vertical: false },
    web: { x: 262, y: 186, w: 150, h: 72 },
    api: { x: 452, y: 186, w: 150, h: 72 },
    db: { x: 642, y: 186, w: 142, h: 72 },
    repo: { x: 452, y: 34, w: 150, h: 62 },
  },
  tall: {
    vb: [340, 600],
    users: { x: 24, y: 12, w: 150, h: 56 },
    sw: { x: 99, y: 96, len: 60, vertical: true },
    web: { x: 24, y: 196, w: 150, h: 70 },
    api: { x: 24, y: 330, w: 150, h: 70 },
    db: { x: 24, y: 464, w: 150, h: 70 },
    repo: { x: 206, y: 196, w: 120, h: 70 },
  },
};

const MONO = "Martian Mono Variable, ui-monospace, monospace";
const SANS = "Archivo Variable, sans-serif";

function Node({ b, title, sub, dim, children }: { b: Box; title: string; sub: string; dim?: boolean; children?: React.ReactNode }) {
  return (
    <g opacity={dim ? 0.55 : 1} style={{ transition: "opacity 300ms" }}>
      <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="hsl(var(--card))" stroke="hsl(var(--foreground))" strokeWidth={1.25} />
      <rect x={b.x + 4} y={b.y + 4} width={b.w - 8} height={b.h - 8} fill="none" stroke="hsl(var(--border))" />
      <text x={b.x + 14} y={b.y + 28} fontFamily={MONO} fontSize={11} letterSpacing="0.08em" fill="hsl(var(--muted-foreground))">
        {title}
      </text>
      <text x={b.x + 14} y={b.y + 50} fontFamily={SANS} fontSize={16} fontWeight={600} fill="hsl(var(--foreground))">
        {sub}
      </text>
      {children}
    </g>
  );
}

function Callout({ x, y, n }: { x: number; y: number; n: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r={11} fill="hsl(var(--background))" stroke="hsl(var(--foreground))" strokeWidth={1.25} />
      <text x={x} y={y + 4} textAnchor="middle" fontFamily={MONO} fontSize={11} fontWeight={600} fill="hsl(var(--foreground))">
        {n}
      </text>
    </g>
  );
}

/**
 * Example stack drawn as a one-line schematic with knife switch S1 between the visitors and the app.
 * Opening S1 de-energises everything downstream and the web node shows the maintenance screen,
 * which is what @servx/react does in a real app.
 */
export function Schematic({ open, orientation }: { open: boolean; orientation: Orientation }) {
  const reduce = useReducedMotion();
  const L = LAYOUT[orientation];
  const { users, sw, web, api, db, repo } = L;
  const live = !open;
  const wide = orientation === "wide";

  const mid = (b: Box) => ({ cx: b.x + b.w / 2, cy: b.y + b.h / 2 });
  const u = mid(users), w = mid(web), a = mid(api), d = mid(db), r = mid(repo);

  // Switch terminals
  const t1 = wide ? { x: sw.x, y: sw.y } : { x: sw.x, y: sw.y };
  const t2 = wide ? { x: sw.x + sw.len, y: sw.y } : { x: sw.x, y: sw.y + sw.len };

  const feed = wide ? `M ${users.x + users.w} ${u.cy} H ${t1.x}` : `M ${u.cx} ${users.y + users.h} V ${t1.y}`;
  const down = wide
    ? [`M ${t2.x} ${t2.y} H ${web.x}`, `M ${web.x + web.w} ${w.cy} H ${api.x}`, `M ${api.x + api.w} ${a.cy} H ${db.x}`]
    : [`M ${t2.x} ${t2.y} V ${web.y}`, `M ${w.cx} ${web.y + web.h} V ${api.y}`, `M ${a.cx} ${api.y + api.h} V ${db.y}`];
  const deploys = wide
    ? [`M ${repo.x} ${r.cy} H ${w.cx} V ${web.y}`, `M ${a.cx} ${repo.y + repo.h} V ${api.y}`]
    : [`M ${r.cx} ${repo.y + repo.h} V ${a.cy} H ${api.x + api.w}`, `M ${repo.x} ${r.cy} H ${web.x + web.w}`];

  const liveStroke = "hsl(var(--foreground))";
  const deadStroke = "hsl(var(--line-strong))";
  const bladeAngle = open ? (wide ? -38 : 38) : 0;

  return (
    <svg
      viewBox={`0 0 ${L.vb[0]} ${L.vb[1]}`}
      className="h-full w-full overflow-visible"
      role="img"
      aria-label={
        open
          ? "Example stack with switch S1 open: visitors are cut off from the web app, API and database, and see the maintenance screen."
          : "Example stack with switch S1 closed: visitors reach the web app on Vercel, the API on Render and the Supabase database."
      }
    >
      <defs>
        <pattern id="hatch-red" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="hsl(var(--redline))" strokeWidth="1.25" />
        </pattern>
      </defs>

      {/* Visitors feed: always live */}
      <path d={feed} fill="none" stroke={liveStroke} strokeWidth={2} />
      {!reduce && <path d={feed} fill="none" stroke="hsl(var(--background))" strokeWidth={2} strokeDasharray="3 13" className="animate-flow-dash" />}

      {/* Downstream: live or de-energised */}
      {down.map((p, i) => (
        <g key={i}>
          <path d={p} fill="none" stroke={live ? liveStroke : deadStroke} strokeWidth={live ? 2 : 1.25} strokeDasharray={live ? undefined : "5 6"} style={{ transition: "stroke 300ms" }} />
          {live && !reduce && <path d={p} fill="none" stroke="hsl(var(--background))" strokeWidth={2} strokeDasharray="3 13" className="animate-flow-dash" />}
        </g>
      ))}

      {/* Deploy lines from the repository */}
      {deploys.map((p, i) => (
        <path key={`d${i}`} d={p} fill="none" stroke="hsl(var(--muted-foreground))" strokeWidth={1.1} strokeDasharray="2 4" />
      ))}
      <text
        x={wide ? repo.x - 8 : repo.x + repo.w / 2}
        y={wide ? r.cy - 8 : repo.y + repo.h + 18}
        textAnchor={wide ? "end" : "middle"}
        fontFamily={MONO}
        fontSize={10}
        letterSpacing="0.06em"
        fill="hsl(var(--muted-foreground))"
      >
        DEPLOYS
      </text>

      {/* Visitors */}
      <g>
        <rect x={users.x} y={users.y} width={users.w} height={users.h} fill="hsl(var(--card))" stroke="hsl(var(--foreground))" strokeWidth={1.25} />
        <foreignObject x={users.x + 12} y={users.y + (users.h - 22) / 2} width={22} height={22}>
          <Users className="h-[22px] w-[22px]" style={{ color: "hsl(var(--foreground))" }} />
        </foreignObject>
        <text x={users.x + 42} y={users.y + users.h / 2 + 5} fontFamily={SANS} fontSize={15} fontWeight={600} fill="hsl(var(--foreground))">
          Visitors
        </text>
      </g>

      {/* Knife switch S1 */}
      <g>
        <circle cx={t1.x} cy={t1.y} r={4.5} fill="hsl(var(--background))" stroke={liveStroke} strokeWidth={1.75} />
        <circle cx={t2.x} cy={t2.y} r={4.5} fill="hsl(var(--background))" stroke={live ? liveStroke : "hsl(var(--redline))"} strokeWidth={1.75} />
        <line
          x1={t1.x}
          y1={t1.y}
          x2={t2.x}
          y2={t2.y}
          stroke={open ? "hsl(var(--redline))" : liveStroke}
          strokeWidth={3.5}
          strokeLinecap="square"
          style={{
            transformBox: "view-box",
            transformOrigin: `${t1.x}px ${t1.y}px`,
            transform: `rotate(${bladeAngle}deg)`,
            // A quick throw that settles, like a blade with mass
            transition: reduce ? "none" : "transform 420ms cubic-bezier(0.16, 1, 0.3, 1), stroke 200ms",
          }}
        />
        <text
          x={wide ? (t1.x + t2.x) / 2 : t1.x + 16}
          y={wide ? t1.y - 40 : (t1.y + t2.y) / 2 - 6}
          textAnchor={wide ? "middle" : "start"}
          fontFamily={MONO}
          fontSize={11}
          fontWeight={600}
          letterSpacing="0.06em"
          fill={open ? "hsl(var(--redline))" : "hsl(var(--foreground))"}
        >
          S1
        </text>
        <text
          x={wide ? (t1.x + t2.x) / 2 : t1.x + 16}
          y={wide ? t1.y + 30 : (t1.y + t2.y) / 2 + 10}
          textAnchor={wide ? "middle" : "start"}
          fontFamily={MONO}
          fontSize={9.5}
          letterSpacing="0.06em"
          fill={open ? "hsl(var(--redline))" : "hsl(var(--muted-foreground))"}
        >
          {open ? "OPEN" : "CLOSED"}
        </text>
      </g>

      {/* Nodes */}
      <Node b={web} title="WEB APP" sub="Vercel" dim={open} />
      <Node b={api} title="API" sub="Render" dim={open} />
      <Node b={db} title="DATABASE" sub={wide ? "Supabase" : "Supabase"} dim={open} />
      <Node b={repo} title="REPOSITORY" sub="GitHub" />

      {/* What visitors see while S1 is open: the maintenance screen over the web app */}
      {open && (
        <g className="animate-sheet-in">
          <rect x={web.x + 4} y={web.y + 4} width={web.w - 8} height={web.h - 8} fill="hsl(var(--background))" />
          <rect x={web.x + 4} y={web.y + 4} width={web.w - 8} height={web.h - 8} fill="url(#hatch-red)" opacity={0.3} />
          <rect x={web.x + 4} y={web.y + 4} width={web.w - 8} height={web.h - 8} fill="none" stroke="hsl(var(--redline))" strokeWidth={1.5} />
          <text x={w.cx} y={web.y + web.h / 2 - 2} textAnchor="middle" fontFamily={MONO} fontSize={11} fontWeight={700} letterSpacing="0.08em" fill="hsl(var(--redline))">
            MAINTENANCE
          </text>
          <text x={w.cx} y={web.y + web.h / 2 + 16} textAnchor="middle" fontFamily={SANS} fontSize={12} fill="hsl(var(--foreground))">
            Back shortly
          </text>
        </g>
      )}

      {/* Callouts keyed to the notes */}
      <Callout x={wide ? t1.x + sw.len / 2 + 46 : t1.x - 26} y={wide ? t1.y - 44 : (t1.y + t2.y) / 2} n={1} />
      <Callout x={web.x + web.w - 2} y={web.y - 2} n={2} />
      <Callout x={repo.x + repo.w - 2} y={repo.y - 2} n={3} />
    </svg>
  );
}
