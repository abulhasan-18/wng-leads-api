"use client";

import { useCallback, useEffect, useState } from "react";
import {
  LEAD_SOURCES,
  LEAD_STATUSES,
  Lead,
  LeadSource,
  LeadStatus,
} from "@/lib/types";
import { VALID_STATUS_TRANSITIONS } from "@/lib/status";

type TabId = "directory" | "create" | "reference";

interface ApiResponsePreview {
  status: number;
  method: "GET" | "POST" | "PATCH";
  endpoint: string;
  requestBody?: unknown;
  body: unknown;
}

const PRESETS = [
  {
    label: "GTA Website Buyer",
    data: {
      name: "Priya Sharma",
      phone: "(905) 555-0144",
      email: "priya.sharma@example.com",
      source: "website" as LeadSource,
      budget: "850000",
      looking_for: "3-bed detached in Brampton",
      notes: "Requested weekend showing",
    },
  },
  {
    label: "Messy Phone Format",
    data: {
      name: "Marcus Bell",
      phone: "1.647.555.0182",
      email: "",
      source: "instagram" as LeadSource,
      budget: "1200000",
      looking_for: "Townhouse in Mississauga",
      notes: "DM'd from listing reel",
    },
  },
  {
    label: "Invalid Input Test",
    data: {
      name: "Test Invalid",
      phone: "+44 20 7946 0958",
      email: "bad-email",
      source: "website" as LeadSource,
      budget: "-500",
      looking_for: "",
      notes: "",
    },
  },
];

const FUNNEL_STAGES: readonly LeadStatus[] = ["new", "contacted", "qualified"];

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatCad(amount: number | null) {
  if (amount === null) return "Budget unspecified";
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
  }).format(amount);
}

function buildCurlCommand(
  baseUrl: string,
  preview: ApiResponsePreview,
  apiKey: string
): string {
  const key = apiKey.trim() || "YOUR_API_KEY";
  const url = `${baseUrl}${preview.endpoint}`;
  if (preview.method === "GET") {
    return `curl "${url}" \\\n  -H "x-api-key: ${key}"`;
  }
  const jsonBody = JSON.stringify(preview.requestBody ?? {});
  return `curl -X ${preview.method} "${url}" \\\n  -H "Content-Type: application/json" \\\n  -H "x-api-key: ${key}" \\\n  -d '${jsonBody}'`;
}

