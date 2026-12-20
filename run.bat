@echo off
setlocal enabledelayedexpansion

title AMYPO Campus - Intelligence & Governance Platform Launcher

echo =====================================================================
echo   AMYPO Campus: Unified AI Governance & Campus Intelligence (PS3+PS7)
echo   HackWithAMYPO National Hackathon 2026
echo =====================================================================
echo.

set ROOT_DIR=%~dp0
set VENV_PY=%ROOT_DIR%.venv\Scripts\python.exe

if exist "%VENV_PY%" (
    "%VENV_PY%" -c "import sys" >nul 2>nul
    if %errorlevel% equ 0 (
        set "PY_CMD=%VENV_PY%"
    )
)
if not defined PY_CMD (
    where py >nul 2>nul
    if %errorlevel% equ 0 (
        set "PY_CMD=py -3.11"
    ) else (
        set "PY_CMD=python"
    )
)

echo Using Python: %PY_CMD%
echo [1/3] Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "AMYPO Backend (FastAPI)" cmd /k cd /d "%ROOT_DIR%backend" ^&^& %PY_CMD% -m uvicorn app.main:app --host 127.0.0.1 --port 8000

echo [2/3] Starting Vite Frontend on http://localhost:5173 ...
start "AMYPO Frontend (Vite/React)" cmd /k cd /d "%ROOT_DIR%frontend" ^&^& npm run dev

echo.
echo [3/3] Waiting 4 seconds for services to initialize...
timeout /t 4 /nobreak >nul

echo Opening AMYPO Campus in browser...
start http://localhost:5173

echo.
echo =====================================================================
echo   AMYPO Campus Services are now running!
echo =====================================================================
echo   - Web Platform:        http://localhost:5173
echo   - Swagger API Docs:    http://127.0.0.1:8000/docs
echo   - Health Check:        http://127.0.0.1:8000/api/v1/health
echo.
echo   Demo Accounts:
echo     Admin:    configured via backend\.env (or DB seed)
echo     Faculty:  faculty@aura.edu  /  faculty123
echo     Student:  student@aura.edu  /  student123
echo =====================================================================
echo.
