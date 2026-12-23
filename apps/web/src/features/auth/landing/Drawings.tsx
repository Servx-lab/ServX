/**
 * Small drawings for the landing sheets that make a promise: the device-approval sequence (S-04) and the
 * maintenance switch's timing (S-03). Static on purpose: the hero's S1 is the page's one orchestrated motion.
 */

const MONO = "Martian Mono Variable, ui-monospace, monospace";
const SANS = "Archivo Variable, sans-serif";
const INK = "hsl(var(--foreground))";
const MUTED = "hsl(var(--muted-foreground))";
const LINE = "hsl(var(--line-strong))";
const RED = "hsl(var(--redline))";
const HOLD = "hsl(var(--hold-mark))";

const Callout = ({ n, x, y }: { n: number; x: number; y: number }) => (
  <g>
    <circle cx={x} cy={y} r={11} fill="hsl(var(--background))" stroke={INK} strokeWidth={1.25} />
    <text x={x} y={y + 4} textAnchor="middle" fontFamily={MONO} fontSize={11} fontWeight={600} fill={INK}>
      {n}
    </text>
  </g>
);

/** A message between two lifelines: solid with a filled head, or dashed with an open head for a reply. */
function Message({ x1, x2, y, label, color = INK, dashed = false }: { x1: number; x2: number; y: number; label: string; color?: string; dashed?: boolean }) {
  const d = Math.sign(x2 - x1);
  return (
    <g>
      <line x1={x1} y1={y} x2={x2 - d * 2} y2={y} stroke={color} strokeWidth={1.5} strokeDasharray={dashed ? "5 4" : undefined} />
      {dashed ? (
        <polyline points={`${x2 - d * 9},${y - 5} ${x2},${y} ${x2 - d * 9},${y + 5}`} fill="none" stroke={color} strokeWidth={1.5} />
      ) : (
        <polygon points={`${x2},${y} ${x2 - d * 10},${y - 5} ${x2 - d * 10},${y + 5}`} fill={color} />
      )}
      <text x={(x1 + x2) / 2} y={y - 8} textAnchor="middle" fontFamily={SANS} fontSize={13.5} fill={color === INK ? INK : color}>
        {label}
      </text>
    </g>
  );
}

const N = 104; // new device
const S = 330; // ServX
const M = 556; // your main device

/** S-04: who asks whom, and the two ways it ends. Numbers key to the notes under the drawing. */
export function ApprovalSequence() {
  const heads = [
    { x: N, label: "New device" },
    { x: S, label: "ServX", system: true },
    { x: M, label: "Your main device" },
  ];
  return (
    <svg
      viewBox="0 0 640 380"
      className="h-auto w-full"
      role="img"
      aria-label="Sequence: a new device signs in and waits. ServX asks your main device to approve it. If you approve, the new device gets in. If you deny, it is signed out and told why."
    >
      {/* Lifelines */}
      {heads.map((h) => (
        <line key={`l${h.x}`} x1={h.x} y1={56} x2={h.x} y2={368} stroke={LINE} strokeWidth={1} strokeDasharray="3 5" />
      ))}
      {heads.map((h) => (
        <g key={h.x}>
          <rect x={h.x - 78} y={10} width={156} height={44} fill="hsl(var(--card))" stroke={INK} strokeWidth={h.system ? 1.5 : 1.25} />
          {h.system && <rect x={h.x - 73} y={15} width={146} height={34} fill="none" stroke={LINE} />}
          <text x={h.x} y={37} textAnchor="middle" fontFamily={SANS} fontSize={14.5} fontWeight={600} fill={INK}>
            {h.label}
          </text>
        </g>
      ))}

      {/* The new device waits, held, until the decision comes back */}
      <rect x={N - 6} y={140} width={12} height={130} fill="hsl(var(--hold-mark) / 0.12)" stroke={HOLD} strokeWidth={1.25} strokeDasharray="4 3" />
      <text x={N - 14} y={164} textAnchor="end" fontFamily={MONO} fontSize={10} letterSpacing="0.08em" fill={HOLD}>
        WAITS
      </text>

      <Callout n={1} x={22} y={104} />
      <Message x1={N} x2={S} y={104} label="Signs in with a password" />
      <Message x1={S} x2={N + 6} y={140} label="Shows a screen that says why" dashed />

      <Callout n={2} x={22} y={180} />
      <Message x1={S} x2={M} y={180} label="Asks: approve this device?" />

      {/* alt: approve or deny */}
      <Callout n={3} x={22} y={218} />
      <rect x={44} y={206} width={584} height={162} fill="none" stroke={INK} strokeWidth={1} />
      <path d="M 44 206 H 96 V 220 L 88 228 H 44 Z" fill="hsl(var(--card))" stroke={INK} strokeWidth={1} />
      <text x={52} y={222} fontFamily={MONO} fontSize={10.5} fontWeight={600} fill={INK}>
        alt
      </text>
      <text x={122} y={222} fontFamily={MONO} fontSize={10} letterSpacing="0.06em" fill={MUTED}>
        [YOU APPROVE]
      </text>
      <Message x1={M} x2={S} y={250} label="Approve" />
      <Message x1={S} x2={N + 6} y={276} label="Gets in" />

      <line x1={44} y1={296} x2={628} y2={296} stroke={INK} strokeWidth={1} strokeDasharray="6 4" />
      <text x={122} y={312} fontFamily={MONO} fontSize={10} letterSpacing="0.06em" fill={RED}>
        [YOU DENY]
      </text>
      <Message x1={M} x2={S} y={330} label="Deny" color={RED} />
      <Message x1={S} x2={N} y={356} label="Signed out and told why" color={RED} dashed />
    </svg>
  );
}

