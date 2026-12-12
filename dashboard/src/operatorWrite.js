import { apiBase } from "./useDemoRead";

export async function operatorWrite(path, data) {
  const response = await fetch(apiBase + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (response.status === 401) window.dispatchEvent(new Event("operator-session-ended"));
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || "Could not save the change. Try again.");
  }
  return response.json();
}
