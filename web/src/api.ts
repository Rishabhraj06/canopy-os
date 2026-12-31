import type { Catalog, ItemDocument, ProbeResult, RouteResult } from "./types";

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const txt = await res.text().catch(() => res.statusText);
    throw new Error(txt || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  catalog: (refresh = false) =>
    jsonReq<Catalog>(`/api/catalog${refresh ? "?refresh=true" : ""}`),
  itemDoc: (id: string) =>
    jsonReq<ItemDocument>(`/api/item?id=${encodeURIComponent(id)}`),
  route: (query: string) =>
    jsonReq<RouteResult>("/api/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    }),
  probeMcp: (source: string, name: string, timeout = 15) =>
    jsonReq<ProbeResult>("/api/mcp/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, name, timeout }),
    }),
  openPath: (path: string) =>
    jsonReq<{ ok: boolean; opened: string }>("/api/action/open-path", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    }),
  launchApp: (app_id: string) =>
    jsonReq<{ ok: boolean; launched: string }>("/api/action/launch-app", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app_id }),
    }),
  syncSkills: () =>
    jsonReq<{ ok: boolean; sync: Record<string, number>; total_items: number }>(
      "/api/action/sync-skills",
      { method: "POST" }
    ),
  rescan: () =>
    jsonReq<{ ok: boolean }>("/api/action/rescan", { method: "POST" }),
  quarantine: (name: string) =>
    jsonReq<{ ok: boolean; actions: string[]; backup: string }>(
      "/api/action/quarantine",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      }
    ),
};
