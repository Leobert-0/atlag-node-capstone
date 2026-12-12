import { useEffect, useState } from "react";
export const signedInMode = import.meta.env.VITE_OPERATOR_SESSION === "1";
export const apiBase = signedInMode ? "/v1/operator" : "/v1/demo";

export function useDemoRead(path, refreshMs = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
        if (signedInMode && response.status === 401 && !controller.signal.aborted) {
          window.dispatchEvent(new Event("operator-session-ended"));
        }
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        if (data.source !== "SIMULATED") throw new Error("Unexpected data source");
        if (!controller.signal.aborted) setResult({ path, attempt, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult({ path, attempt, failed: true, missing: error.message === "404" });
      } finally {
        if (refreshMs && !controller.signal.aborted) timer = setTimeout(load, refreshMs);
      }
    }
    load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, attempt, refreshMs]);
  const current = result?.path === path && result?.attempt === attempt ? result : null;
  return { ...current, retry: () => setAttempt(n => n + 1) };
}