/** S-03: the switch goes on in ServX, and a dimension line says how long until every visitor sees it. */
export function SwitchTiming() {
  const t1 = { x: 36, y: 86 };
  const t2 = { x: 96, y: 86 };
  const app = { x: 408, y: 60, w: 140, h: 52 };
  const appMid = app.x + app.w / 2;
  return (
    <figure className="m-0">
      <svg viewBox="0 0 560 124" className="h-auto w-full" role="img" aria-label="Switch S1 opened in ServX; about 15 seconds later every visitor sees the maintenance screen.">
        <defs>
          <pattern id="hatch-red-s03" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="6" stroke={RED} strokeWidth="1.25" />
          </pattern>
        </defs>

        {/* Dimension line: extension lines, 45-degree ticks, value on a knockout */}
        <line x1={t1.x} y1={18} x2={t1.x} y2={t1.y - 10} stroke={LINE} strokeWidth={1} />
        <line x1={appMid} y1={18} x2={appMid} y2={app.y - 6} stroke={LINE} strokeWidth={1} />
        <line x1={t1.x} y1={26} x2={appMid} y2={26} stroke={INK} strokeWidth={1} />
        <line x1={t1.x - 5} y1={31} x2={t1.x + 5} y2={21} stroke={INK} strokeWidth={1.5} />
        <line x1={appMid - 5} y1={31} x2={appMid + 5} y2={21} stroke={INK} strokeWidth={1.5} />
        {/* Below sm these labels would be about 6px: the caption carries them there */}
        <rect x={(t1.x + appMid) / 2 - 52} y={16} width={104} height={20} fill="hsl(var(--card))" className="max-sm:hidden" />
        <text className="max-sm:hidden" x={(t1.x + appMid) / 2} y={30} textAnchor="middle" fontFamily={MONO} fontSize={12.5} fontWeight={600} fill={INK}>
          about 15 s
        </text>

        {/* S1, thrown open */}
        <line x1={t2.x} y1={t2.y} x2={app.x} y2={t2.y} stroke={LINE} strokeWidth={1.25} strokeDasharray="5 6" />
        <circle cx={t1.x} cy={t1.y} r={4.5} fill="hsl(var(--card))" stroke={INK} strokeWidth={1.75} />
        <circle cx={t2.x} cy={t2.y} r={4.5} fill="hsl(var(--card))" stroke={RED} strokeWidth={1.75} />
        <line
          x1={t1.x}
          y1={t1.y}
          x2={t2.x}
          y2={t2.y}
          stroke={RED}
          strokeWidth={3.5}
          strokeLinecap="square"
          style={{ transformBox: "view-box", transformOrigin: `${t1.x}px ${t1.y}px`, transform: "rotate(-38deg)" }}
        />
        <text className="max-sm:hidden" x={t2.x + 14} y={t1.y - 22} fontFamily={MONO} fontSize={11} fontWeight={600} letterSpacing="0.06em" fill={RED}>
          S1 OPEN
        </text>

        {/* Your app, showing the maintenance screen */}
        <rect x={app.x} y={app.y} width={app.w} height={app.h} fill="url(#hatch-red-s03)" stroke={INK} strokeWidth={1.25} />
        <rect className="max-sm:hidden" x={app.x + 14} y={app.y + 15} width={app.w - 28} height={22} fill="hsl(var(--card))" stroke={RED} strokeWidth={1} />
        <text className="max-sm:hidden" x={appMid} y={app.y + 30} textAnchor="middle" fontFamily={MONO} fontSize={10} fontWeight={600} letterSpacing="0.06em" fill={RED}>
          MAINTENANCE
        </text>
      </svg>
      {/* Phones: one step per line, in order, so no caption wraps */}
      <figcaption className="mt-1 grid gap-0.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-muted-foreground sm:flex sm:justify-between sm:gap-4">
        <span>You switch it on in ServX</span>
        <span className="font-semibold text-foreground sm:hidden">about 15 s</span>
        <span className="sm:text-right">Visitors see maintenance</span>
      </figcaption>
    </figure>
  );
}
