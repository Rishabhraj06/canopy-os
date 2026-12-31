import type { Catalog, SkillItem } from "./types";

const BRANCH_DEFS = [
  { id: "ai-agents", title: "AI Agents & LLM Studio", hindi: "Multi-agent systems & workflows", icon: "bot", color: "#2dd4bf", angle: -40, radius: 1.0, count: 68, subs: [["llm-apps", "LLM Apps & Starters"], ["personas", "Agent Personas"], ["orchestration", "Orchestration & Planning"], ["rag-memory", "RAG & Memory"]] },
  { id: "coding", title: "Coding & Engineering", hindi: "Frontend, backend, cloud & QA", icon: "code", color: "#38bdf8", angle: -112, radius: 1.0, count: 58, subs: [["frontend", "Frontend & UI"], ["backend", "Backend & APIs"], ["devops", "Cloud & DevOps"], ["testing", "Testing & Debug"]] },
  { id: "design-3d", title: "Design, Creative & 3D", hindi: "UI systems, motion & Blender", icon: "palette", color: "#a78bfa", angle: -74, radius: 0.98, count: 44, subs: [["ui-ux", "UI/UX Systems"], ["blender", "3D Pipeline"], ["motion", "Motion & Shaders"]] },
  { id: "video-audio", title: "Video, Audio & Media", hindi: "Editing, captions & TTS", icon: "film", color: "#f472b6", angle: -142, radius: 0.92, count: 38, subs: [["ai-video", "AI Video Gen"], ["video-edit", "Editing & Post"], ["voice", "Voice & Audio"]] },
  { id: "security", title: "Security & Auditing", hindi: "SAST, recon & triage", icon: "shield", color: "#fb7185", angle: -6, radius: 0.9, count: 32, subs: [["appsec", "AppSec Audit"], ["recon", "Recon & OSINT"], ["web3", "Smart Contracts"]] },
  { id: "science", title: "Science, Bio & Math", hindi: "Research & simulation", icon: "atom", color: "#4ade80", angle: -172, radius: 0.9, count: 30, subs: [["bio", "Bioinformatics"], ["chem", "Chemistry"], ["physics", "Physics & Math"]] },
  { id: "data-ml", title: "Data, ML & Analytics", hindi: "Pipelines, stats & charts", icon: "bar", color: "#fbbf24", angle: 152, radius: 0.78, count: 24, subs: [["df", "Dataframes"], ["ml", "ML & Stats"]] },
  { id: "marketing-docs", title: "Marketing & Docs", hindi: "SEO, writing & slides", icon: "doc", color: "#fb923c", angle: 28, radius: 0.8, count: 28, subs: [["seo", "SEO & Growth"], ["docs", "Docs & Slides"]] },
  { id: "mcps-repos", title: "MCPs, Plugins & Repos", hindi: "Connected servers & tools", icon: "plug", color: "#60a5fa", angle: 122, radius: 0.68, count: 20, subs: [["mcps", "MCP Servers"], ["plugins", "Plugins"], ["repos", "Local Repos"]] },
  { id: "system-cleanup", title: "System & Utilities", hindi: "Helpers & audit tools", icon: "wrench", color: "#94a3b8", angle: 56, radius: 0.68, count: 16, subs: [["utils", "Utilities"]] },
] as const;

export function buildDemoCatalog(): Catalog {
  const items: SkillItem[] = [];
  const branches = BRANCH_DEFS.map((b) => {
    const perSub = Math.max(4, Math.floor(b.count / b.subs.length));
    let actual = 0;
    const sub_branches = b.subs.map(([sid, stitle], si) => {
      for (let i = 0; i < perSub; i++) {
        actual += 1;
        const isMcp = b.id === "mcps-repos" && si === 0;
        items.push({
          id: `${isMcp ? "mcp" : "skill"}:${b.id}-${sid}-${i}`,
          name: isMcp ? `${sid}-mcp-${i + 1}` : `${sid}-workflow-${i + 1}`,
          kind: isMcp ? "mcp" : b.id === "ai-agents" && si === 0 ? "llm-app" : b.id === "mcps-repos" && si === 2 ? "repo" : "skill",
          branch: b.id,
          sub_branch: sid,
          status: i === 0 && b.id === "video-audio" ? "warning" : "ok",
          status_label: isMcp ? "Handshake OK · 6 tools" : "Demo capability",
          short_desc: `Sample ${stitle.toLowerCase()} capability shown in static demo mode. Connect the local FastAPI server to scan your own machine.`,
          sources: ["demo"],
          is_new: i === 1,
        });
      }
      return { id: sid, title: stitle, hindi: b.hindi, count: perSub, ok: perSub, issues: 0, new: 1 };
    });
    return {
      id: b.id,
      title: b.title,
      hindi: b.hindi,
      icon: b.icon,
      color: b.color,
      angle: b.angle,
      radius: b.radius,
      summary: `${b.hindi} — synthetic showcase data for static preview.`,
      total: actual,
      primary_total: actual,
      ok: actual,
      issues: 0,
      new: b.subs.length,
      by_kind: { skill: actual },
      sub_branches,
    };
  });

  return {
    catalog_hash: "demo-static",
    generated_at: "Demo Mode",
    engine: "Canopy OS v2 (Demo)",
    root_path: "<local-skills-root>",
    stats: {
      total_items: items.length,
      skills: items.filter((i) => i.kind === "skill").length,
      valid_skills: items.filter((i) => i.kind === "skill").length,
      deprecated_skills: 0,
      mcps: items.filter((i) => i.kind === "mcp").length,
      mcps_handshake_ok: items.filter((i) => i.kind === "mcp").length,
      mcps_unique_handshake_ok: items.filter((i) => i.kind === "mcp").length,
      mcps_issues: 0,
      agents: 12,
      plugins: 6,
      repos: items.filter((i) => i.kind === "repo").length,
      awesome_llm_apps: items.filter((i) => i.kind === "llm-app").length,
      awesome_installed_skills: 9,
      new_items: items.filter((i) => i.is_new).length,
      issues_total: 1,
      removed_junctions: 0,
      removed_mcps: 0,
      fixed_paths: 0,
    },
    branches,
    items,
  };
}
