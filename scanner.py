#!/usr/bin/env python3
"""Canopy OS Graph Scanner — wraps build_tree_dashboard logic and enriches with cross-edges, workflows, and full file metadata."""
from __future__ import annotations

import datetime as dt
import json
import os
import pathlib
import re
import sys
from typing import Any

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import build_tree_dashboard as btd  # noqa: E402

HOME = pathlib.Path.home()
ALLOWED_ROOTS = [
    (HOME / ".gemini" / "config" / "skills").resolve(),
    (HOME / ".gemini" / "config" / "agents").resolve(),
    (HOME / ".gemini" / "config" / "plugins").resolve(),
    (HOME / ".agents" / "skills").resolve(),
    (HOME / ".claude" / "skills").resolve(),
    (HOME / ".codex" / "skills").resolve(),
    HERE.parent.resolve(),
    pathlib.Path(os.environ.get("CANOPY_AGENT_MANAGER", str(HOME / "agent-manager"))).resolve(),
    pathlib.Path(os.environ.get("CANOPY_GITHUB_DIR", str(HOME / "github"))).resolve(),
    pathlib.Path(os.environ.get("CANOPY_MEDIA_STACK_DIR", str(HOME / "media-stack"))).resolve(),
]

# Workflow presets per domain so each Branch Studio feels genuinely tailored to the user's real stack.
DOMAIN_WORKFLOWS: dict[str, list[dict[str, Any]]] = {
    "video-audio": [
        {
            "title": "Short-form edit with captions",
            "steps": ["media-video-stack", "auto-editor", "ffmpeg-skill", "SubtitleEdit"],
            "note": "Trim silences, add burned-in captions, verify loudness on local GPU stack.",
        },
        {
            "title": "Record screen tutorial",
            "steps": ["obs", "OBSStudio", "LosslessCut", "HandBrake"],
            "note": "Capture via OBS WebSocket, cut pauses losslessly, compress for web.",
        },
        {
            "title": "Programmatic motion video",
            "steps": ["remotion-create", "remotion-captions", "hyperframes-animation", "explainer-video"],
            "note": "Code-driven animated explainers with synced voiceover.",
        },
    ],
    "ai-agents": [
        {
            "title": "Fan-out parallel research team",
            "steps": ["advisor-orchestrator-worker", "dispatching-parallel-agents", "notary"],
            "note": "Split large work across subagents and trace every claim back to source.",
        },
        {
            "title": "Plan and execute a milestone",
            "steps": ["gsd-plan-phase", "gsd-execute-phase", "gsd-verify-work", "gsd"],
            "note": "Spec-first phase planning, wave execution, and goal-backward verification.",
        },
        {
            "title": "Pull an Awesome LLM App on demand",
            "steps": ["project-graveyard", "mcp-builder", "power_hub"],
            "note": "Keep local disk lean using sparse-checkout instead of cloning the full monorepo.",
        },
    ],
    "security": [
        {
            "title": "Web / API hunt session",
            "steps": ["bb-methodology", "recon-scope-triage", "hunt-idor", "triage-validation"],
            "note": "Enforce scope first and run the 7-question gate before reporting.",
        },
        {
            "title": "Secret leak and repo audit",
            "steps": ["secret-scanner", "git-security-scanner", "semgrep", "secrets-management"],
            "note": "Catch leaked keys, prompt injection, and insecure defaults before commit.",
        },
    ],
    "design-3d": [
        {
            "title": "High-craft web UI pass",
            "steps": ["frontend-design", "unslop-ui", "make-interfaces-feel-better", "playwright"],
            "note": "Establish visual tokens, strip template clutter, polish motion, verify live screenshots.",
        },
        {
            "title": "Blender 3D asset & lookdev",
            "steps": ["blender", "Blender", "lookdev", "qa-review"],
            "note": "Control Blender 5.3 via MCP, iterate shaders, run viewport QA.",
        },
    ],
    "coding": [
        {
            "title": "Root-cause debug and patch",
            "steps": ["systematic-debugging", "surgical-patch", "verification-before-completion"],
            "note": "Reproduce, isolate root cause, apply minimal diff, re-run targeted tests.",
        },
        {
            "title": "Full-stack review gate",
            "steps": ["scope-creep-detector", "commit-archaeologist", "code-review-excellence"],
            "note": "Trace git intent, reject unrelated changes, review security and edge cases.",
        },
    ],
}

