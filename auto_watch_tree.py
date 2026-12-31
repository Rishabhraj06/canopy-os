#!/usr/bin/env python3
"""Zero-dependency live watcher: auto-categorizes any new skill, tool, MCP, plugin, or repo into Skill Tree Dashboard."""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import pathlib
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
HOME = pathlib.Path.home()
BUILDER = HERE / "build_tree_dashboard.py"
CATALOG_JSON = HERE / "catalog.json"
SYNC_LOG = HERE / "auto_sync.log"

WATCH_DIRS = [
    HOME / ".gemini" / "config" / "skills",
    HOME / ".gemini" / "config" / "agents",
    HOME / ".gemini" / "config" / "plugins",
    HOME / ".gemini" / "config",
    HOME / ".agents" / "skills",
    HERE.parent,
    HERE.parent / "Custom-Skills",
    HERE.parent / "Antigravity-Skills-Vault" / "skills",
    HERE.parent / "Antigravity-Skills-Vault" / "docs",
    HERE.parent / "Antigravity-Skills-Vault" / "tools" / "media-stack",
    pathlib.Path(os.environ.get("CANOPY_MEDIA_STACK_DIR", str(HOME / "media-stack"))),
    pathlib.Path(os.environ.get("CANOPY_AGENT_MANAGER", str(HOME / "agent-manager"))) / "repos",
    pathlib.Path(os.environ.get("CANOPY_GITHUB_DIR", str(HOME / "github"))),
]

WATCH_FILES = [
    HOME / ".gemini" / "config" / "mcp_config.json",
    HOME / ".gemini" / "antigravity" / "mcp_config.json",
    HOME / ".codex" / "config.toml",
    HOME / ".config" / "opencode" / "opencode.jsonc",
    pathlib.Path(os.environ.get("CANOPY_AGENT_MANAGER", str(HOME / "agent-manager"))) / "awesome_llm_apps_index.md",
]


def snapshot() -> str:
    h = hashlib.sha256()
    for d in WATCH_DIRS:
        if not d.exists():
            h.update(f"M:{d}".encode())
            continue
        entries = []
        try:
            for e in sorted(d.iterdir()):
                if e.name in ("Skill-Tree-Dashboard", "__pycache__", ".git"):
                    continue
                try:
                    st = e.stat()
                    entries.append(f"{e.name}:{int(st.st_mtime)}:{st.st_size if e.is_file() else 0}")
                except OSError:
                    continue
        except OSError:
            pass
        h.update(f"D:{d}|{'|'.join(entries)}".encode("utf-8", errors="ignore"))
    for f in WATCH_FILES:
        if f.is_file():
            try:
                st = f.stat()
                h.update(f"F:{f}:{int(st.st_mtime)}:{st.st_size}".encode("utf-8"))
            except OSError:
                pass
    return h.hexdigest()


def run_rebuild(reason: str) -> None:
    before_ids: set[str] = set()
    if CATALOG_JSON.is_file():
        try:
            before_ids = {x["id"] for x in json.loads(CATALOG_JSON.read_text(encoding="utf-8")).get("items", [])}
        except Exception:
            pass

    proc = subprocess.run([sys.executable, str(BUILDER)], capture_output=True, text=True)
    ts = dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if proc.returncode != 0:
        line = f"[{ts}] ERROR ({reason}): {proc.stderr.strip()[:240]}\n"
    else:
        after_items = []
        try:
            after_items = json.loads(CATALOG_JSON.read_text(encoding="utf-8")).get("items", [])
        except Exception:
            pass
        after_ids = {x["id"] for x in after_items}
        added = sorted(after_ids - before_ids)
        removed = sorted(before_ids - after_ids)
        added_desc = ", ".join(added[:8]) + (" ..." if len(added) > 8 else "")
        line = f"[{ts}] SYNC ({reason}): total={len(after_items)} +{len(added)} -{len(removed)} {('added=[' + added_desc + ']') if added else ''}\n"
    with SYNC_LOG.open("a", encoding="utf-8") as fh:
        fh.write(line)
    print(line, end="", flush=True)


def main() -> int:
    ap = argparse.ArgumentParser(description="Auto-watch & categorize new skills/tools into Skill Tree Dashboard")
    ap.add_argument("--interval", type=float, default=8.0, help="Poll interval in seconds")
    ap.add_argument("--once", action="store_true", help="Run a single rebuild check and exit")
    args = ap.parse_args()

    if args.once:
        run_rebuild("manual-once")
        return 0

    print(f"Watching {len(WATCH_DIRS)} dirs & {len(WATCH_FILES)} configs every {args.interval}s -> Ctrl+C to stop", flush=True)
    last = snapshot()
    while True:
        time.sleep(args.interval)
        cur = snapshot()
        if cur != last:
            time.sleep(1.5)  # brief debounce for multi-file copies
            last = snapshot()
            run_rebuild("fs-change")


if __name__ == "__main__":
    raise SystemExit(main())