export default function LeadsConsole() {
  const [health, setHealth] = useState<"checking" | "ok" | "error">("checking");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [baseUrl, setBaseUrl] = useState("https://wng-leads-api.vercel.app");
  const [copiedTarget, setCopiedTarget] = useState<string | null>(null);

  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("directory");

  // Directory state
  const [leads, setLeads] = useState<Lead[]>([]);
  const [hasFetchedOnce, setHasFetchedOnce] = useState(false);
  const [totalLeads, setTotalLeads] = useState<number | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [filterStatus, setFilterStatus] = useState<string>("");
  const [filterSource, setFilterSource] = useState<string>("");
  const [loadingList, setLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Selected lead & update state
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [patchStatus, setPatchStatus] = useState<LeadStatus>("contacted");
  const [patchNote, setPatchNote] = useState("");
  const [patching, setPatching] = useState(false);
  const [patchFeedback, setPatchFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  // Create form state
  const [form, setForm] = useState(PRESETS[0].data);
  const [creating, setCreating] = useState(false);

  // Shared live response console
  const [lastResponse, setLastResponse] = useState<ApiResponsePreview | null>(
    null
  );
  const [inspectorExpanded, setInspectorExpanded] = useState(true);

  useEffect(() => {
    setBaseUrl(window.location.origin);
    const start = performance.now();
    fetch("/api/health")
      .then((r) => {
        setLatencyMs(Math.round(performance.now() - start));
        setHealth(r.ok ? "ok" : "error");
      })
      .catch(() => setHealth("error"));
  }, []);

  function copyWithFeedback(id: string, text: string) {
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedTarget(id);
      setTimeout(() => setCopiedTarget((curr) => (curr === id ? null : curr)), 1800);
    });
  }

  const fetchLeads = useCallback(
    async (
      cursor?: string | null,
      append = false,
      overrideStatus?: string
    ) => {
      if (!apiKey.trim()) {
        setListError("Enter your x-api-key above to query live leads.");
        return;
      }
      setLoadingList(true);
      setListError(null);

      const effectiveStatus =
        overrideStatus !== undefined ? overrideStatus : filterStatus;

      try {
        const params = new URLSearchParams({ limit: "10" });
        if (effectiveStatus) params.set("status", effectiveStatus);
        if (filterSource) params.set("source", filterSource);
        if (cursor) params.set("cursor", cursor);

        const endpoint = `/api/leads?${params.toString()}`;
        const res = await fetch(endpoint, {
          headers: { "x-api-key": apiKey.trim() },
        });
        const json = await res.json();
        setLastResponse({
          status: res.status,
          method: "GET",
          endpoint,
          body: json,
        });

        if (!res.ok) {
          setListError(json?.error?.message ?? "Failed to fetch leads.");
          if (!append) setLeads([]);
          return;
        }

        const incoming: Lead[] = json.data ?? [];
        setHasFetchedOnce(true);
        setLeads((prev) => (append ? [...prev, ...incoming] : incoming));
        setTotalLeads(json.pagination?.total ?? incoming.length);
        setNextCursor(json.pagination?.next_cursor ?? null);
        setHasMore(Boolean(json.pagination?.has_more));

        if (!append) {
          setSelectedLead((curr) =>
            curr
              ? incoming.find((l) => l.id === curr.id) ?? incoming[0] ?? null
              : incoming[0] ?? null
          );
        }
      } catch {
        setListError("Network error while fetching leads.");
      } finally {
        setLoadingList(false);
      }
    },
    [apiKey, filterSource, filterStatus]
  );

  useEffect(() => {
    if (selectedLead) {
      const nextValid = VALID_STATUS_TRANSITIONS[selectedLead.status][0];
      setPatchStatus(nextValid ?? selectedLead.status);
      setPatchFeedback(null);
    }
  }, [selectedLead?.id, selectedLead?.status]);

  function handlePipelinePillClick(nextStatus: string) {
    setFilterStatus(nextStatus);
    if (apiKey.trim()) {
      fetchLeads(null, false, nextStatus);
    }
  }

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name,
        phone: form.phone,
        source: form.source,
      };
      if (form.email.trim()) payload.email = form.email;
      if (form.budget.trim()) payload.budget = Number(form.budget) || form.budget;
      if (form.looking_for.trim()) payload.looking_for = form.looking_for;
      if (form.notes.trim()) payload.notes = form.notes;

      const res = await fetch("/api/leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey.trim() ? { "x-api-key": apiKey.trim() } : {}),
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      setLastResponse({
        status: res.status,
        method: "POST",
        endpoint: "/api/leads",
        requestBody: payload,
        body: json,
      });
      setInspectorExpanded(true);

      if (res.ok && json.data) {
        setSelectedLead(json.data);
        setLeads((prev) => [json.data, ...prev]);
        setTotalLeads((t) => (t !== null ? t + 1 : 1));
        setHasFetchedOnce(true);
      }
    } finally {
      setCreating(false);
    }
  }

  async function handlePatchLead(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLead) return;
    setPatching(true);
    setPatchFeedback(null);
    try {
      const payload: Record<string, string> = {};
      if (patchStatus !== selectedLead.status) payload.status = patchStatus;
      if (patchNote.trim()) payload.note = patchNote.trim();

      const endpoint = `/api/leads/${selectedLead.id}`;
      const res = await fetch(endpoint, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey.trim() ? { "x-api-key": apiKey.trim() } : {}),
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      setLastResponse({
        status: res.status,
        method: "PATCH",
        endpoint,
        requestBody: payload,
        body: json,
      });

      if (res.ok && json.data) {
        setSelectedLead(json.data);
        setLeads((prev) =>
          prev.map((item) => (item.id === json.data.id ? json.data : item))
        );
        setPatchNote("");
        setPatchFeedback({
          kind: "ok",
          text: `Saved (${json.data.status}${payload.note ? " + note appended" : ""}).`,
        });
      } else {
        setPatchFeedback({
          kind: "err",
          text: `${res.status} ${json?.error?.code ?? "ERROR"}: ${json?.error?.message ?? "Update failed."}`,
        });
      }
    } finally {
      setPatching(false);
    }
  }

  function renderFunnelStepper(current: LeadStatus) {
    const stageIdx = FUNNEL_STAGES.indexOf(current);
    const isClosed = current === "closed_won" || current === "closed_lost";
    return (
      <div className="stepper" aria-label="Lead progression funnel">
        {FUNNEL_STAGES.map((stage, i) => {
          const isCurrent = current === stage;
          const isDone = isClosed || (stageIdx !== -1 && i < stageIdx);
          return (
            <div
              key={stage}
              className={`step-node ${isCurrent ? "current" : isDone ? "done" : ""}`}
            >
              {stage}
            </div>
          );
        })}
        <div
          className={`step-node ${
            current === "closed_won"
              ? "done"
              : current === "closed_lost"
                ? "lost"
                : ""
          }`}
        >
          {current === "closed_lost" ? "closed_lost" : "closed_won"}
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      {/* Hero */}
      <header className="hero">
        <div className="hero-top">
          <span className="brand-pill">White &amp; Gold • GTA Leads API</span>
          <div className="hero-actions">
            <button
              type="button"
              className="copy-url-btn"
              onClick={() => copyWithFeedback("base-url", baseUrl)}
            >
              {copiedTarget === "base-url"
                ? "Copied Base URL!"
                : "Copy Base URL"}
            </button>
            <span className="health-pill" aria-live="polite">
              <span
                className={`dot ${
                  health === "ok" ? "ok" : health === "error" ? "err" : ""
                }`}
              />
              {health === "checking" && "Checking service..."}
              {health === "ok" &&
                `API Operational${latencyMs !== null ? ` • ${latencyMs}ms` : ""}`}
              {health === "error" && "Health check failed"}
            </span>
          </div>
        </div>

        <h1>GTA Real Estate Leads API</h1>
        <p>
          Centralized REST API for capturing, normalizing, deduplicating, and
          tracking real estate buyer leads across website forms, social ads,
          phone calls, and referrals.
        </p>

        <div className="hero-stats">
          <div className="stat-card">
            <div className="stat-label">Endpoints</div>
            <div className="stat-value">4 Core REST Routes</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Phone Format</div>
            <div className="stat-value">Canadian E.164 (+1)</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Deduplication</div>
            <div className="stat-value">Phone &amp; Email (409)</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Pagination</div>
            <div className="stat-value">Keyset Cursor + Page</div>
          </div>
        </div>
      </header>

      {/* API Key Auth Bar */}
      <section className="card auth-bar section-gap" aria-label="API Key Authentication">
        <div className="auth-bar-left">
          <div className="auth-title-row">
            <span className="auth-title">
              Authentication (<code className="mono">x-api-key</code>)
            </span>
            {apiKey.trim().length > 0 && (
              <span className="key-ready-pill">Key Ready</span>
            )}
          </div>
          <span className="auth-sub">
            Keys stay strictly in browser memory and are never stored in source code.
          </span>
        </div>
        <div className="auth-input-group">
          <input
            type={showKey ? "text" : "password"}
            className="input mono"
            placeholder="Paste x-api-key to test live endpoints..."
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            aria-label="x-api-key"
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowKey((s) => !s)}
          >
            {showKey ? "Hide" : "Show"}
          </button>
          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={() => {
              setActiveTab("directory");
              fetchLeads(null, false);
            }}
          >
            Load Leads
          </button>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="section-gap tabs-row">
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "directory"}
            className={`tab-btn ${activeTab === "directory" ? "active" : ""}`}
            onClick={() => setActiveTab("directory")}
          >
            Leads Directory &amp; Updates
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "create"}
            className={`tab-btn ${activeTab === "create" ? "active" : ""}`}
            onClick={() => setActiveTab("create")}
          >
            Create Lead Playground
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "reference"}
            className={`tab-btn ${activeTab === "reference" ? "active" : ""}`}
            onClick={() => setActiveTab("reference")}
          >
            API Reference &amp; Rules
          </button>
        </div>

        {totalLeads !== null && (
          <span className="auth-sub">
            Total matching leads: <strong>{totalLeads}</strong>
          </span>
        )}
      </div>

      {/* Tab 1: Directory & Manage */}
      {activeTab === "directory" && (
        <div className="workspace-grid section-gap">
          <section className="card">
            <div className="filter-pills" role="group" aria-label="Quick status filters">
              <button
                type="button"
                className={`filter-pill ${filterStatus === "" ? "active" : ""}`}
                onClick={() => handlePipelinePillClick("")}
              >
                All
              </button>
              {LEAD_STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`filter-pill ${filterStatus === s ? "active" : ""}`}
                  onClick={() => handlePipelinePillClick(s)}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="toolbar">
              <div className="toolbar-filters">
                <select
                  className="select"
                  value={filterSource}
                  onChange={(e) => setFilterSource(e.target.value)}
                  aria-label="Filter by source"
                >
                  <option value="">All sources</option>
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => fetchLeads(null, false)}
                disabled={loadingList}
              >
                {loadingList ? "Loading..." : "Fetch Leads"}
              </button>
            </div>

            {listError && <div className="alert alert-warn">{listError}</div>}

            {!listError && leads.length === 0 && (
              <div className="empty-state">
                {!hasFetchedOnce ? (
                  <span>
                    Enter your <code className="mono">x-api-key</code> and click{" "}
                    <strong>Fetch Leads</strong> to browse live leads.
                  </span>
                ) : (
                  <>
                    <span>No leads match the current filters yet.</span>
                    <button
                      type="button"
                      className="btn btn-gold btn-sm"
                      onClick={() => {
                        setForm(PRESETS[0].data);
                        setActiveTab("create");
                      }}
                    >
                      + Create a Lead
                    </button>
                  </>
                )}
              </div>
            )}

            <div className="lead-list">
              {leads.map((lead) => (
                <button
                  key={lead.id}
                  type="button"
                  className={`lead-item ${
                    selectedLead?.id === lead.id ? "selected" : ""
                  }`}
                  onClick={() => setSelectedLead(lead)}
                >
                  <div className="lead-item-top">
                    <span className="lead-name">{lead.name}</span>
                    <span className={`badge badge-${lead.status}`}>
                      {lead.status}
                    </span>
                  </div>
                  <div className="lead-meta">
                    <span className="mono">{lead.phone}</span>
                    <span className={`source-tag source-${lead.source}`}>
                      {lead.source}
                    </span>
                    <span className="budget-text">{formatCad(lead.budget)}</span>
                    <span>{lead.notes.length} note(s)</span>
                  </div>
                </button>
              ))}
            </div>

            {hasMore && nextCursor && (
              <div style={{ marginTop: 14, textAlign: "center" }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={loadingList}
                  onClick={() => fetchLeads(nextCursor, true)}
                >
                  {loadingList ? "Loading..." : "Load Next Page (Cursor)"}
                </button>
              </div>
            )}
          </section>

          {/* Right Panel: Selected Lead Detail & PATCH */}
          <section className="card">
            {!selectedLead ? (
              <div className="empty-state">
                <span>
                  Select a lead from the directory to inspect details, view note
                  history, or update status via{" "}
                  <code className="mono">PATCH /api/leads/:id</code>.
                </span>
              </div>
            ) : (
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: 12,
                    marginBottom: 8,
                  }}
                >
                  <div>
                    <h2 style={{ margin: 0, fontSize: "1.15rem" }}>
                      {selectedLead.name}
                    </h2>
                    <div className="auth-sub mono" style={{ fontSize: "0.78rem" }}>
                      {selectedLead.id}
                    </div>
                  </div>
                  <span className={`badge badge-${selectedLead.status}`}>
                    {selectedLead.status}
                  </span>
                </div>

                {renderFunnelStepper(selectedLead.status)}

                <div className="lead-meta" style={{ marginBottom: 14 }}>
                  <span className="mono">{selectedLead.phone}</span>
                  <span>{selectedLead.email ?? "No email"}</span>
                  <span className={`source-tag source-${selectedLead.source}`}>
                    {selectedLead.source}
                  </span>
                  <span className="budget-text">
                    {formatCad(selectedLead.budget)}
                  </span>
                </div>

                {selectedLead.looking_for && (
                  <p style={{ fontSize: "0.88rem", margin: "0 0 14px" }}>
                    <strong>Looking for:</strong> {selectedLead.looking_for}
                  </p>
                )}

                <form
                  onSubmit={handlePatchLead}
                  className="form-grid"
                  style={{ marginBottom: 16 }}
                >
                  <div>
                    <label className="label" htmlFor="patch-status">
                      Update Status
                    </label>
                    <select
                      id="patch-status"
                      className="select"
                      value={patchStatus}
                      onChange={(e) => setPatchStatus(e.target.value as LeadStatus)}
                    >
                      {LEAD_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                          {s === selectedLead.status ? " (current)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="label" htmlFor="patch-allowed">
                      Allowed Next States
                    </label>
                    <div
                      id="patch-allowed"
                      className="auth-sub"
                      style={{ paddingTop: 9 }}
                    >
                      {VALID_STATUS_TRANSITIONS[selectedLead.status].length > 0
                        ? VALID_STATUS_TRANSITIONS[selectedLead.status].join(", ")
                        : "Terminal (closed_won)"}
                    </div>
                  </div>

                  <div className="span-2">
                    <label className="label" htmlFor="patch-note">
                      Append Agent Note
                    </label>
                    <textarea
                      id="patch-note"
                      className="textarea"
                      placeholder="e.g., Left voicemail, scheduled Saturday 2pm showing..."
                      value={patchNote}
                      onChange={(e) => setPatchNote(e.target.value)}
                    />
                  </div>

                  <div className="span-2">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={patching}
                    >
                      {patching ? "Updating..." : "Send PATCH /api/leads/:id"}
                    </button>
                    {patchFeedback && (
                      <div className={`inline-feedback ${patchFeedback.kind}`}>
                        {patchFeedback.text}
                      </div>
                    )}
                  </div>
                </form>

                <div>
                  <span className="label">
                    Note History ({selectedLead.notes.length})
                  </span>
                  {selectedLead.notes.length === 0 ? (
                    <div className="auth-sub">No notes recorded yet.</div>
                  ) : (
                    <div className="notes-timeline">
                      {selectedLead.notes.map((n) => (
                        <div key={n.id} className="note-box">
                          <div>{n.content}</div>
                          <div className="note-time">{formatDate(n.created_at)}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 2: Create Lead Playground */}
      {activeTab === "create" && (
        <div className="workspace-grid section-gap">
          <section className="card">
            <h2 style={{ margin: "0 0 6px", fontSize: "1.1rem" }}>
              Create Lead (<code className="mono">POST /api/leads</code>)
            </h2>
            <p className="auth-sub" style={{ margin: "0 0 12px" }}>
              Test messy Canadian phone formatting, deduplication (409), and
              validation errors (400).
            </p>

            <div className="presets">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setForm(preset.data)}
                >
                  Preset: {preset.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreateLead} className="form-grid">
              <div>
                <label className="label" htmlFor="lead-name">
                  Full Name <span className="req">*</span>
                </label>
                <input
                  id="lead-name"
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="label" htmlFor="lead-phone">
                  Canadian Phone <span className="req">*</span>
                </label>
                <input
                  id="lead-phone"
                  className="input mono"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  required
                />
              </div>

              <div>
                <label className="label" htmlFor="lead-source">
                  Source <span className="req">*</span>
                </label>
                <select
                  id="lead-source"
                  className="select"
                  value={form.source}
                  onChange={(e) =>
                    setForm({ ...form, source: e.target.value as LeadSource })
                  }
                >
                  {LEAD_SOURCES.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label" htmlFor="lead-email">
                  Email
                </label>
                <input
                  id="lead-email"
                  className="input"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div>
                <label className="label" htmlFor="lead-budget">
                  Budget (CAD)
                </label>
                <input
                  id="lead-budget"
                  className="input mono"
                  value={form.budget}
                  onChange={(e) => setForm({ ...form, budget: e.target.value })}
                />
              </div>

              <div>
                <label className="label" htmlFor="lead-looking">
                  Looking For
                </label>
                <input
                  id="lead-looking"
                  className="input"
                  value={form.looking_for}
                  onChange={(e) =>
                    setForm({ ...form, looking_for: e.target.value })
                  }
                />
              </div>

              <div className="span-2">
                <label className="label" htmlFor="lead-notes">
                  Initial Note
                </label>
                <textarea
                  id="lead-notes"
                  className="textarea"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>

              <div className="span-2">
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={creating}
                >
                  {creating ? "Submitting..." : "Send POST /api/leads"}
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="inspector-head">
              <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
                Live Response Inspector
              </h2>
              {lastResponse && (
                <div className="inspector-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      copyWithFeedback(
                        "curl",
                        buildCurlCommand(baseUrl, lastResponse, apiKey)
                      )
                    }
                  >
                    {copiedTarget === "curl" ? "Copied cURL!" : "Copy cURL"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      copyWithFeedback(
                        "json",
                        JSON.stringify(lastResponse.body, null, 2)
                      )
                    }
                  >
                    {copiedTarget === "json" ? "Copied JSON!" : "Copy JSON"}
                  </button>
                </div>
              )}
            </div>
            {!lastResponse ? (
              <div className="empty-state">
                <span>
                  Submit a request on the left to inspect the exact HTTP status
                  code and JSON payload returned by the API.
                </span>
              </div>
            ) : (
              <div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  <code className="mono" style={{ fontSize: "0.82rem" }}>
                    {lastResponse.method} {lastResponse.endpoint}
                  </code>
                  <span
                    className={`http-badge ${
                      lastResponse.status < 300 ? "http-2xx" : "http-4xx"
                    }`}
                  >
                    HTTP {lastResponse.status}
                  </span>
                </div>
                <pre className="code-panel">
                  {JSON.stringify(lastResponse.body, null, 2)}
                </pre>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: API Reference */}
      {activeTab === "reference" && (
        <section className="card section-gap">
          <h2 style={{ margin: "0 0 14px", fontSize: "1.15rem" }}>
            Endpoint Specification
          </h2>
          <div className="endpoint-grid">
            <div className="endpoint-card">
              <div className="endpoint-head">
                <span className="method-tag method-post">POST</span>
                <code className="endpoint-path">/api/leads</code>
              </div>
              <p className="endpoint-desc">
                Validates payload, normalizes Canadian phone to{" "}
                <code className="mono">+1XXXXXXXXXX</code>, sets{" "}
                <code className="mono">status: &quot;new&quot;</code>, and returns{" "}
                <code className="mono">409 DUPLICATE_LEAD</code> if phone or email
                already exists.
              </p>
            </div>

            <div className="endpoint-card">
              <div className="endpoint-head">
                <span className="method-tag method-get">GET</span>
                <code className="endpoint-path">/api/leads</code>
              </div>
              <p className="endpoint-desc">
                Filters by <code className="mono">status</code> and{" "}
                <code className="mono">source</code>, ordered newest-first with
                indexed keyset <code className="mono">cursor</code> (default) or{" "}
                <code className="mono">page</code> pagination (max{" "}
                <code className="mono">limit=100</code>).
              </p>
            </div>

            <div className="endpoint-card">
              <div className="endpoint-head">
                <span className="method-tag method-get">GET</span>
                <code className="endpoint-path">/api/leads/:id</code>
              </div>
              <p className="endpoint-desc">
                Fetches a single lead with full chronological{" "}
                <code className="mono">lead_notes</code> history. Returns{" "}
                <code className="mono">400</code> on malformed UUID and{" "}
                <code className="mono">404</code> if not found.
              </p>
            </div>

            <div className="endpoint-card">
              <div className="endpoint-head">
                <span className="method-tag method-patch">PATCH</span>
                <code className="endpoint-path">/api/leads/:id</code>
              </div>
              <p className="endpoint-desc">
                Enforces status transition rules (<code className="mono">422</code>{" "}
                on invalid jumps like <code className="mono">new → closed_won</code>)
                and appends notes without overwriting previous agent entries.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Collapsible Latest API Response Panel below Directory */}
      {activeTab === "directory" && lastResponse && (
        <section className="card section-gap">
          <div className="inspector-head">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <strong>Latest API Response</strong>
              <code className="mono" style={{ fontSize: "0.82rem" }}>
                {lastResponse.method} {lastResponse.endpoint}
              </code>
              <span
                className={`http-badge ${
                  lastResponse.status < 300 ? "http-2xx" : "http-4xx"
                }`}
              >
                HTTP {lastResponse.status}
              </span>
            </div>
            <div className="inspector-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  copyWithFeedback(
                    "curl",
                    buildCurlCommand(baseUrl, lastResponse, apiKey)
                  )
                }
              >
                {copiedTarget === "curl" ? "Copied cURL!" : "Copy cURL"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  copyWithFeedback(
                    "json",
                    JSON.stringify(lastResponse.body, null, 2)
                  )
                }
              >
                {copiedTarget === "json" ? "Copied JSON!" : "Copy JSON"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setInspectorExpanded((v) => !v)}
              >
                {inspectorExpanded ? "Collapse" : "Expand"}
              </button>
            </div>
          </div>
          {inspectorExpanded && (
            <pre className="code-panel">
              {JSON.stringify(lastResponse.body, null, 2)}
            </pre>
          )}
        </section>
      )}
    </div>
  );
}
