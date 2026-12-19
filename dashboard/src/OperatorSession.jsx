import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Waves } from "lucide-react";

export function PasswordChange({ user, onChanged }) {
  const dialog = useRef(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const current = fields.get("current");
    const replacement = fields.get("replacement");
    if (replacement !== fields.get("confirm")) return setError("The new passwords do not match.");
    if (current === replacement) return setError("Choose a different password.");
    setPending(true);
    setError("");
    try {
      const response = await fetch("/v1/operator/password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: current, new_password: replacement }),
      });
      if (response.status === 204) onChanged();
      else if (response.status === 401) window.dispatchEvent(new Event("operator-session-ended"));
      else if (response.status === 403) setError("Check your current password.");
      else if (response.status === 400) setError("Use at least 12 characters and at most 512 bytes.");
      else if (response.status === 429) setError("Too many attempts. Try again in one minute.");
      else setError("Could not change your password. Try again.");
    } catch { setError("Could not confirm the change. Sign in again to check."); }
    finally { setPending(false); }
  }
  return <>
    <button className="account-name" aria-haspopup="dialog" title="Change password"
      aria-label={`Change password for ${user.username} · ${user.role}`} onClick={() => dialog.current.showModal()}>
      <span>{user.username} · {user.role}</span><ChevronDown size={15} />
    </button>
    <dialog ref={dialog} className="sign-card password-dialog" aria-labelledby="password-title"
      onCancel={event => { if (pending) event.preventDefault(); }}
      onClose={() => { dialog.current?.querySelector("form").reset(); setError(""); }}>
      <h2 id="password-title">Change password</h2>
      <p>Changing your password signs you out on all devices.</p>
      <form onSubmit={submit}>
        <input type="hidden" name="username" autoComplete="username" value={user.username} />
        <label>Current password<input required name="current" type="password" autoComplete="current-password" /></label>
        <label>New password<input required minLength={12} name="replacement" type="password"
          autoComplete="new-password" aria-describedby="password-hint" /></label>
        <small id="password-hint">Use at least 12 characters.</small>
        <label>Confirm new password<input required minLength={12} name="confirm" type="password" autoComplete="new-password" /></label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={pending}>{pending ? "Saving…" : "Save password"}</button>
        <button type="button" disabled={pending} onClick={() => dialog.current.close()}>Cancel</button>
      </form>
    </dialog>
  </>;
}

function Login({ onLogin, notice, dataset }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/v1/operator/session", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(fields)) });
      if (response.ok) onLogin(await response.json());
      else setError(response.status === 401 ? "Check your username and password." :
        response.status === 429 ? "Too many attempts. Try again in one minute." : "Sign-in service unavailable. Try again.");
    } catch { setError("Sign-in service unavailable. Try again."); }
    finally { setBusy(false); }
  }
  return <main className="sign-page"><div className="sign-card">
    <Waves size={24} /><h1>{dataset ? "Photo labeling" : "Drainage Condition Dashboard"}</h1><p>Barangay Atlag, City of Malolos</p>
    <form onSubmit={submit}>
      <label>Username<input required name="username" autoComplete="username" autoCapitalize="none" maxLength={64} /></label>
      <label>Password<input required name="password" type="password" autoComplete="current-password" /></label>
      {(error || notice) && <p role="alert">{error || notice}</p>}
      <button disabled={busy} className="primary">{busy ? "Signing in…" : "Sign in"}</button>
    </form><small>{dataset ? "Private dataset · Use your reviewer or administrator account." : "Synthetic monitoring data"}</small>
  </div></main>;
}

export function OperatorSession({ children, dataset = false }) {
  const [user, setUser] = useState(undefined);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const access = useRef(null);
  const expire = useCallback(() => { setUser(null); setNotice("Your session ended. Sign in again."); }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/v1/operator/session", { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok && response.status !== 401) throw new Error();
      const restored = response.ok ? await response.json() : null;
      if (!controller.signal.aborted) { setNotice(""); setUser(restored); }
    }).catch(() => { if (!controller.signal.aborted) setNotice("Could not check your session."); });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(expire, Math.max(0, Date.parse(user.expires_at) - Date.now()));
    window.addEventListener("operator-session-ended", expire);
    const channel = new BroadcastChannel("operator-access");
    access.current = channel;
    channel.onmessage = expire;
    return () => {
      clearTimeout(timer);
      access.current = null;
      channel.close();
      window.removeEventListener("operator-session-ended", expire);
    };
  }, [user, expire]);
  function signedOut(message = "") {
    // Send on the existing channel so only other tabs handle the expiry.
    access.current?.postMessage("signed-out");
    setUser(null); setNotice(message); location.hash = "signin";
  }
  async function logout() {
    setBusy(true);
    try {
      const response = await fetch("/v1/operator/session", { method: "DELETE" });
      if (!response.ok) throw new Error();
      signedOut();
    } catch { setNotice("Could not sign out. Try again."); }
    finally { setBusy(false); }
  }
  if (user === undefined) return <main className="sign-page"><div className="sign-card">
    {notice ? <p role="alert">{notice} <button onClick={() => { setNotice(""); setAttempt(n => n + 1); }}>Retry</button></p>
      : <p role="status">Checking session…</p>}
  </div></main>;
  if (!user) return <Login dataset={dataset} notice={notice} onLogin={account => { setNotice(""); setUser(account); }} />;
  return <>{notice && <p role="alert">{notice}</p>}{children(user, logout, busy,
    () => signedOut("Password changed. Sign in with your new password."))}</>;
}
