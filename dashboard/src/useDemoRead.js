import { useEffect, useState } from "react";
export const signedInMode = import.meta.env.VITE_OPERATOR_SESSION === "1";
export const apiBase = signedInMode ? "/v1/operator" : "/v1/demo";

export function useDemoRead(path, refreshMs = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!path) return;
    let active, timer;
    async function load() {
      if (active || (refreshMs && document.hidden)) return;
      clearTimeout(timer);
      const controller = new AbortController();
      active = controller;
      // Bound both the response and its body so a stalled read cannot stop polling.
      const deadline = refreshMs ? setTimeout(() => controller.abort(), 10_000) : undefined;
      let status;
      const requestedAt = Date.now();
      try {
        const response = await fetch(path, { signal: controller.signal, cache: "no-store" });
        if (active !== controller) return;
        status = response.status;
        if (signedInMode && status === 401) {
          window.dispatchEvent(new Event("operator-session-ended"));
        }
        if (!response.ok) throw new Error(String(status));
        const data = await response.json();
        if (data.source !== "SIMULATED") throw new Error("Unexpected data source");
        if (active === controller) setResult({ path, attempt, data, requestedAt });
      } catch (error) {
        if (active !== controller) return;
        // Keep a mounted detail form through temporary failures only. Denied or
        // missing deployments must drop the previous snapshot immediately.
        const temporary = refreshMs && (!status || status >= 500 || controller.signal.aborted ||
          (status === 200 && error instanceof TypeError));
        setResult(previous => ({ path, attempt, failed: true, missing: status === 404,
          data: temporary && previous?.path === path ? previous.data : undefined }));
      } finally {
        clearTimeout(deadline);
        if (active === controller) {
          active = null;
          if (refreshMs) timer = setTimeout(load, refreshMs);
        }
      }
    }
    function stop() {
      clearTimeout(timer);
      active?.abort();
      active = null;
    }
    function visibilityChanged() {
      if (!document.hidden) return load();
      stop();
      // A background tab can outlive both the freshness window and access.
      setResult(previous => previous && { ...previous, paused: true });
    }
    if (refreshMs) {
      document.addEventListener("visibilitychange", visibilityChanged);
      window.addEventListener("online", load);
    }
    load();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.removeEventListener("online", load);
    };
  }, [path, attempt, refreshMs]);
  const retry = () => setAttempt(n => n + 1);
  if (!result || result.path !== path) return { retry };
  const retrying = result.attempt !== attempt;
  if (retrying && !(refreshMs && result.failed)) return { retry };
  return { ...result, retrying, retry };
}
