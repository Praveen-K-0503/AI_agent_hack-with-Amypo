@echo off
setlocal

title AMYPO Campus - Multi-Agent & Portal Data Seeder

echo =====================================================================
echo   AMYPO Campus: Multi-Agent Traffic & Portal Data Seeder
echo =====================================================================
echo.

set ROOT_DIR=%~dp0
set VENV_PY=%ROOT_DIR%.venv\Scripts\python.exe

if exist "%VENV_PY%" (
    set "PY_CMD=%VENV_PY%"
) else (
    where py >nul 2>nul
    if %errorlevel% equ 0 (
        set "PY_CMD=py -3.11"
    ) else (
        set "PY_CMD=python"
    )
)

cd /d "%ROOT_DIR%backend"
echo [1/2] Seeding Student & Faculty Portal demo records...
%PY_CMD% scripts\seed_portal_demo.py
echo [2/2] Streaming simulated multi-agent traffic...
%PY_CMD% scripts\seed_data.py
pause