# Allowlisted desktop apps mapped to real resolved Windows executables/shortcuts (never arbitrary commands).
DESKTOP_APP_CANDIDATES: dict[str, dict[str, Any]] = {
    "blender": {
        "name": "Blender 5.3.1",
        "role": "3D, VFX, VSE",
        "branch": "design-3d",
        "patterns": [
            r"C:\Program Files\Blender Foundation\Blender*\blender.exe",
            r"shell:AppsFolder\BlenderFoundation.Blender_ppwjx1n5r4v9t!BLENDER",
        ],
    },
    "obs": {
        "name": "OBS Studio 33.1",
        "role": "Recording & streaming",
        "branch": "video-audio",
        "patterns": [
            r"C:\Program Files\obs-studio\bin\64bit\obs64.exe",
            str(HOME / "Desktop" / "OBS Studio.lnk"),
        ],
    },
    "audacity": {
        "name": "Audacity 4.0",
        "role": "Audio recording & editing",
        "branch": "video-audio",
        "patterns": [
            r"C:\Program Files\Audacity\Audacity.exe",
            str(HOME / "Desktop" / "Audacity 4.0.lnk"),
            r"C:\Users\Public\Desktop\Audacity*.lnk",
        ],
    },
    "gimp": {
        "name": "GIMP 3.2.8",
        "role": "Thumbnails & raster editing",
        "branch": "design-3d",
        "patterns": [
            str(HOME / "Desktop" / "GIMP 3.2.8.lnk"),
            r"C:\Program Files\GIMP 3\bin\gimp-3*.exe",
            str(HOME / "AppData/Local/Programs/GIMP 3/bin/gimp-3*.exe"),
        ],
    },
    "subtitle-edit": {
        "name": "Subtitle Edit 5.5",
        "role": "Captions & SRT/ASS",
        "branch": "video-audio",
        "patterns": [
            str(HOME / "Desktop" / "Subtitle Edit.lnk"),
            r"C:\Program Files\Subtitle Edit\SubtitleEdit.exe",
            str(HOME / "AppData/Local/Programs/Subtitle Edit/SubtitleEdit.exe"),
        ],
    },
    "losslesscut": {
        "name": "LosslessCut 3.70",
        "role": "Instant lossless trim",
        "branch": "video-audio",
        "patterns": [
            str(HOME / "AppData/Local/Programs/LosslessCut/LosslessCut.exe"),
            str(HOME / "AppData/Local/Microsoft/WinGet/Packages/*LosslessCut*/LosslessCut.exe"),
            str(HOME / "Desktop" / "LosslessCut*.lnk"),
            str(HOME / "AppData/Local/Microsoft/WinGet/Links/LosslessCut.exe"),
            r"C:\Program Files\LosslessCut\LosslessCut.exe",
        ],
    },
    "handbrake": {
        "name": "HandBrake 1.12",
        "role": "Batch transcode & compress",
        "branch": "video-audio",
        "patterns": [
            r"C:\Program Files\HandBrake\HandBrake.exe",
            str(HOME / "Desktop" / "HandBrake*.lnk"),
        ],
    },
    "kdenlive": {
        "name": "Kdenlive 26.12",
        "role": "Main NLE video editor",
        "branch": "video-audio",
        "patterns": [
            r"C:\Program Files\kdenlive\bin\kdenlive.exe",
            str(HOME / "AppData/Local/Programs/kdenlive/bin/kdenlive.exe"),
        ],
        "install_cmd": "winget install --id KDE.Kdenlive -e",
    },
}


def resolve_app_path(patterns: list[str]) -> str | None:
    import glob

    for pat in patterns:
        if pat.startswith("shell:"):
            return pat
        if "*" in pat:
            hits = sorted(glob.glob(pat))
            if hits:
                return hits[-1]
        elif pathlib.Path(pat).exists():
            return pat
    return None


def discover_desktop_apps() -> list[dict[str, Any]]:
    apps = []
    for app_id, spec in DESKTOP_APP_CANDIDATES.items():
        # Prefer concrete exe/lnk before shell URI
        resolved = resolve_app_path([p for p in spec["patterns"] if not p.startswith("shell:")])
        if not resolved and any(p.startswith("shell:") for p in spec["patterns"]):
            resolved = next(p for p in spec["patterns"] if p.startswith("shell:"))
        apps.append({
            "id": app_id,
            "name": spec["name"],
            "role": spec["role"],
            "branch": spec["branch"],
            "installed": resolved is not None,
            "path": resolved,
            "install_cmd": spec.get("install_cmd"),
        })
    return apps


