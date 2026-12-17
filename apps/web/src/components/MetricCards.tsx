import { motion } from "framer-motion";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { useExposureSummary } from "@/features/exposure/hooks";

const SEVERITIES = [
  { key: "CRITICAL", label: "Critical", color: "text-destructive" },
  { key: "HIGH", label: "High", color: "text-orange-500" },
  { key: "MEDIUM", label: "Medium", color: "text-amber-500" },
  { key: "LOW", label: "Low", color: "text-emerald-500" },
  { key: "INFO", label: "Info", color: "text-primary" },
] as const;

const MetricCard = ({ value, label, color, delay }: { value: number | string; label: string; color: string; delay: number }) => (
  <motion.div
    className="glass-card px-5 py-4 grid grid-cols-[4rem_1fr] items-baseline gap-2 bg-white border-gray-200 shadow-sm"
    initial={{ opacity: 0, x: 20 }}
    animate={{ opacity: 1, x: 0 }}
    transition={{ duration: 0.5, delay }}
  >
    <span className={`text-cyber-stat text-2xl ${color}`}>{value}</span>
    <span className="text-muted-foreground text-sm font-medium">{label}</span>
  </motion.div>
);

const MetricCards = () => {
  const { data: summary, isError } = useExposureSummary();
  const notScanned = summary?.assets.total === 0;
  const data = notScanned ? undefined : summary;

  return (
    <div className="flex flex-col gap-10 w-72 pt-10">
      <div>
        <div className="flex items-center gap-2 mb-4 ml-1">
          <AlertCircle className="w-4 h-4 text-destructive" />
          <span className="text-sm font-semibold text-foreground tracking-wide">
            Open Findings ({data ? data.openFindings.total : "–"})
          </span>
        </div>
        <div className="flex flex-col gap-4">
          {SEVERITIES.map(({ key, label, color }, i) => (
            <MetricCard
              key={key}
              value={data ? data.openFindings.bySeverity[key] ?? 0 : "–"}
              label={label}
              color={color}
              delay={0.4 + i * 0.1}
            />
          ))}
        </div>
      </div>

      <div>
        <div className="flex items-center gap-2 mb-4 ml-1">
          <CheckCircle2 className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-foreground tracking-wide">Resolved Findings</span>
        </div>
        <MetricCard value={data ? data.resolvedFindings : "–"} label="Resolved" color="text-primary" delay={0.9} />
      </div>

      <p className="ml-1 text-sm text-gray-500">
        {isError ? "Could not load your findings. " : notScanned ? "Nothing scanned yet. " : data?.openFindings.total === 0 ? "No open findings. " : ""}
        <Link to="/exposure" className="font-medium text-blue-600 hover:underline">
          Open Exposure Analysis
        </Link>
      </p>
    </div>
  );
};

export default MetricCards;
