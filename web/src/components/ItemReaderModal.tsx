import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Activity,
  Archive,
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  X,
} from "lucide-react";
import { api } from "../api";
import type { ItemDocument, ProbeResult, SkillItem } from "../types";

interface Props {
  item: SkillItem;
  onClose: () => void;
  onChanged: (msg: string) => void;
}

export const ItemReaderModal: React.FC<Props> = ({ item, onClose, onChanged }) => {
  const [doc, setDoc] = useState<ItemDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmQ, setConfirmQ] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setProbe(null);
    setConfirmQ(false);
    api
      .itemDoc(item.id)
      .then((d) => alive && setDoc(d))
      .catch(() =>
        alive &&
        setDoc({
          item,
          exists: false,
          markdown: item.full_desc || item.short_desc,
          frontmatter: {},
          siblings: [],
          bytes: 0,
        })
      )
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [item]);

  const copy = (txt: string, tag: string) => {
    navigator.clipboard?.writeText(txt).then(() => {
      setCopied(tag);
      setTimeout(() => setCopied(null), 1200);
    });
  };

  const runProbe = async () => {
    const src = item.sources?.[0] || "antigravity-config";
    setProbing(true);
    try {
      const res = await api.probeMcp(src, item.name, 16);
      setProbe(res);
      onChanged(res.ok ? `${item.name} responded in ${res.elapsed_ms} ms` : `${item.name} probe failed`);
    } catch (e) {
      setProbe({ ok: false, status: "error", error: String(e) });
    } finally {
      setProbing(false);
    }
  };

  const openFolder = async () => {
    if (!item.path) return;
    try {
      await api.openPath(item.path);
      onChanged("Opened folder in Explorer");
    } catch (e) {
      onChanged(String(e));
    }
  };

  const doQuarantine = async () => {
    setBusy(true);
    try {
      await api.quarantine(item.name);
      onChanged(`Quarantined ${item.name} with backup`);
      onClose();
    } catch (e) {
      onChanged(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0e131b] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/8 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold tracking-tight text-white">
                {item.name}
              </h2>
              <span className="rounded-md bg-white/8 px-2 py-0.5 font-mono-num text-[11px] uppercase text-[#a3b1c6]">
                {item.kind}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  item.status === "broken"
                    ? "bg-rose-500/15 text-rose-300"
                    : item.status === "warning"
                    ? "bg-amber-500/15 text-amber-300"
                    : "bg-emerald-500/15 text-emerald-300"
                }`}
              >
                {item.status_label}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#8b96a8]">{item.short_desc}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader"
            className="btn-ui flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#141b26] text-[#94a3b8] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/8 bg-[#0a0f16] px-6 py-2.5">
          {item.path && !item.path.startsWith("http") && (
            <button
              type="button"
              onClick={openFolder}
              className="btn-ui inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141b26] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:border-white/25"
            >
              <FolderOpen className="h-3.5 w-3.5" /> Open folder
            </button>
          )}
          {item.path && (
            <button
              type="button"
              onClick={() => copy(item.path!, "path")}
              className="btn-ui inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141b26] px-3 py-1.5 text-xs font-medium text-[#e2e8f0] hover:border-white/25"
            >
              {copied === "path" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied === "path" ? "Copied" : "Copy path"}
            </button>
          )}
          {item.kind === "mcp" && item.status !== "remote" && (
            <button
              type="button"
              disabled={probing}
              onClick={runProbe}
              className="btn-ui inline-flex items-center gap-1.5 rounded-lg border border-[#e5b567]/35 bg-[#e5b567]/12 px-3 py-1.5 text-xs font-medium text-[#e5b567] hover:bg-[#e5b567]/20 disabled:opacity-50"
            >
              <Activity className="h-3.5 w-3.5" />
              {probing ? "Probing MCP…" : "Run live handshake"}
            </button>
          )}
          {item.url && (
            <a
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ui inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#141b26] px-3 py-1.5 text-xs font-medium text-[#38bdf8] hover:border-white/25"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open upstream
            </a>
          )}
          {item.kind === "skill" && (
            <div className="ml-auto">
              {!confirmQ ? (
                <button
                  type="button"
                  onClick={() => setConfirmQ(true)}
                  className="btn-ui inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#94a3b8] hover:border-amber-400/40 hover:text-amber-300"
                >
                  <Archive className="h-3.5 w-3.5" /> Quarantine
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={doQuarantine}
                    className="btn-ui rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-[#090b10]"
                  >
                    Confirm backup &amp; remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmQ(false)}
                    className="btn-ui rounded-lg px-2 py-1 text-xs text-[#94a3b8]"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[1fr_230px]">
          <div className="p-6">
            {probe && (
              <div className="mb-5 rounded-xl border border-white/10 bg-[#141b26] p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className={probe.ok ? "font-semibold text-emerald-400" : "font-semibold text-rose-400"}>
                    {probe.ok
                      ? `Handshake OK · ${probe.server_info?.name || item.name} v${probe.server_info?.version || "?"}`
                      : `Handshake failed (${probe.status})`}
                  </span>
                  {probe.elapsed_ms !== undefined && (
                    <span className="font-mono-num text-[#8b96a8]">{probe.elapsed_ms} ms</span>
                  )}
                </div>
                {probe.error && <p className="mt-1.5 text-xs text-rose-300">{probe.error}</p>}
                {probe.stderr && <p className="mt-1.5 font-mono-num text-[11px] text-amber-300">{probe.stderr}</p>}
                {probe.tools && probe.tools.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#94a3b8]">
                      Exposed tools ({probe.tools.length})
                    </div>
                    {probe.tools.map((t) => (
                      <div key={t.name} className="rounded-lg border border-white/6 bg-[#0a0f16] px-2.5 py-1.5">
                        <div className="font-mono-num text-xs text-white">{t.name}</div>
                        {t.description && (
                          <div className="mt-0.5 text-[11px] text-[#8b96a8]">{t.description}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {item.trigger && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-[#090d14] px-3 py-2 font-mono-num text-[11px] text-[#cbd5e1]">
                <span className="truncate">{item.trigger}</span>
                <button
                  type="button"
                  onClick={() => copy(item.trigger!, "trig")}
                  className="btn-ui shrink-0 rounded-md border border-white/10 bg-[#141b26] px-2 py-1 text-[11px] text-white"
                >
                  {copied === "trig" ? "Copied" : "Copy"}
                </button>
              </div>
            )}

            {loading ? (
              <div className="space-y-2.5">
                <div className="h-4 w-2/3 animate-pulse rounded bg-white/6" />
                <div className="h-3 w-full animate-pulse rounded bg-white/5" />
                <div className="h-3 w-5/6 animate-pulse rounded bg-white/5" />
              </div>
            ) : (
              <article className="md-reader">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {doc?.markdown || item.full_desc || item.short_desc}
                </ReactMarkdown>
              </article>
            )}
          </div>

          {/* Right Metadata Rail */}
          <aside className="border-t border-white/8 bg-[#0a0f16] p-4 text-xs md:border-l md:border-t-0">
            <div className="space-y-4">
              <div>
                <div className="mb-1.5 font-medium text-[#8b96a8]">Synced in</div>
                <div className="flex flex-wrap gap-1.5">
                  {(item.sources || []).map((s) => (
                    <span key={s} className="rounded-md border border-white/10 bg-[#141b26] px-2 py-0.5 text-[11px] text-[#cbd5e1]">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
              {item.stack && (
                <div>
                  <div className="mb-1 font-medium text-[#8b96a8]">Stack</div>
                  <div className="text-[#e2e8f0]">{item.stack}</div>
                </div>
              )}
              {item.deps && (
                <div>
                  <div className="mb-1 font-medium text-[#8b96a8]">Dependencies</div>
                  <div className="font-mono-num text-[11px] text-[#cbd5e1]">{item.deps}</div>
                </div>
              )}
              {item.env_keys && (Array.isArray(item.env_keys) ? item.env_keys.length > 0 : Boolean(item.env_keys)) && (
                <div>
                  <div className="mb-1 font-medium text-[#8b96a8]">Env key names</div>
                  <div className="font-mono-num text-[11px] text-[#e5b567]">
                    {Array.isArray(item.env_keys) ? item.env_keys.join(", ") : item.env_keys}
                  </div>
                </div>
              )}
              {doc && doc.bytes > 0 && (
                <div>
                  <div className="mb-1 font-medium text-[#8b96a8]">File size</div>
                  <div className="font-mono-num text-[#cbd5e1]">{(doc.bytes / 1024).toFixed(1)} KB</div>
                </div>
              )}
              {doc && doc.siblings.length > 0 && (
                <div>
                  <div className="mb-1.5 font-medium text-[#8b96a8]">Directory contents</div>
                  <div className="space-y-1">
                    {doc.siblings.slice(0, 14).map((s) => (
                      <div key={s.name} className="flex items-center gap-1.5 truncate font-mono-num text-[11px] text-[#94a3b8]">
                        <FileText className="h-3 w-3 shrink-0 opacity-60" />
                        <span className="truncate">{s.name}{s.is_dir ? "/" : ""}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};