def build_edges(items: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Build meaningful cross-branch relationship edges (MCP <-> Branch, Repo <-> Branch, workflow links)."""
    edges: list[dict[str, str]] = []
    by_name: dict[str, str] = {}
    for it in items:
        by_name.setdefault(it["name"].lower(), it["id"])
        for br in it.get("also_in", []) or []:
            edges.append({"from": it["id"], "to": f"branch:{br}", "kind": "cross"})
    for bid, wfs in DOMAIN_WORKFLOWS.items():
        for wf in wfs:
            steps = wf["steps"]
            for a, b in zip(steps, steps[1:]):
                ia, ib = by_name.get(a.lower()), by_name.get(b.lower())
                if ia and ib and ia != ib:
                    edges.append({"from": ia, "to": ib, "kind": "workflow"})
    return edges


def build_enriched_catalog() -> dict[str, Any]:
    cat = btd.build_catalog()
    cat["desktop_apps"] = discover_desktop_apps()
    cat["workflows"] = DOMAIN_WORKFLOWS
    cat["edges"] = build_edges(cat["items"])
    cat["engine"] = "Canopy OS v2"
    cat["updated_iso"] = dt.datetime.now(dt.timezone.utc).isoformat()
    # Add short media-stack summary if manifest exists
    ms_manifest = HERE.parent / "Antigravity-Skills-Vault" / "tools" / "media-stack" / "manifest.json"
    if ms_manifest.is_file():
        try:
            ms = json.loads(ms_manifest.read_text(encoding="utf-8", errors="replace"))
            cat["media_stack"] = {
                "hardware": ms.get("hardware", {}),
                "pruned_count": len(ms.get("pruned_redundant_or_niche", [])),
                "removed_paid_count": len(ms.get("removed_paid", [])),
                "free_saas": ms.get("free_credit_best_saas", []),
                "local_6gb_repos": ms.get("ai_repos", {}).get("local_6gb_fit", []),
                "manual_optional": ms.get("manual_optional_best", []),
            }
        except Exception:
            pass
    # Also persist catalog.json so agents & CLI tools stay in sync
    (HERE / "catalog.json").write_text(json.dumps(cat, ensure_ascii=False, indent=2), encoding="utf-8")
    return cat


def is_safe_path(target: pathlib.Path) -> bool:
    try:
        resolved = target.resolve()
    except OSError:
        return False
    return any(resolved == root or root in resolved.parents for root in ALLOWED_ROOTS)


def read_item_document(item: dict[str, Any]) -> dict[str, Any]:
    raw_path = item.get("path") or ""
    p = pathlib.Path(raw_path) if raw_path and not raw_path.startswith(("http://", "https://")) else None
    result: dict[str, Any] = {
        "item": item,
        "exists": False,
        "markdown": "",
        "frontmatter": {},
        "siblings": [],
        "bytes": 0,
    }
    if not p or not p.exists() or not is_safe_path(p):
        result["markdown"] = item.get("full_desc") or item.get("short_desc") or "No local document path."
        return result

    result["exists"] = True
    doc_file = p if p.is_file() else next(
        (p / fn for fn in ("SKILL.md", "README.md", "readme.md") if (p / fn).is_file()),
        None,
    )
    folder = p.parent if p.is_file() else p
    if doc_file and doc_file.is_file():
        txt = doc_file.read_text(encoding="utf-8", errors="replace")
        result["bytes"] = doc_file.stat().st_size
        result["frontmatter"] = btd.parse_frontmatter(txt)
        body = txt
        if txt.lstrip("\ufeff").startswith("---"):
            parts = txt.lstrip("\ufeff").split("---", 2)
            if len(parts) >= 3:
                body = parts[2].strip()
        result["markdown"] = body[:28000]
        result["doc_path"] = str(doc_file)
    else:
        result["markdown"] = item.get("full_desc") or item.get("short_desc") or ""

    if folder.is_dir() and is_safe_path(folder):
        try:
            result["siblings"] = [
                {"name": e.name, "is_dir": e.is_dir()}
                for e in sorted(folder.iterdir())[:40]
            ]
        except OSError:
            pass
    return result


def route_task(query: str, catalog: dict[str, Any]) -> dict[str, Any]:
    """Deterministic task router returning the winning skill chain + connected MCPs + desktop apps."""
    q = query.strip().lower()
    if not q:
        return {"query": query, "summary": "", "branch": None, "matches": [], "node_ids": []}
    tokens = [t for t in re.split(r"[^a-z0-9]+", q) if len(t) >= 2]
    # Intent boosts for natural Hinglish/English tasks
    intent_map = {
        ("video", "edit", "reel", "short", "caption", "subtitle", "cut", "silence", "trim", "youtube", "audio", "voice", "tts", "dub", "record", "obs"): ("video-audio", ["media-video-stack", "ffmpeg-skill", "obs", "auto-editor", "SubtitleEdit", "LosslessCut", "remotion-captions"]),
        ("3d", "blender", "render", "shader", "rig", "animation", "thumbnail", "gimp", "poster", "figma", "ui", "ux", "design", "color"): ("design-3d", ["blender", "Blender", "GIMP", "frontend-design", "unslop-ui", "make-interfaces-feel-better", "figma"]),
        ("security", "xss", "sqli", "idor", "oauth", "bug", "bounty", "pentest", "leak", "secret", "audit", "hack"): ("security", ["bb-methodology", "triage-validation", "hackerone", "secret-scanner", "git-security-scanner", "hunt-xss", "hunt-idor"]),
        ("agent", "llm", "swarm", "rag", "prompt", "memory", "plan", "gsd", "workflow", "bot", "awesome"): ("ai-agents", ["advisor-orchestrator-worker", "gsd-plan-phase", "gsd", "objectgraph", "sample-agent-core", "power_hub"]),
        ("react", "next", "api", "fastapi", "python", "backend", "bug", "fix", "test", "debug", "docker", "deploy", "sql", "flutter", "mobile"): ("coding", ["systematic-debugging", "surgical-patch", "playwright", "chrome-devtools-mcp", "tdd"]),
        ("seo", "marketing", "ads", "pitch", "slide", "pptx", "pdf", "email", "blog", "copy"): ("marketing-docs", ["seo-audit", "pptx-deck-context", "copywriting", "avoid-ai-writing"]),
        ("bio", "protein", "genom", "chem", "drug", "rdkit", "clinical", "medical", "physics", "quantum"): ("science", ["biopython", "rdkit", "scanpy", "scientific-writing"]),
    }

    boost_branch = None
    boost_names: set[str] = set()
    best_overlap = 0
    for kws, (br, winners) in intent_map.items():
        ov = sum(1 for k in kws if k in q)
        if ov > best_overlap:
            best_overlap = ov
            boost_branch = br
            boost_names = {w.lower() for w in winners}

    scored: list[tuple[int, dict[str, Any]]] = []
    for it in catalog["items"]:
        if it.get("status") == "broken":
            continue
        nl = it["name"].lower()
        hay = f"{nl} {it.get('short_desc', '').lower()} {it.get('group', '').lower()} {it['branch']} {it['sub_branch']}"
        s = 0
        if nl in boost_names:
            s += 28
        if boost_branch and (it["branch"] == boost_branch or boost_branch in it.get("also_in", [])):
            s += 5
        for tok in tokens:
            if tok == nl:
                s += 24
            elif tok in nl:
                s += 10
            elif tok in hay:
                s += 3
        if it["kind"] == "mcp" and s >= 8:
            s += 8
        if it["kind"] == "tool" and s >= 8:
            s += 5
        if s >= 8:
            scored.append((s, it))

    scored.sort(key=lambda pair: (-pair[0], pair[1]["kind"] != "mcp", pair[1]["name"]))
    top = [it for _, it in scored[:12]]
    primary_branch = boost_branch or (top[0]["branch"] if top else None)
    apps = [a for a in catalog.get("desktop_apps", []) if a["installed"] and a["branch"] == primary_branch]
    return {
        "query": query,
        "branch": primary_branch,
        "node_ids": [x["id"] for x in top],
        "matches": top,
        "recommended_apps": apps[:5],
    }


if __name__ == "__main__":
    data = build_enriched_catalog()
    assert len(data["branches"]) == 10
    assert data["stats"]["skills"] > 1500
    assert len(data["desktop_apps"]) == 8
    print(f"OK: {data['stats']['total_items']} items, {len(data['edges'])} edges, {len(data['desktop_apps'])} desktop apps")
