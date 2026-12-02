@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\backup-vps-local.ps1"
if errorlevel 1 (
  echo.
  echo [GAGAL] Terjadi error saat backup.
  pause
  exit /b 1
)
