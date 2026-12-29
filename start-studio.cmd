@echo off
title Agent Studio 3D - Antigravity & Codex Command Center
echo ============================================================
echo   AGENT STUDIO 3D - Production Launcher
echo   App URL : http://127.0.0.1:4747
echo   (Nhan Ctrl+C hoac dong cua so nay de tat Server)
echo ============================================================
cd /d "%~dp0"
node scripts\launch-production.mjs
pause
