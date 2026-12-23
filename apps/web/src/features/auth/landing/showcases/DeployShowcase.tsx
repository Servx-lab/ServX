import { useEffect, useRef, useState } from "react";
import { animate, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useStage } from "../stage/Stage";
import { sleep, useDemoRunning, useJolt } from "./demo";

type Status = "building" | "failed" | "live";
type Line = { text: string; tone?: "bad" | "good" };

const FAILS: Line[] = [
  { text: "Connecting to the Render API..." },
  { text: "Authenticated as servx-system" },
  { text: "Fetching build 4c1d07e..." },
  { text: "Error: DATABASE_URL is not set", tone: "bad" },
  { text: "BUILD FAILED: 4c1d07e was not deployed", tone: "bad" },
];
const WORKS: Line[] = [
  { text: "New push: add DATABASE_URL check" },
  { text: "Fetching build e9f8a2c..." },
  { text: "Installing, compiling, uploading..." },
  { text: "BUILD SUCCESS: e9f8a2c is live", tone: "good" },
];

const BADGE = {
  building: { icon: Loader2, label: "Building", className: "bg-amber-50 text-amber-800 border-amber-200" },
  failed: { icon: XCircle, label: "Failed", className: "bg-red-50 text-red-700 border-red-200" },
  live: { icon: CheckCircle2, label: "Live", className: "bg-green-50 text-green-800 border-green-200" },
};

function Badge({ status }: { status: Status }) {
  const { icon: Icon, label, className } = BADGE[status];
  return (
    <span className={cn("inline-flex w-24 items-center justify-center gap-1.5 rounded-full border py-1 text-xs font-semibold", className)}>
      <Icon className={cn("h-3.5 w-3.5", status === "building" && "animate-spin")} />
      {label}
    </span>
  );
}

/** The deployment log from the original landing, played through: one build fails, the next one flies. */
export function DeployShowcase() {
  const running = useDemoRunning();
  const jolt = useJolt();
  const stage = useStage();
  const reduced = useReducedMotion();
  const [lines, setLines] = useState<Line[]>([...FAILS, ...WORKS]);
  const [second, setSecond] = useState<Status | null>("live");
  const [first, setFirst] = useState<Status>("failed");
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fly = (slide: number) => [1, 2].forEach((group) => stage.setGroup("rocket", group, { slide }));
    const pad = () => {
      stage.set("rocket", { heat: 0, heal: 0, shatter: 0, shake: 0, particles: 0 });
      stage.setGroup("rocket", 2, { on: 0 });
      stage.setGroup("rocket", 3, { slide: 0 });
      fly(0);
    };
    pad();
    if (!running) return;
    const stop = new AbortController();
    const wait = (ms: number) => sleep(ms, stop.signal);
    let launch: { stop: () => void } | undefined;
    const say = async (all: Line[], ms: number) => {
      for (const line of all) {
        setLines((was) => [...was, line]);
        await wait(ms);
      }
    };
    const play = async () => {
      for (;;) {
        pad();
        setLines([]);
        setFirst("building");
        setSecond(null);
        await wait(900);
        await say(FAILS.slice(0, 3), 900);
        // The build breaks, and so does the rocket
        setFirst("failed");
        stage.set("rocket", { heat: 1, shatter: 0.09, shake: 0.6 });
        jolt();
        await say(FAILS.slice(3), 1100);
        await wait(1600);
        setSecond("building");
        stage.set("rocket", { heal: 1, shatter: 0, shake: 0 });
        await say(WORKS.slice(0, 3), 1000);
        stage.set("rocket", { heat: 0 });
        await wait(500);
        // Engines first, then the arms let go
        stage.setGroup("rocket", 2, { on: 1 });
        stage.set("rocket", { shake: 0.35 });
        await wait(900);
        setSecond("live");
        await say(WORKS.slice(3), 100);
        stage.set("rocket", { shake: 0.08 });
        if (!reduced) launch = animate(0, 4.4, { duration: 3.2, ease: [0.6, 0, 0.9, 0.5], onUpdate: fly });
        await wait(6200);
      }
    };
    play().catch(() => {});
    return () => {
      stop.abort();
      launch?.stop();
      pad();
    };
  }, [running, stage, jolt, reduced]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [lines]);

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-gray-200 bg-slate-50 p-6 shadow-lg">
      <div className="mb-4 flex items-center gap-2">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-3 w-3 rounded-full bg-gray-300" />
        ))}
        <span className="ml-3 text-sm font-semibold text-gray-900">orders-api</span>
        <span className="text-sm text-gray-600">Render, production</span>
      </div>
      <div className="mb-4 h-[122px] overflow-hidden rounded-xl border border-gray-200 bg-white">
        {[
          second && { id: "e9f8a2c", note: "add DATABASE_URL check", status: second },
          { id: "4c1d07e", note: "move orders to the new database", status: first },
        ].map(
          (d) =>
            d && (
              <motion.div
                key={d.id}
                layout
                initial={{ opacity: 0, y: -16 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex h-[60px] items-center gap-4 border-b border-gray-100 px-5 text-sm last:border-0"
              >
                <span className="font-mono text-gray-600">{d.id}</span>
                <span className="flex-1 font-medium text-gray-900">{d.note}</span>
                <Badge status={d.status} />
              </motion.div>
            ),
        )}
      </div>
      <div ref={log} className="flex flex-1 flex-col gap-2 overflow-hidden rounded-xl border border-gray-200 bg-white p-5 font-mono text-[13px]">
        {lines.map(({ text, tone }) => (
          <motion.div
            key={text}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            className={cn(
              "shrink-0",
              !tone && "text-gray-700",
              tone === "bad" && "rounded border-l-2 border-red-500 bg-red-50 px-3 py-1.5 font-semibold text-red-700",
              tone === "good" && "rounded border-l-2 border-green-500 bg-green-50 px-3 py-1.5 font-semibold text-green-800",
            )}
          >
            {!tone && <span className="mr-2 text-blue-600">→</span>}
            {text}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
