export function client(username) {
  return async (path, method = "GET", data, file) => {
    const headers = { "X-Reviewer": username };
    if (file) {
      headers["Content-Type"] = "application/octet-stream";
      headers["X-Capture"] = encodeURIComponent(JSON.stringify(data));
    } else if (data) headers["Content-Type"] = "application/json";
    const result = await fetch("/v1/operator/" + path, {
      method,
      headers,
      body: file || JSON.stringify(data),
      cache: "no-store",
    });
    if (result.status === 401) window.dispatchEvent(new Event("operator-session-ended"));
    const body = result.headers.get("Content-Type")?.includes("application/json")
      ? await result.json()
      : null;
    if (!result.ok) throw new Error(body?.error || "Request failed. Check your access and try again.");
    return body;
  };
}

export const names = {
  CLEAR: "Clear",
  PARTIAL: "Partially blocked",
  SEVERE: "Severely blocked",
  UNASSESSABLE: "Unassessable",
};
export const codes = Object.keys(names);
export const time = (date) =>
  new Date(date).toLocaleString("en-PH", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Manila",
  }) + " PHT";
