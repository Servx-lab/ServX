import { useEffect } from "react";
import apiClient from "@/lib/apiClient";

/**
 * Starts the free-tier executor while the user is entering ServX. It is
 * deliberately fire-and-forget: a sleeping or unavailable executor must never
 * block the dashboard, and the job-create endpoint still performs its own wake.
 */
const KEY = "servx_executor_warmed_at";
const WARM_FOR_MS = 5 * 60_000;

const AttackPathsWarmup = () => {
  useEffect(() => {
    // Every reload used to send one, until the executor's host answered "too many requests"
    if (Date.now() - Number(localStorage.getItem(KEY)) < WARM_FOR_MS) return;
    localStorage.setItem(KEY, String(Date.now()));
    void apiClient.post("/attack-paths/warmup").catch(() => undefined);
  }, []);

  return null;
};

export default AttackPathsWarmup;
