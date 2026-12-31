export type ItemKind =
  | "skill"
  | "mcp"
  | "agent"
  | "llm-app"
  | "plugin"
  | "repo"
  | "tool"
  | "folder";

export type ItemStatus = "ok" | "warning" | "broken" | "indexed" | "remote" | "info";

export interface SkillItem {
  id: string;
  name: string;
  kind: ItemKind;
  branch: string;
  sub_branch: string;
  also_in?: string[];
  group?: string;
  status: ItemStatus;
  status_label: string;
  short_desc: string;
  full_desc?: string;
  path?: string;
  url?: string;
  trigger?: string;
  stack?: string;
  deps?: string;
  env_keys?: string | string[];
  tools_count?: number | null;
  sources?: string[];
  is_new?: boolean;
  modified?: string;
}

export interface SubBranch {
  id: string;
  title: string;
  hindi: string;
  count: number;
  ok: number;
  issues: number;
  new: number;
}

export interface Branch {
  id: string;
  title: string;
  hindi: string;
  icon: string;
  color: string;
  angle: number;
  radius: number;
  summary: string;
  total: number;
  primary_total: number;
  ok: number;
  issues: number;
  new: number;
  by_kind: Record<string, number>;
  sub_branches: SubBranch[];
}

export interface DesktopApp {
  id: string;
  name: string;
  role: string;
  branch: string;
  installed: boolean;
  path: string | null;
  install_cmd?: string | null;
}

export interface WorkflowPreset {
  title: string;
  steps: string[];
  note: string;
}

export interface GraphEdge {
  from: string;
  to: string;
  kind: "cross" | "workflow";
}

export interface CatalogStats {
  total_items: number;
  skills: number;
  valid_skills: number;
  deprecated_skills: number;
  mcps: number;
  mcps_handshake_ok: number;
  mcps_unique_handshake_ok?: number;
  mcps_issues: number;
  agents: number;
  plugins: number;
  repos: number;
  awesome_llm_apps: number;
  awesome_installed_skills: number;
  new_items: number;
  issues_total: number;
  removed_junctions: number;
  removed_mcps: number;
  removed_deprecated?: number;
  fixed_paths: number;
}

export interface Catalog {
  catalog_hash?: string;
  generated_at: string;
  engine?: string;
  root_path: string;
  stats: CatalogStats;
  branches: Branch[];
  desktop_apps?: DesktopApp[];
  workflows?: Record<string, WorkflowPreset[]>;
  edges?: GraphEdge[];
  media_stack?: {
    hardware: Record<string, unknown>;
    pruned_count: number;
    removed_paid_count: number;
    free_saas: { name: string; url: string; allowance: string }[];
    local_6gb_repos: { name: string; repo: string; vram: string }[];
    manual_optional: { name: string; url: string; note: string }[];
  };
  cleanup?: {
    fixed?: { config: string; field: string; old: string; new: string }[];
    removed_junctions?: { dir: string; name: string; old_target: string }[];
    removed_mcps?: { config: string; name: string; reason: string }[];
    removed_deprecated_skills?: { dir: string; name: string; kind: string }[];
    backups?: string[];
  };
  items: SkillItem[];
}

export interface ItemDocument {
  item: SkillItem;
  exists: boolean;
  markdown: string;
  doc_path?: string;
  frontmatter: Record<string, string>;
  siblings: { name: string; is_dir: boolean }[];
  bytes: number;
}

export interface ProbeResult {
  ok: boolean;
  status: string;
  elapsed_ms?: number;
  server_info?: { name?: string; version?: string };
  tools_count?: number;
  tools?: { name: string; description: string; inputSchema: Record<string, unknown> }[];
  stderr?: string;
  error?: string;
}

export interface RouteResult {
  query: string;
  branch: string | null;
  node_ids: string[];
  matches: SkillItem[];
  recommended_apps: DesktopApp[];
}
