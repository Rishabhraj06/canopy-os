import React, { useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Cpu,
  ExternalLink,
  Layers,
  Play,
  Plug,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { api } from "../api";
import type { Branch, Catalog, DesktopApp, SkillItem } from "../types";

interface Props {
  branch: Branch;
  subId: string | null;
  catalog: Catalog;
  onSelectSub: (subId: string | null) => void;
  onSelectItem: (item: SkillItem) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
  onRouteQuery: (q: string) => void;
}

export const BranchStudio: React.FC<Props> = ({
  branch,
  subId,
  catalog,
  onSelectSub,
  onSelectItem,
  onClose,
  onToast,
  onRouteQuery,
}) => {
  const [kindFilter, setKindFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(48);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const branchItems = useMemo(
    () =>
      catalog.items.filter(
        (it) => it.branch === branch.id || (it.also_in || []).includes(branch.id)
      ),
    [catalog.items, branch.id]
  );

  const scoped = useMemo(() => {
    let list = subId
      ? branchItems.filter((it) => it.branch === branch.id && it.sub_branch === subId)
      : branchItems;
    if (kindFilter !== "all") list = list.filter((it) => it.kind === kindFilter);
    if (statusFilter === "ok") list = list.filter((it) => it.status === "ok" || it.status === "indexed");
    if (statusFilter === "issues") list = list.filter((it) => it.status === "broken" || it.status === "warning");
    if (statusFilter === "new") list = list.filter((it) => it.is_new);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((it) =>
        `${it.name} ${it.short_desc} ${it.group || ""} ${it.kind}`.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      const r = (x: SkillItem) => (x.status === "broken" ? 0 : x.status === "warning" ? 1 : x.is_new ? 2 : 3);
      return r(a) - r(b) || a.name.localeCompare(b.name);
    });
  }, [branchItems, branch.id, subId, kindFilter, statusFilter, search]);

  const kindCounts = useMemo(() => {
    const base = subId
      ? branchItems.filter((it) => it.branch === branch.id && it.sub_branch === subId)
      : branchItems;
    const map: Record<string, number> = {};
    for (const it of base) map[it.kind] = (map[it.kind] || 0) + 1;
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [branchItems, branch.id, subId]);

  const branchApps: DesktopApp[] = (catalog.desktop_apps || []).filter(
    (a) => a.branch === branch.id
  );
  const workflows = catalog.workflows?.[branch.id] || [];
  const relatedMcps = branchItems.filter((it) => it.kind === "mcp");
  const activeSub = branch.sub_branches.find((s) => s.id === subId);

  const launch = async (app: DesktopApp) => {
    setLaunchingId(app.id);
    try {
      const res = await api.launchApp(app.id);
      onToast(`Launched ${res.launched}`);
    } catch (e) {
      onToast(String(e));
    } finally {
      setLaunchingId(null);
    }
  };

  const probe = async (mcp: SkillItem) => {
    const src = mcp.sources?.[0] || "antigravity-config";
    setProbingId(mcp.id);
    try {
      const res = await api.probeMcp(src, mcp.name, 16);
      onToast(
        res.ok
          ? `${mcp.name} OK (${res.elapsed_ms} ms, ${res.tools_count || 0} tools)`
          : `${mcp.name} probe failed`
      );
    } catch (e) {
      onToast(String(e));
    } finally {
      setProbingId(null);
    }
  };

  // Group Awesome LLM Apps nicely when viewing AI Agents -> awesome-llm
  const llmGroups = useMemo(() => {
    if (branch.id !== "ai-agents" || subId !== "awesome-llm") return null;
    const groups: Record<string, SkillItem[]> = {};
    for (const it of scoped) {
      const g = it.group || (it.kind === "skill" ? "Installed Standalone Skills" : "Catalog");
      (groups[g] ||= []).push(it);
    }
    return Object.entries(groups);
  }, [branch.id, subId, scoped]);

  return (
    <aside
      className="fixed bottom-3 right-3 top-[68px] z-30 flex w-[min(680px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0c1119]/92 shadow-2xl backdrop-blur-xl max-md:inset-x-0 max-md:bottom-0 max-md:top-[66px] max-md:w-screen max-md:rounded-b-none"
      aria-label={`${branch.title} Studio`}
    >
      {/* Studio Header */}
      <header className="border-b border-white/8 px-5 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] text-[#8b96a8]">
              <button type="button" onClick={onClose} className="inline-flex items-center gap-1 hover:text-white">
                <ArrowLeft className="h-3 w-3" /> World Tree
              </button>
              <span>/</span>
              <span className="truncate text-[#cbd5e1]">{branch.title}</span>
              {activeSub && (
                <>
                  <span>/</span>
                  <span className="truncate text-white">{activeSub.title}</span>
                </>
              )}
            </div>
            <div className="mt-1 flex items-center gap-2.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: branch.color }}
              />
              <h2 className="truncate text-lg font-semibold tracking-tight text-white">
                {activeSub ? activeSub.title : branch.title}
              </h2>
              <span className="font-mono-num text-xs text-[#8b96a8]">
                {activeSub ? activeSub.count : branch.total}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#8b96a8]">{branch.summary}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close studio"
            className="btn-ui flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#141b26] text-[#94a3b8] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-Branch Navigation */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSelectSub(null);
              setLimit(48);
            }}
            className={`btn-ui rounded-md px-2.5 py-1 text-[11px] font-medium ${
              !subId
                ? "bg-[#edf2f7] text-[#090b10]"
                : "border border-white/10 bg-[#141b26] text-[#94a3b8] hover:text-white"
            }`}
          >
            All <span className="font-mono-num opacity-75">{branch.total}</span>
          </button>
          {branch.sub_branches.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                onSelectSub(s.id);
                setLimit(48);
              }}
              className={`btn-ui rounded-md px-2.5 py-1 text-[11px] font-medium ${
                subId === s.id
                  ? "bg-[#edf2f7] text-[#090b10]"
                  : "border border-white/10 bg-[#141b26] text-[#94a3b8] hover:text-white"
              }`}
            >
              {s.title} <span className="font-mono-num opacity-75">{s.count}</span>
            </button>
          ))}
        </div>
      </header>

      {/* Scrollable Studio Content */}
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {/* Tailored Studio Module: Desktop App Launchers (Media / Design & 3D) */}
        {branchApps.length > 0 && (
          <section className="mb-4 rounded-xl border border-white/8 bg-[#111722] p-3.5">
            <div className="mb-2.5 flex items-center justify-between text-xs font-medium text-[#cbd5e1]">
              <span className="inline-flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5 text-[#e5b567]" /> Installed studio apps
              </span>
              {branch.id === "video-audio" && (
                <span className="font-mono-num text-[11px] text-[#8b96a8]">Local media stack</span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {branchApps.map((app) => (
                <div
                  key={app.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0b1017] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-white">{app.name}</div>
                    <div className="truncate text-[11px] text-[#8b96a8]">{app.role}</div>
                  </div>
                  {app.installed ? (
                    <button
                      type="button"
                      disabled={launchingId === app.id}
                      onClick={() => launch(app)}
                      className="btn-ui inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <Play className="h-3 w-3" /> Launch
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                      {app.install_cmd ? "Pending UAC" : "Missing"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Tailored Studio Module: Connected MCP Servers with 1-Click Live Probe */}
        {relatedMcps.length > 0 && branch.id !== "mcps-repos" && (
          <section className="mb-4 rounded-xl border border-white/8 bg-[#111722] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#cbd5e1]">
              <Plug className="h-3.5 w-3.5 text-[#38bdf8]" /> Connected MCP servers
            </div>
            <div className="space-y-1.5">
              {relatedMcps.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/6 bg-[#0b1017] px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onSelectItem(m)}
                    className="min-w-0 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-white">{m.name}</span>
                      <span className="font-mono-num text-[10px] text-[#8b96a8]">
                        {m.sources?.[0]}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[#8b96a8]">{m.status_label}</div>
                  </button>
                  {m.status !== "remote" && (
                    <button
                      type="button"
                      disabled={probingId === m.id}
                      onClick={() => probe(m)}
                      className="btn-ui inline-flex shrink-0 items-center gap-1 rounded-md border border-white/10 bg-[#141b26] px-2 py-1 text-[11px] text-[#e2e8f0] hover:border-[#e5b567]/50"
                    >
                      <Activity className="h-3 w-3" />
                      {probingId === m.id ? "Testing…" : "Probe"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Tailored Studio Module: Curated Workflows */}
        {workflows.length > 0 && !subId && (
          <section className="mb-4 rounded-xl border border-white/8 bg-[#111722] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#cbd5e1]">
              <Layers className="h-3.5 w-3.5 text-[#22c58b]" /> Ready pipelines
            </div>
            <div className="space-y-2">
              {workflows.map((wf) => (
                <button
                  key={wf.title}
                  type="button"
                  onClick={() => onRouteQuery(wf.title)}
                  className="btn-ui w-full rounded-lg border border-white/6 bg-[#0b1017] px-3 py-2 text-left hover:border-[#e5b567]/40"
                >
                  <div className="text-xs font-medium text-white">{wf.title}</div>
                  <div className="mt-0.5 text-[11px] text-[#8b96a8]">{wf.note}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {wf.steps.map((st) => (
                      <span
                        key={st}
                        className="rounded bg-white/6 px-1.5 py-0.5 font-mono-num text-[10px] text-[#cbd5e1]"
                      >
                        {st}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Tailored Studio Module: Security Triage Gate Reminder */}
        {branch.id === "security" && !subId && (
          <section className="mb-4 rounded-xl border border-white/8 bg-[#111722] p-3.5 text-xs">
            <div className="mb-1.5 flex items-center gap-1.5 font-medium text-[#cbd5e1]">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Scope &amp; Triage Gate
            </div>
            <p className="text-[11px] text-[#8b96a8]">
              Always enforce authorized scope (`recon-scope-triage`) and pass the 7-Question Gate (`triage-validation`) before reporting any finding.
            </p>
          </section>
        )}

        {/* Tailored Studio Module: Free-Credit Cloud Strip (Media Stack) */}
        {branch.id === "video-audio" && catalog.media_stack?.free_saas && !subId && (
          <section className="mb-4 rounded-xl border border-white/8 bg-[#111722] p-3.5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#cbd5e1]">
              <Terminal className="h-3.5 w-3.5 text-[#38bdf8]" /> Recurring free-credit cloud stack
            </div>
            <div className="flex flex-wrap gap-1.5">
              {catalog.media_stack.free_saas.map((s) => (
                <a
                  key={s.name}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-ui inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0b1017] px-2.5 py-1 text-[11px] text-[#e2e8f0] hover:border-white/25"
                  title={s.allowance}
                >
                  {s.name} <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                </a>
              ))}
            </div>
          </section>
        )}

        {/* Filter Controls */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b96a8]" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(48);
              }}
              placeholder="Filter inside branch"
              aria-label="Filter items in branch"
              className="w-full rounded-lg border border-white/10 bg-[#141b26] py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-[#e5b567]/60"
            />
          </div>
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            aria-label="Filter by type"
            className="rounded-lg border border-white/10 bg-[#141b26] px-2.5 py-1.5 text-xs text-[#e2e8f0] outline-none"
          >
            <option value="all">All types</option>
            {kindCounts.map(([k, n]) => (
              <option key={k} value={k}>
                {k} ({n})
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-lg border border-white/10 bg-[#141b26] px-2.5 py-1.5 text-xs text-[#e2e8f0] outline-none"
          >
            <option value="all">All status</option>
            <option value="ok">Working</option>
            <option value="issues">Issues</option>
            <option value="new">New (48h)</option>
          </select>
        </div>

        {/* Item List / Grouped LLM Foundry */}
        {llmGroups ? (
          <div className="space-y-4">
            {llmGroups.map(([gName, arr]) => (
              <div key={gName}>
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#cbd5e1]">
                  <span>{gName}</span>
                  <span className="font-mono-num text-[11px] text-[#8b96a8]">{arr.length}</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {arr.map((it) => (
                    <ItemRow key={it.id} item={it} onClick={() => onSelectItem(it)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : scoped.length === 0 ? (
          <div className="rounded-xl border border-white/8 bg-[#111722] p-8 text-center text-xs text-[#8b96a8]">
            No capabilities match this filter. Clear the search box or switch tabs.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {scoped.slice(0, limit).map((it) => (
                <ItemRow key={it.id} item={it} onClick={() => onSelectItem(it)} />
              ))}
            </div>
            {scoped.length > limit && (
              <button
                type="button"
                onClick={() => setLimit((v) => v + 60)}
                className="btn-ui mt-4 w-full rounded-lg border border-white/10 bg-[#141b26] py-2 text-xs font-medium text-[#e2e8f0] hover:border-white/25"
              >
                Show {Math.min(60, scoped.length - limit)} more ({scoped.length - limit} remaining)
              </button>
            )}
          </>
        )}
      </div>
    </aside>
  );
};

const ItemRow: React.FC<{ item: SkillItem; onClick: () => void }> = ({ item, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="btn-ui flex flex-col gap-1.5 rounded-xl border border-white/8 bg-[#111722] p-3 text-left hover:border-white/22 hover:bg-[#161e2c]"
  >
    <div className="flex items-center justify-between gap-2">
      <span className="truncate text-xs font-semibold text-white">{item.name}</span>
      <span className="shrink-0 font-mono-num text-[10px] uppercase text-[#7f8ca0]">
        {item.kind}
      </span>
    </div>
    <p className="line-clamp-2 text-[11px] leading-snug text-[#8b96a8]">{item.short_desc}</p>
    <div className="mt-auto flex items-center justify-between gap-2 pt-0.5 text-[10px]">
      <span
        className={
          item.status === "broken"
            ? "text-rose-400"
            : item.status === "warning"
            ? "text-amber-400"
            : item.status === "indexed"
            ? "text-sky-300"
            : "text-emerald-400"
        }
      >
        {item.status_label}
      </span>
      {item.is_new && <span className="text-[#38bdf8]">new</span>}
    </div>
  </button>
);
