@echo off
title Canopy OS v2 — 3D Skill Tree Control Plane
cd /d "%~dp0"
echo Starting Canopy OS v2 backend on http://127.0.0.1:4173 ...
start "Canopy OS Server" /min python "%~dp0server.py"
timeout /t 2 /nobreak >nul
echo Opening Canopy OS v2 in browser...
start "" "http://127.0.0.1:4173"
