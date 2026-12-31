import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Compass,
  FolderGit2,
  GitBranch,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "./api";
import { buildDemoCatalog } from "./demoCatalog";
import { BranchStudio } from "./components/BranchStudio";
import { ItemReaderModal } from "./components/ItemReaderModal";
import { ThreeErrorBoundary, WorldTree3D } from "./components/WorldTree3D";
import type { Catalog, RouteResult, SkillItem } from "./types";

type ViewMode = "tree" | "directory" | "mcps";

export default function App() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("tree");
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<SkillItem | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [sseState, setSseState] = useState<"connecting" | "live" | "offline">("connecting");
  const [toast, setToast] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [probingKey, setProbingKey] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3400);
  };

  const loadCatalog = async (refresh = false) => {
    try {
      const cat = await api.catalog(refresh);
      setCatalog(cat);
      setError(null);
    } catch {
      setCatalog(buildDemoCatalog());
      setSseState("offline");
      setError(null);
    }
  };

  useEffect(() => {
    loadCatalog(false);
    const es = new EventSource("/api/stream");
    es.addEventListener("connected", () => setSseState("live"));
    es.addEventListener("catalog_updated", (ev) => {
      loadCatalog(false);
      try {
        const d = JSON.parse((ev as MessageEvent).data);
        if (typeof d.delta === "number" && d.delta !== 0) {
          notify(`Live sync: ${d.delta > 0 ? `+${d.delta}` : d.delta} capabilities updated`);
        } else {
          notify("Catalog synchronized");
        }
      } catch {
        notify("Catalog synchronized");
      }
    });
    es.onerror = () => setSseState("offline");
    return () => es.close();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        if (activeItem) setActiveItem(null);
        else if (searchOpen) setSearchOpen(false);
        else if (selectedBranchId) {
          setSelectedBranchId(null);
          setSelectedSubId(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeItem, searchOpen, selectedBranchId]);

  const searchMatches = useMemo(() => {
    if (!catalog || !query.trim()) return [];
    const q = query.trim().toLowerCase();
    return catalog.items
      .filter((it) =>
        `${it.name} ${it.short_desc} ${it.branch} ${it.sub_branch} ${it.kind}`
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 28);
  }, [catalog, query]);

  const highlightedIds = useMemo(() => {
    if (!catalog || !query.trim() || routeResult) return new Set<string>();
    const q = query.trim().toLowerCase();
    return new Set(
      catalog.items
        .filter((it) => `${it.name} ${it.short_desc} ${it.kind}`.toLowerCase().includes(q))
        .map((it) => it.id)
    );
  }, [catalog, query, routeResult]);

  const routeIds = useMemo(() => routeResult?.node_ids || [], [routeResult]);

  const runTaskRoute = async (text: string) => {
    if (!text.trim()) return;
    try {
      const res = await api.route(text.trim());
      setRouteResult(res);
      setSearchOpen(false);
      setView("tree");
      if (res.branch) {
        setSelectedBranchId(res.branch);
        setSelectedSubId(null);
      }
      notify(`Routed ${res.matches.length} capabilities for "${text.trim()}"`);
    } catch (e) {
      notify(String(e));
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await api.syncSkills();
      await loadCatalog(true);
      notify(`Synced across agents (${res.total_items} total capabilities)`);
    } catch (e) {
      notify(String(e));
    } finally {
      setSyncing(false);
    }
  };

  const handleProbeRow = async (it: SkillItem) => {
    const src = it.sources?.[0] || "antigravity-config";
    setProbingKey(it.id);
    try {
      const res = await api.probeMcp(src, it.name, 16);
      await loadCatalog(false);
      notify(res.ok ? `${it.name} OK (${res.elapsed_ms} ms)` : `${it.name} probe failed`);
    } catch (e) {
      notify(String(e));
    } finally {
      setProbingKey(null);
    }
  };

  const selectedBranch = useMemo(
    () => catalog?.branches.find((b) => b.id === selectedBranchId) || null,
    [catalog, selectedBranchId]
  );

  if (error && !catalog) {
    return (
      <div className="flex h-full items-center justify-center bg-[#080b10] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-white/10 bg-[#0e131b] p-6">
          <h1 className="text-base font-semibold text-white">Canopy OS server unavailable</h1>
          <p className="mt-2 text-xs text-[#8b96a8]">{error}</p>
          <p className="mt-3 font-mono-num text-[11px] text-[#cbd5e1]">
            Run start-canopy.bat to launch http://127.0.0.1:4173
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#06090f] text-[#edf2f7]">
      {/* Minimal Precision Top Bar */}
      <header className="glass-panel fixed left-3 right-3 top-3 z-40 flex h-[50px] items-center justify-between gap-2 rounded-xl px-2.5 sm:gap-3 sm:px-3.5">
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setView("tree");
              setSelectedBranchId(null);
              setSelectedSubId(null);
              setRouteResult(null);
              setResetSignal((n) => n + 1);
            }}
            className="flex shrink-0 items-center gap-1.5 text-sm font-semibold tracking-tight text-white whitespace-nowrap"
            aria-label="Canopy OS home"
          >
            <GitBranch className="h-4 w-4 text-[#22c58b]" />
            <span className="hidden sm:inline">Canopy OS</span>
          </button>
          {catalog && (
            <span className="hidden font-mono-num text-[11px] text-[#8b96a8] md:inline">
              {catalog.stats.total_items.toLocaleString()}
            </span>
          )}
          <nav className="flex items-center gap-0.5 rounded-lg border border-white/8 bg-[#080b10]/60 p-0.5 sm:ml-1 sm:gap-1">
            {(
              [
                ["tree", "Tree", Compass],
                ["directory", "Studios", FolderGit2],
                ["mcps", "MCPs", Activity],
              ] as [ViewMode, string, typeof Compass][]
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setView(id)}
                className={`btn-ui inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap sm:gap-1.5 sm:px-2.5 ${
                  view === id
                    ? "bg-[#edf2f7] text-[#090b10]"
                    : "text-[#8b96a8] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* Search + Task Router Input */}
        <div className="relative flex min-w-0 max-w-md flex-1 items-center gap-1.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b96a8]" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
              if (!e.target.value.trim()) setRouteResult(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && query.trim()) runTaskRoute(query);
            }}
            placeholder="Search or task…"
            aria-label="Search capabilities or route a task"
            className="w-full min-w-0 rounded-lg border border-white/10 bg-[#0a0f16] py-1.5 pl-8 pr-2 text-xs text-white outline-none focus:border-[#e5b567]/60 sm:pr-20"
          />
          {query.trim() && (
            <button
              type="button"
              onClick={() => runTaskRoute(query)}
              className="btn-ui absolute right-1.5 inline-flex items-center gap-1 rounded-md bg-[#e5b567] px-2 py-1 text-[10px] font-semibold text-[#090b10]"
            >
              <Sparkles className="h-2.5 w-2.5" /> Route
            </button>
          )}

          {searchOpen && query.trim() && (
            <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 max-h-[380px] overflow-y-auto rounded-xl border border-white/15 bg-[#0e131b] p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => runTaskRoute(query)}
                className="btn-ui mb-1 flex w-full items-center justify-between rounded-lg bg-[#e5b567]/12 px-3 py-2 text-left text-xs text-[#e5b567] hover:bg-[#e5b567]/20"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Sparkles className="h-3.5 w-3.5" /> Route task chain for "{query.trim()}"
                </span>
                <span className="font-mono-num text-[10px]">Enter</span>
              </button>
              {searchMatches.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setSearchOpen(false);
                    setSelectedBranchId(it.branch);
                    setSelectedSubId(it.sub_branch);
                    setActiveItem(it);
                  }}
                  className="btn-ui flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left hover:bg-white/6"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-white">{it.name}</div>
                    <div className="truncate text-[11px] text-[#8b96a8]">{it.short_desc}</div>
                  </div>
                  <span className="shrink-0 font-mono-num text-[10px] uppercase text-[#8b96a8]">
                    {it.kind}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Real Runtime Controls */}
        <div className="hidden items-center gap-2 md:flex">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSync}
            className="btn-ui inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141b26] px-2.5 py-1.5 text-xs font-medium text-[#cbd5e1] hover:border-white/25 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            Sync
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedBranchId(null);
              setSelectedSubId(null);
              setRouteResult(null);
              setQuery("");
              setResetSignal((n) => n + 1);
            }}
            aria-label="Reset camera"
            className="btn-ui flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#141b26] text-[#94a3b8] hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <span
            className={`font-mono-num text-[10px] ${
              sseState === "live"
                ? "text-emerald-400"
                : sseState === "connecting"
                ? "text-[#8b96a8]"
                : "text-amber-400"
            }`}
          >
            {sseState === "live" ? "SSE live" : sseState}
          </span>
        </div>
      </header>

      {/* VIEW 1: FULL 3D LIVING WORLD-TREE */}
      {view === "tree" && catalog && (
        <main className="h-full w-full">
          <ThreeErrorBoundary>
            <WorldTree3D
              catalog={catalog}
              selectedBranchId={selectedBranchId}
              selectedSubId={selectedSubId}
              highlightedIds={highlightedIds}
              routeIds={routeIds}
              resetSignal={resetSignal}
              onSelectBranch={(br, sub) => {
                setSelectedBranchId(br);
                setSelectedSubId(sub || null);
              }}
              onSelectItem={(it) => setActiveItem(it)}
            />
          </ThreeErrorBoundary>

          {/* Task Route Chain Bar (appears only when routing a task!) */}
          {routeResult && routeResult.matches.length > 0 && (
            <div className="glass-panel fixed bottom-3 left-3 z-20 flex max-w-[min(640px,calc(100vw-24px))] flex-col gap-2 rounded-xl px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#e5b567]">
                  Pipeline for "{routeResult.query}"
                </span>
                <button
                  type="button"
                  onClick={() => setRouteResult(null)}
                  aria-label="Clear task route"
                  className="text-[#8b96a8] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {routeResult.matches.slice(0, 7).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActiveItem(m)}
                    className="btn-ui rounded-md border border-[#e5b567]/30 bg-[#e5b567]/10 px-2 py-1 text-[11px] font-medium text-white hover:bg-[#e5b567]/20"
                  >
                    {m.name} <span className="font-mono-num text-[10px] text-[#e5b567]">{m.kind}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Compact Branch Jump Dock (bottom left when no route bar) */}
          {!routeResult && !selectedBranch && (
            <div className="glass-panel fixed bottom-3 left-3 z-20 flex max-w-[calc(100vw-24px)] items-center gap-1.5 overflow-x-auto rounded-xl px-2.5 py-2">
              {catalog.branches.map((br) => (
                <button
                  key={br.id}
                  type="button"
                  onClick={() => {
                    setSelectedBranchId(br.id);
                    setSelectedSubId(null);
                  }}
                  className="btn-ui inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/8 bg-[#121822]/90 px-2.5 py-1 text-[11px] font-medium text-[#cbd5e1] hover:border-white/25 hover:text-white"
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: br.color }} />
                  <span>{br.title.split(",")[0]}</span>
                  <span className="font-mono-num text-[10px] text-[#8b96a8]">{br.total}</span>
                </button>
              ))}
            </div>
          )}
        </main>
      )}

      {/* VIEW 2: STUDIOS DIRECTORY */}
      {view === "directory" && catalog && (
        <main className="h-full overflow-y-auto px-5 pb-14 pt-[76px]">
          <div className="mx-auto max-w-6xl">
            <h1 className="text-xl font-semibold tracking-tight text-white">Domain studios</h1>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.branches.map((br) => (
                <div
                  key={br.id}
                  className="flex flex-col gap-3 rounded-xl border border-white/8 bg-[#0e131b] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: br.color }} />
                      <h2 className="text-sm font-semibold text-white">{br.title}</h2>
                    </div>
                    <span className="font-mono-num text-xs text-[#8b96a8]">{br.total}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-[#8b96a8]">{br.summary}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {br.sub_branches.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setView("tree");
                          setSelectedBranchId(br.id);
                          setSelectedSubId(s.id);
                        }}
                        className="btn-ui rounded-md border border-white/8 bg-[#141b26] px-2 py-1 text-[11px] text-[#cbd5e1] hover:border-white/25"
                      >
                        {s.title} <span className="font-mono-num text-[#8b96a8]">{s.count}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setView("tree");
                      setSelectedBranchId(br.id);
                      setSelectedSubId(null);
                    }}
                    className="btn-ui mt-auto rounded-lg border border-white/10 bg-[#141b26] py-1.5 text-xs font-medium text-white hover:border-white/25"
                  >
                    Open in 3D tree
                  </button>
                </div>
              ))}
            </div>
          </div>
        </main>
      )}

      {/* VIEW 3: MCP CONTROL CENTER */}
      {view === "mcps" && catalog && (
        <main className="h-full overflow-y-auto px-5 pb-14 pt-[76px]">
          <div className="mx-auto max-w-6xl">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h1 className="text-xl font-semibold tracking-tight text-white">MCP runtime center</h1>
              <span className="font-mono-num text-xs text-[#8b96a8]">
                {catalog.stats.mcps_unique_handshake_ok ?? catalog.stats.mcps_handshake_ok} verified live handshakes · {catalog.stats.removed_junctions} dead junctions cleaned · {catalog.stats.fixed_paths} paths repaired
              </span>
            </div>
            <div className="mt-4 overflow-x-auto rounded-xl border border-white/8 bg-[#0e131b]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 text-[11px] text-[#8b96a8]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Server</th>
                    <th className="px-4 py-3 font-medium">Config</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Tools</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                    <th className="px-4 py-3 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {catalog.items
                    .filter((it) => it.kind === "mcp")
                    .map((m) => (
                      <tr key={m.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-2.5 font-medium text-white">
                          <button type="button" onClick={() => setActiveItem(m)} className="hover:underline">
                            {m.name}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-[11px] text-[#8b96a8]">
                          {m.sources?.[0]}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              m.status === "broken"
                                ? "bg-rose-500/15 text-rose-300"
                                : m.status === "warning"
                                ? "bg-amber-500/15 text-amber-300"
                                : m.status === "remote"
                                ? "bg-sky-500/15 text-sky-300"
                                : "bg-emerald-500/15 text-emerald-300"
                            }`}
                          >
                            {m.status_label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-[#cbd5e1]">
                          {m.tools_count ?? "—"}
                        </td>
                        <td className="max-w-sm truncate px-4 py-2.5 text-[#8b96a8]">
                          {m.short_desc}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {m.status !== "remote" && (
                            <button
                              type="button"
                              disabled={probingKey === m.id}
                              onClick={() => handleProbeRow(m)}
                              className="btn-ui rounded-md border border-white/10 bg-[#141b26] px-2.5 py-1 text-[11px] font-medium text-white hover:border-[#e5b567]/50 disabled:opacity-50"
                            >
                              {probingKey === m.id ? "Probing…" : "Probe"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      )}

      {/* Tailored Branch Studio Overlay */}
      {selectedBranch && catalog && view === "tree" && (
        <BranchStudio
          branch={selectedBranch}
          subId={selectedSubId}
          catalog={catalog}
          onSelectSub={setSelectedSubId}
          onSelectItem={setActiveItem}
          onClose={() => {
            setSelectedBranchId(null);
            setSelectedSubId(null);
          }}
          onToast={notify}
          onRouteQuery={runTaskRoute}
        />
      )}

      {/* Full Markdown Reader & Action Modal */}
      {activeItem && (
        <ItemReaderModal
          item={activeItem}
          onClose={() => setActiveItem(null)}
          onChanged={(m) => {
            notify(m);
            loadCatalog(false);
          }}
        />
      )}

      {/* Live Toast */}
      {toast && (
        <div
          role="status"
          className="fixed right-4 top-[66px] z-50 rounded-lg border border-white/15 bg-[#141b26] px-3.5 py-2 text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
