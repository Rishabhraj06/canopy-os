# Canopy OS

**A local-first 3D Living World-Tree control plane for your AI agent skills, MCP servers, plugins, subagents, and local tool repos.**

Instead of losing track of hundreds of `SKILL.md` files and MCP configs across Antigravity, Claude Code, Codex, and OpenCode, Canopy OS scans them locally into an interactive **Three.js 3D botanical tree** backed by **FastAPI + Watchfiles SSE**.

![Canopy OS 3D World-Tree Demo](./assets/hero-tree.png)

## Features

- **Procedural 3D Living World-Tree (`Three.js`):** Tapered `CatmullRomCurve3` braided trunk, 9 organic roots, 10 primary boughs, 38 sub-branch crystal hubs, tertiary twigs, GLSL atmospheric sky dome, volumetric foliage halos, rotating geodesic core orb, and **GPU `InstancedMesh` rendering every capability as a real botanical leaf-blade**.
- **Smooth Camera Fly-To & Label Repulsion:** Orbit, pan, zoom, or click any domain/sub-branch to fly straight to that bough. Screen-space collision repulsion keeps projected labels readable from every angle.
- **Dedicated Domain Studios:** Clicking a branch opens a tailored studio with sub-branch filtering, connected MCP probes, desktop app launchers, ready workflow pipelines, and grouped LLM App catalogs.
- **Full `SKILL.md` Markdown Reader:** Inspect full docs, frontmatter metadata, synced-agent badges, and sibling files — plus safe Explorer open, copy path, live MCP JSON-RPC probing, and backup-backed quarantine.
- **Smart Task Router:** Type any task (`Ctrl+K`) and watch Canopy OS highlight the matching pipeline chain and draw golden 3D arcs across the canopy.
- **Instant Live Auto-Sync (SSE):** `watchfiles` detects newly added skills, MCP configs, plugins, or repos on disk, auto-categorizes them into the right branch, and pushes live updates to the browser.
- **Graceful Static Demo Mode:** Open the frontend build without a backend to explore a synthetic showcase tree with zero private data.

## Quick Start

### 1. Local Full-Stack Mode (Scans Your Real Skills & MCPs)

```bash
pip install -r requirements.txt
cd web && npm install && npm run build && cd ..
python server.py
```

Open **`http://127.0.0.1:4173`**. On Windows you can also double-click `start-canopy.bat` (or run `start-canopy.sh` on macOS/Linux).

Optional environment variables (see `config.example.json`):
- `CANOPY_AGENT_MANAGER` — optional folder containing `repos/` and `power_hub.py`
- `CANOPY_GITHUB_DIR` — optional folder containing local GitHub projects
- `CANOPY_MEDIA_STACK_DIR` — optional folder containing media tool runtimes

### 2. Static Demo Preview

```bash
cd web && npm install && npm run dev
```

When `/api/catalog` is unreachable, the UI automatically boots in synthetic Demo Mode.

## Security Model

- **Localhost Only:** `server.py` binds strictly to `127.0.0.1:4173` (never `0.0.0.0`).
- **CSRF Origin Guard:** Mutating `POST` routes reject cross-origin browser requests (`403`).
- **Allowlisted Actions:** Explorer opening and desktop app launching check strict root/allowlist containment (`400` on out-of-root paths). No arbitrary shell command execution endpoint exists.
- **Zero Secret Leakage:** Environment variable **values** are never returned or logged (key names only). Local catalogs, probe caches, logs, and backups are `.gitignore`d.

## Project Layout

```text
canopy-os/
├── scanner.py             # Live filesystem scanner, classifier, task router & doc reader
├── build_tree_dashboard.py# Standalone catalog builder
├── server.py              # FastAPI + Uvicorn + Watchfiles SSE local control plane
├── auto_watch_tree.py     # Optional CLI polling watcher
├── start-canopy.bat / .sh # 1-click launchers
└── web/                   # React 19 + Vite + TypeScript + Tailwind v4 + Three.js
```

## License

MIT — see [LICENSE](./LICENSE).
