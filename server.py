#!/usr/bin/env python3
"""Canopy OS v2 Local Control Plane Server (FastAPI + Uvicorn + Watchfiles SSE).

Strictly binds to 127.0.0.1. Origin-checks POST actions. Zero arbitrary shell execution.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import os
import pathlib
import shutil
import subprocess
import sys
import threading
import time
import tomllib
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from watchfiles import awatch

HERE = pathlib.Path(__file__).resolve().parent
HOME = pathlib.Path.home()
AGENT_MANGER = pathlib.Path(os.environ.get("CANOPY_AGENT_MANAGER", str(HOME / "agent-manager")))
WEB_DIST = HERE / "web" / "dist"
QUARANTINE_ROOT = HERE / "_quarantine"
PROBE_CACHE = HERE / "mcp_probe_cache.json"

sys.path.insert(0, str(HERE))
import scanner  # noqa: E402

if str(AGENT_MANGER) not in sys.path:
    sys.path.insert(0, str(AGENT_MANGER))

_CATALOG_LOCK = threading.Lock()
_CATALOG: dict[str, Any] = {}
_SUBSCRIBERS: set[asyncio.Queue[str]] = set()
_WATCH_TASK: asyncio.Task | None = None

WATCH_PATHS = [
    p
    for p in [
        HOME / ".gemini" / "config" / "skills",
        HOME / ".gemini" / "config" / "agents",
        HOME / ".gemini" / "config" / "plugins",
        HOME / ".gemini" / "config" / "mcp_config.json",
        HOME / ".codex" / "config.toml",
        HERE.parent / "Custom-Skills",
        HERE.parent / "Antigravity-Skills-Vault" / "skills",
        HERE.parent / "Antigravity-Skills-Vault" / "tools" / "media-stack",
        pathlib.Path(os.environ.get("CANOPY_GITHUB_DIR", str(HOME / "github"))),
        AGENT_MANGER / "repos",
        pathlib.Path(os.environ.get("CANOPY_MEDIA_STACK_DIR", str(HOME / "media-stack"))),
    ]
    if p.exists()
]


def _get_catalog(force: bool = False) -> dict[str, Any]:
    global _CATALOG
    with _CATALOG_LOCK:
        if force or not _CATALOG:
            _CATALOG = scanner.build_enriched_catalog()
        return _CATALOG


def _broadcast(event: str, payload: dict[str, Any]) -> None:
    msg = f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
    for q in list(_SUBSCRIBERS):
        try:
            q.put_nowait(msg)
        except asyncio.QueueFull:
            pass


async def _watch_fs() -> None:
    """Instant filesystem watcher via watchfiles -> rebuild catalog & push SSE update."""
    if not WATCH_PATHS:
        return
    try:
        async for _changes in awatch(*[str(p) for p in WATCH_PATHS], debounce=1400, step=400):
            try:
                old_count = _CATALOG.get("stats", {}).get("total_items", 0)
                old_hash = _CATALOG.get("catalog_hash", "")
                cat = await asyncio.to_thread(_get_catalog, True)
                if cat.get("catalog_hash") != old_hash:
                    _broadcast(
                        "catalog_updated",
                        {
                            "catalog_hash": cat["catalog_hash"],
                            "total_items": cat["stats"]["total_items"],
                            "delta": cat["stats"]["total_items"] - old_count,
                            "generated_at": cat["generated_at"],
                        },
                    )
            except Exception as exc:
                _broadcast("sync_error", {"error": str(exc)[:200]})
    except asyncio.CancelledError:
        return


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global _WATCH_TASK
    await asyncio.to_thread(_get_catalog, True)
    _WATCH_TASK = asyncio.create_task(_watch_fs())
    try:
        yield
    finally:
        if _WATCH_TASK:
            _WATCH_TASK.cancel()


app = FastAPI(title="Canopy OS v2", lifespan=lifespan)


def _check_local_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if not origin:
        return
    allowed = ("http://127.0.0.1:", "http://localhost:", "http://[::1]:")
    if not origin.startswith(allowed):
        raise HTTPException(status_code=403, detail="Cross-origin POST rejected")


def _find_item(item_id: str) -> dict[str, Any] | None:
    cat = _get_catalog(False)
    return next((it for it in cat["items"] if it["id"] == item_id), None)


def _load_mcp_spec(source: str, name: str) -> dict[str, Any] | None:
    if source == "antigravity":
        p = HOME / ".gemini" / "antigravity" / "mcp_config.json"
        return json.loads(p.read_text(encoding="utf-8")).get("mcpServers", {}).get(name) if p.is_file() else None
    if source == "antigravity-config":
        p = HOME / ".gemini" / "config" / "mcp_config.json"
        return json.loads(p.read_text(encoding="utf-8")).get("mcpServers", {}).get(name) if p.is_file() else None
    if source == "opencode":
        p = HOME / ".config" / "opencode" / "opencode.jsonc"
        spec = json.loads(p.read_text(encoding="utf-8")).get("mcp", {}).get(name) if p.is_file() else None
        if isinstance(spec, dict) and isinstance(spec.get("command"), list) and spec["command"]:
            return {"command": spec["command"][0], "args": spec["command"][1:], "env": spec.get("env")}
        return spec
    if source == "codex":
        p = HOME / ".codex" / "config.toml"
        return tomllib.loads(p.read_text(encoding="utf-8")).get("mcp_servers", {}).get(name) if p.is_file() else None
    return None


def _run_mcp_probe_sync(source: str, name: str, timeout: float = 12.0) -> dict[str, Any]:
    spec = _load_mcp_spec(source, name)
    if not isinstance(spec, dict):
        return {"ok": False, "status": "missing", "error": f"Server {source}:{name} not found in config"}
    if spec.get("serverUrl") or spec.get("url"):
        return {"ok": False, "status": "remote", "error": "Remote URL MCPs are not spawned locally."}
    cmd = str(spec.get("command") or "")
    args = [str(a) for a in (spec.get("args") or [])]
    env = os.environ.copy()
    if isinstance(spec.get("env"), dict):
        env.update({str(k): str(v) for k, v in spec["env"].items()})

    t0 = time.monotonic()
    try:
        proc = subprocess.Popen(
            [cmd, *args],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except Exception as exc:
        return {"ok": False, "status": "spawn_error", "error": str(exc)}

    out_lines: list[str] = []
    err_lines: list[str] = []

    def reader(stream, buf):
        try:
            for ln in stream:
                buf.append(ln.strip())
                if len(buf) > 80:
                    break
        except Exception:
            pass

    threading.Thread(target=reader, args=(proc.stdout, out_lines), daemon=True).start()
    threading.Thread(target=reader, args=(proc.stderr, err_lines), daemon=True).start()

    server_info = None
    tools: list[dict[str, Any]] = []
    got_init = False
    try:
        assert proc.stdin is not None
        proc.stdin.write(json.dumps({
            "jsonrpc": "2.0", "id": 1, "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05", "capabilities": {},
                "clientInfo": {"name": "canopy-os", "version": "2.0.0"},
            },
        }) + "\n")
        proc.stdin.flush()
        dl = time.monotonic() + timeout
        while time.monotonic() < dl:
            for ln in list(out_lines):
                if not ln.startswith("{"):
                    continue
                try:
                    msg = json.loads(ln)
                except Exception:
                    continue
                if msg.get("id") == 1 and not got_init and "result" in msg:
                    got_init = True
                    server_info = msg["result"].get("serverInfo")
                    try:
                        proc.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
                        proc.stdin.write(json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}) + "\n")
                        proc.stdin.flush()
                    except Exception:
                        pass
                elif msg.get("id") == 2 and "result" in msg:
                    tools = [
                        {
                            "name": t.get("name", ""),
                            "description": (t.get("description") or "")[:320],
                            "inputSchema": t.get("inputSchema", {}),
                        }
                        for t in msg["result"].get("tools", [])
                    ]
                    break
            if tools or (got_init and proc.poll() is not None):
                break
            time.sleep(0.1)
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=1.5)
        except Exception:
            try:
                proc.kill()
            except Exception:
                pass

    elapsed_ms = int((time.monotonic() - t0) * 1000)
    # Persist probe result into mcp_probe_cache.json
    try:
        cache = json.loads(PROBE_CACHE.read_text(encoding="utf-8")) if PROBE_CACHE.is_file() else {"probes": []}
        key = f"{source}:{name}"
        rec = {
            "key": key, "name": name, "source": source,
            "probe": "handshake_ok" if got_init else "handshake_failed",
            "elapsed_ms": elapsed_ms, "server_info": server_info,
            "tools_count": len(tools) if tools else None,
            "stderr_tail": " | ".join(err_lines[-3:])[:280],
        }
        probes = [p for p in cache.get("probes", []) if p.get("key") != key]
        probes.append(rec)
        cache["probes"] = probes
        PROBE_CACHE.write_text(json.dumps(cache, indent=2, ensure_ascii=False), encoding="utf-8")
    except Exception:
        pass

    return {
        "ok": got_init,
        "status": "handshake_ok" if got_init else "handshake_failed",
        "elapsed_ms": elapsed_ms,
        "server_info": server_info,
        "tools_count": len(tools),
        "tools": tools,
        "stderr": " | ".join(err_lines[-3:])[:400],
    }


# ---------- API Models ----------
class RouteReq(BaseModel):
    query: str


class ProbeReq(BaseModel):
    source: str
    name: str
    timeout: float = 12.0


class PathReq(BaseModel):
    path: str


class LaunchReq(BaseModel):
    app_id: str


class QuarantineReq(BaseModel):
    name: str


# ---------- Routes ----------
@app.get("/api/health")
def api_health() -> dict[str, Any]:
    return {"ok": True, "engine": "Canopy OS v2", "watching": len(WATCH_PATHS)}


@app.get("/api/catalog")
def api_catalog(refresh: bool = False) -> dict[str, Any]:
    return _get_catalog(force=refresh)


@app.get("/api/item")
def api_item(id: str) -> dict[str, Any]:
    it = _find_item(id)
    if not it:
        raise HTTPException(status_code=404, detail="Item not found")
    return scanner.read_item_document(it)


@app.post("/api/route")
def api_route(req: RouteReq, request: Request) -> dict[str, Any]:
    _check_local_origin(request)
    return scanner.route_task(req.query, _get_catalog(False))


@app.post("/api/mcp/probe")
async def api_mcp_probe(req: ProbeReq, request: Request) -> dict[str, Any]:
    _check_local_origin(request)
    timeout = max(3.0, min(25.0, req.timeout))
    res = await asyncio.to_thread(_run_mcp_probe_sync, req.source, req.name, timeout)
    await asyncio.to_thread(_get_catalog, True)
    _broadcast("catalog_updated", {"reason": "mcp_probe", "server": f"{req.source}:{req.name}"})
    return res


@app.post("/api/action/rescan")
async def api_rescan(request: Request) -> dict[str, Any]:
    _check_local_origin(request)
    cat = await asyncio.to_thread(_get_catalog, True)
    _broadcast("catalog_updated", {"catalog_hash": cat["catalog_hash"], "total_items": cat["stats"]["total_items"]})
    return {"ok": True, "stats": cat["stats"], "generated_at": cat["generated_at"]}


@app.post("/api/action/open-path")
def api_open_path(req: PathReq, request: Request) -> dict[str, Any]:
    _check_local_origin(request)
    p = pathlib.Path(req.path)
    if not p.exists() or not scanner.is_safe_path(p):
        raise HTTPException(status_code=400, detail="Path does not exist or is outside allowed roots")
    target = p.parent if p.is_file() else p
    subprocess.Popen(["explorer.exe", str(target)], creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return {"ok": True, "opened": str(target)}


@app.post("/api/action/launch-app")
def api_launch_app(req: LaunchReq, request: Request) -> dict[str, Any]:
    _check_local_origin(request)
    apps = {a["id"]: a for a in scanner.discover_desktop_apps()}
    app_info = apps.get(req.app_id)
    if not app_info:
        raise HTTPException(status_code=404, detail="Unknown allowlisted app")
    if not app_info["installed"] or not app_info["path"]:
        raise HTTPException(status_code=400, detail=f"{app_info['name']} is not installed yet")
    target = app_info["path"]
    if target.startswith("shell:"):
        subprocess.Popen(["explorer.exe", target])
    elif target.lower().endswith(".lnk"):
        os.startfile(target)  # type: ignore[attr-defined]
    else:
        subprocess.Popen([target], close_fds=True)
    return {"ok": True, "launched": app_info["name"]}


@app.post("/api/action/sync-skills")
async def api_sync_skills(request: Request) -> dict[str, Any]:
    _check_local_origin(request)
    def _do_sync():
        import power_hub  # type: ignore
        sync_res = power_hub.sync_skills()
        idx_script = AGENT_MANGER / "build_tool_index.py"
        if idx_script.is_file():
            subprocess.run([sys.executable, str(idx_script)], capture_output=True, text=True, timeout=30)
        return sync_res
    res = await asyncio.to_thread(_do_sync)
    cat = await asyncio.to_thread(_get_catalog, True)
    _broadcast("catalog_updated", {"catalog_hash": cat["catalog_hash"], "reason": "sync_skills"})
    return {"ok": True, "sync": res, "total_items": cat["stats"]["total_items"]}


@app.post("/api/action/quarantine")
async def api_quarantine(req: QuarantineReq, request: Request) -> dict[str, Any]:
    _check_local_origin(request)
    nm = pathlib.Path(req.name).name
    if not nm or nm != req.name or nm.startswith("."):
        raise HTTPException(status_code=400, detail="Invalid skill name")
    roots = [
        HOME / ".gemini" / "config" / "skills",
        HOME / ".agents" / "skills",
        HOME / ".claude" / "skills",
        HOME / ".codex" / "skills",
    ]
    ts = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = QUARANTINE_ROOT / f"{ts}__{nm}"
    moved = []
    for r in roots:
        p = r / nm
        if not os.path.lexists(p):
            continue
        try:
            os.readlink(p)
            is_link = True
        except OSError:
            is_link = False
        if is_link:
            subprocess.run(["cmd", "/c", "rmdir", str(p)], capture_output=True, text=True)
            moved.append(f"unlinked:{r.name}/{nm}")
        elif p.is_dir():
            dest.mkdir(parents=True, exist_ok=True)
            shutil.move(str(p), str(dest / r.parent.name))
            moved.append(f"moved:{r.parent.name}/{nm}")
    if not moved:
        raise HTTPException(status_code=404, detail="Skill not found")
    cat = await asyncio.to_thread(_get_catalog, True)
    _broadcast("catalog_updated", {"catalog_hash": cat["catalog_hash"], "reason": "quarantine"})
    return {"ok": True, "actions": moved, "backup": str(dest)}


@app.get("/api/stream")
async def api_stream(request: Request) -> StreamingResponse:
    q: asyncio.Queue[str] = asyncio.Queue(maxsize=16)
    _SUBSCRIBERS.add(q)

    async def gen():
        try:
            yield f"event: connected\ndata: {json.dumps({'watching': len(WATCH_PATHS)})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(q.get(), timeout=20.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            _SUBSCRIBERS.discard(q)

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


# Serve built Vite React frontend
if (WEB_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(WEB_DIST / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404)
    cand = WEB_DIST / full_path
    if full_path and cand.is_file():
        return FileResponse(str(cand))
    idx = WEB_DIST / "index.html"
    if idx.is_file():
        return FileResponse(str(idx))
    return JSONResponse({"status": "Frontend not built yet. Run npm run build inside web/."})


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=4173, log_level="warning")
