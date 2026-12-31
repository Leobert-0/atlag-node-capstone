import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Waves,
  LogOut,
  Grid2X2,
  ListChecks,
  History as HistoryIcon,
  SlidersHorizontal,
  FlaskConical,
  UserRound,
} from "lucide-react";
import { roles, sites, snapshots, project } from "./data";
import { Overview, Maintenance } from "./Overview";
import { Detail, focusDetailSection } from "./Detail";
import { History } from "./History";
import { DatabaseHistory } from "./DatabaseHistory";
import { DatabaseOperations } from "./DatabaseOperations";
import { OperatorSession, PasswordChange } from "./OperatorSession";
import { OperatorRegistry } from "./OperatorRegistry";
import { Simulator } from "./Simulator";
import { signedInMode } from "./useDemoRead";
import { PageTitle, Panel } from "./ui";
import "./style.css";

const icons = {
  Overview: Grid2X2,
  Maintenance: ListChecks,
  History: HistoryIcon,
  Administration: SlidersHorizontal,
};
const readHash = () => location.hash.slice(1) || "overview";
function Brand() {
  return (
    <div className="brand">
      <span className="brand-icon">
        <Waves size={24} />
      </span>
      <div>
        <strong>Drainage Monitor</strong>
        <small>Barangay Atlag</small>
      </div>
    </div>
  );
}
function RoleSelect({ role, change }) {
  return (
    <select
      aria-label="Preview role"
      value={role}
      onChange={(e) => change(e.target.value)}
    >
      {Object.keys(roles).map((r) => (
        <option key={r}>{r}</option>
      ))}
    </select>
  );
}
function SignIn({ enter }) {
  const [role, setRole] = useState("Officer");
  return (
    <main className="sign-page">
      <div className="sign-card">
        <FlaskConical size={21} />
        <p className="meta">Synthetic data · Sign-in preview</p>
        <h1>Drainage Condition Dashboard</h1>
        <p>Barangay Atlag, City of Malolos</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            enter(role);
          }}
        >
          <label>
            Preview role
            <RoleSelect role={role} change={setRole} />
          </label>
          <label>
            Username
            <input
              readOnly
              value={"demo." + role.toLowerCase()}
              autoComplete="off"
            />
          </label>
          <label>
            Password
            <input
              readOnly
              type="password"
              value="preview"
              autoComplete="off"
            />
          </label>
          <button className="primary">Sign in to demo</button>
        </form>
        <small>Uses a sample account. No credentials are sent.</small>
      </div>
    </main>
  );
}
function App({ operator, logout, signingOut, onPasswordChanged }) {
  const [previewRole, setRole] = useState(
    () => operator ? null : sessionStorage.getItem("preview-role") || "Officer",
  );
  const role = operator?.role ?? previewRole;
  const [route, setRoute] = useState(readHash);
  const previousRoute = useRef(route);
  const [snapshot, setSnapshot] = useState("High water");
  const [acks, setAcks] = useState({});
  const [returnTo, setReturnTo] = useState("");
  const all = useMemo(() => project(snapshot), [snapshot]);
  const rows = useMemo(
    () =>
      role === "Viewer"
        ? all.filter((s) => ["WARNING", "CRITICAL"].includes(s.latest.alert))
        : all,
    [all, role],
  );
  const now = snapshots[snapshot];
  useEffect(() => {
    const changed = () => setRoute(readHash());
    addEventListener("hashchange", changed);
    return () => removeEventListener("hashchange", changed);
  }, []);
  const allowed = roles[role] || [];
  const canSimulate = !operator || role === "Administrator";
  const database = Boolean(operator) || (import.meta.env.VITE_DEMO_OPERATIONS === "database" &&
    (role === "Officer" || role === "Maintenance"));
  const [page, dep, part, section] = route.split("/");
  const anchor = database ? section : part;
  const landing = allowed[0]?.toLowerCase() || "signin";
  const site = rows.find((s) => s.dep === dep);
  const detail = page === "detail" && (database || site) && role !== "Administrator";
  const visible =
    !operator && (role === "signed-out" || page === "signin")
      ? "signin"
      : detail
        ? operator && role === "Viewer" ? "history" : "detail"
        : (canSimulate && page === "simulator") || allowed.some((p) => p.toLowerCase() === page)
          ? page
          : landing;
  useEffect(() => {
    if (visible !== "detail") setReturnTo(visible);
    document.title =
      (visible === "detail"
        ? site?.name || "Node detail"
        : visible === "signin"
          ? "Sign in"
          : visible[0].toUpperCase() + visible.slice(1)) +
      " · Drainage Monitor";
    if (anchor && visible === "detail") {
      // DatabaseOperations focuses the section once the requested data arrives.
      if (!database) focusDetailSection(anchor);
    } else {
      if (previousRoute.current !== route)
        document.getElementById("main-content")?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
    previousRoute.current = route;
  }, [visible, route, database, anchor, site?.name]);
  function enter(r) {
    sessionStorage.setItem("preview-role", r);
    setRole(r);
    location.hash = roles[r][0].toLowerCase();
  }
  if (!operator && (role === "signed-out" || page === "signin"))
    return <SignIn enter={enter} />;
  const back = allowed.some((p) => p.toLowerCase() === returnTo)
    ? returnTo
    : landing;
  const ackKey = site ? site.dep + "/" + site.since : "";
  const databaseHistory = visible === "history" && (role === "Officer" || operator && role === "Viewer") &&
    (database || import.meta.env.VITE_DEMO_HISTORY === "database");
  return (
    <>
      <a
        className="skip"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.querySelector("main").focus();
        }}
      >
        Skip to content
      </a>
      <header>
        <div className="header-inner">
          <Brand />
          <nav aria-label="Main navigation">
            {allowed.map((p) => {
              const Icon = icons[p];
              const active =
                (visible === "detail" ? back : visible) === p.toLowerCase();
              return (
                <a
                  key={p}
                  aria-current={active ? "page" : undefined}
                  className={active ? "selected" : ""}
                  href={"#" + p.toLowerCase()}
                >
                  <Icon size={16} />
                  {p}
                </a>
              );
            })}
          </nav>
          <div className="account">
            <UserRound size={17} />
            {operator ? <PasswordChange user={operator} onChanged={onPasswordChanged} /> : <RoleSelect role={role} change={enter} />}
            <button
              title={operator ? "Sign out" : "Sign out of demo"}
              aria-label={operator ? "Sign out" : "Sign out of demo"}
              disabled={signingOut}
              onClick={operator ? logout : () => {
                sessionStorage.setItem("preview-role", "signed-out");
                setRole("signed-out");
                setAcks({});
                location.hash = "signin";
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>
      <main className="container" id="main-content" tabIndex="-1">
        <div className="demo-bar">
          <span>
            <FlaskConical size={15} /> {visible === "simulator" ? "Synthetic data · Local experiment" : databaseHistory ? "Synthetic data · Database history" : database ? "Synthetic data · Database monitoring" : "Synthetic data"}
          </span>
          {canSimulate && (visible === "simulator" ? <a href={"#" + landing}>Back to {allowed[0]}</a>
            : <a href="#simulator">Device simulator</a>)}
          {visible !== "simulator" && !database && !databaseHistory && <label>
            Demo snapshot{" "}
            <select
              value={snapshot}
              onChange={(e) => {
                setSnapshot(e.target.value);
                setAcks({});
              }}
            >
              {Object.keys(snapshots).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>}
        </div>
        {visible === "simulator" && <Simulator />}
        {database && ["overview", "maintenance", "detail"].includes(visible) &&
          <DatabaseOperations page={visible} role={role} node={dep} dep={part} anchor={anchor} back={back} />}
        {!database && visible === "overview" && (
          <Overview sites={rows} now={now} role={role} />
        )}
        {!database && visible === "maintenance" && <Maintenance sites={rows} now={now} canReview={role === "Officer"} />}
        {databaseHistory && <DatabaseHistory key={route}
          nodeFilter={operator && role === "Viewer" ? dep : ""}
          deploymentFilter={operator && role === "Viewer" ? part : ""} />}
        {visible === "history" && !databaseHistory && (
          <History
            deployments={
              snapshot === "Empty registry"
                ? []
                : [...all, ...sites.filter((s) => s.closed)]
            }
            now={now}
            role={role}
          />
        )}
        {!database && visible === "detail" && (
          <Detail
            key={site.dep + role + snapshot}
            site={site}
            role={role}
            now={now}
            back={back}
            ack={acks[ackKey]}
            onAck={(v) => setAcks({ ...acks, [ackKey]: v })}
          />
        )}
        {visible === "administration" && operator && <OperatorRegistry />}
        {visible === "administration" && !operator && (
          <>
            <PageTitle
              title="Administration"
              subtitle="Synthetic deployment registry · Read-only preview"
            />
            <Panel title="Registered deployments">
              {(snapshot === "Empty registry" ? [] : sites).map((s) => (
                <div className="event" key={s.dep}>
                  <strong>{s.name}</strong>
                  <span>
                    {s.samples[0].node_id} · {s.dep}
                  </span>
                  <small>{s.closed ? "Closed" : "Active simulation"}</small>
                </div>
              ))}
              {snapshot === "Empty registry" && (
                <p className="empty">No active deployment.</p>
              )}
            </Panel>
          </>
        )}
      </main>
      <footer>
        Barangay Atlag <span>·</span> Drainage monitoring prototype
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")).render(signedInMode
  ? <OperatorSession>{(operator, logout, signingOut, onPasswordChanged) =>
      <App key={operator.username} operator={operator} logout={logout} signingOut={signingOut}
        onPasswordChanged={onPasswordChanged} />}</OperatorSession>
  : <App />);
