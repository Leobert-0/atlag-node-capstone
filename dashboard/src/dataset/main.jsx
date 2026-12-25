import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Images, Users, FolderOutput, ChartColumn, LogOut, ScanLine } from "lucide-react";
import { OperatorSession, PasswordChange } from "../OperatorSession";
import { client } from "./api";
import { Library } from "./Library";
import { Import } from "./Import";
import { Reviewers, Release } from "./Management";
import { DatasetReport } from "./Report";
import "../style.css";
import "./style.css";

function Workspace({ user, logout, ending, changed }) {
  const admin = user.role === "Administrator";
  const api = useMemo(() => client(user.username), [user.username]);
  const [collection, setCollection] = useState("practice");
  const [page, setPage] = useState("Library");
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const seq = useRef(0);
  const notify = useCallback((message, error = false) => setNotice(message ? { message, error } : null), []);
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    notify("");
    try {
      const photos = await api(collection + "/photos");
      if (n === seq.current) {
        setRows(photos);
        return photos;
      }
    } catch (e) {
      if (n === seq.current) notify(e.message, true);
    }
  }, [api, collection, notify]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  const tabs = admin
    ? [
        ["Library", Images],
        ["Report", ChartColumn],
        ["Reviewers", Users],
        ["Export", FolderOutput],
      ]
    : [];
  function navigate(destination, source = collection) {
    notify("");
    if (source !== collection) {
      setRows(null);
      setCollection(source);
    } else if (["Export", "Report"].includes(destination) || page === "Reviewers") refresh();
    setPage(destination);
  }
  const actions = { api, notify, busy, setBusy };
  return (
    <div className="dataset">
      <header>
        <div className="header-inner">
          <div className="brand">
            <span className="brand-icon">
              <ScanLine size={23} />
            </span>
            <div>
              <strong>Photo labeling</strong>
              <small>Barangay Atlag</small>
            </div>
          </div>
          {!!tabs.length && (
            <nav>
              {tabs.map(([tab, Icon]) => (
                <button
                  key={tab}
                  disabled={busy}
                  aria-current={page === tab ? "page" : undefined}
                  onClick={() => navigate(tab, tab === "Export" ? "study" : collection)}
                >
                  <Icon size={17} />
                  {tab}
                </button>
              ))}
            </nav>
          )}
          <div className="account">
            <PasswordChange user={user} onChanged={changed} />
            <button onClick={logout} disabled={ending || busy} aria-label="Sign out">
              <LogOut size={19} />
            </button>
          </div>
        </div>
      </header>
      <main className="container stack">
        {page !== "Reviewers" && (
          <div className="row collection">
            <select
              aria-label="Collection"
              disabled={busy || page === "Import" || page === "Export"}
              value={collection}
              onChange={(e) => navigate(page, e.target.value)}
            >
              <option value="practice">Practice</option>
              <option value="study">Atlag study</option>
            </select>
            <small>
              {collection === "practice"
                ? "Practice photos stay out of study totals and exports."
                : "Authorized Atlag originals only. The target is 600 per class."}
            </small>
          </div>
        )}
        {notice && (
          <div role={notice.error ? "alert" : "status"} className="feedback">
            {notice.message}
            {notice.error && !busy && <button onClick={refresh}>Refresh</button>}
          </div>
        )}
        {page === "Reviewers" ? (
          <Reviewers {...actions} />
        ) : page === "Import" ? (
          <Import
            {...actions}
            collection={collection}
            done={async (n) => {
              navigate("Library");
              await refresh();
              if (n) notify(n + " imported.");
            }}
          />
        ) : !rows ? (
          !notice && <p role="status">Loading library…</p>
        ) : page === "Export" ? (
          <Release {...actions} rows={rows} />
        ) : page === "Report" ? (
          <DatasetReport key={collection} {...{ api, collection, rows, notify }} />
        ) : (
          <Library key={collection} {...actions} {...{ rows, collection, refresh, admin, setPage }} />
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <OperatorSession dataset>
    {(user, logout, ending, changed) => (
      <Workspace key={user.username} {...{ user, logout, ending, changed }} />
    )}
  </OperatorSession>,
);
