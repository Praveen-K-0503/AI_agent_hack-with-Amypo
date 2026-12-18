@echo off
setlocal enabledelayedexpansion

title AURA - Autonomous AI Agent Safety & Permission Control System Launcher

echo =====================================================================
echo   AURA: Autonomous AI Agent Safety & Permission Control System
echo   HackWithAMYPO National Hackathon 2026
echo =====================================================================
echo.

set ROOT_DIR=%~dp0
set VENV_PY=%ROOT_DIR%.venv\Scripts\python.exe

if not exist "%VENV_PY%" (
    echo [ERROR] Python virtual environment not found at: %ROOT_DIR%.venv
    echo Please create it first:
    echo   python -m venv .venv
    echo   .\.venv\Scripts\pip install -r backend\requirements.txt
    pause
    exit /b 1
)

echo [1/3] Starting FastAPI Backend on http://127.0.0.1:8000 ...
start "AURA Backend (FastAPI)" cmd /k "cd /d %ROOT_DIR%backend && %VENV_PY% -m uvicorn app.main:app --host 127.0.0.1 --port 8000"

echo [2/3] Starting Vite Frontend on http://localhost:5173 ...
start "AURA Frontend (Vite/React)" cmd /k "cd /d %ROOT_DIR%frontend && npm run dev"

echo.
echo [3/3] Waiting 4 seconds for services to initialize...
timeout /t 4 /nobreak >nul

echo Opening operator console in browser...
start http://localhost:5173

echo.
echo =====================================================================
echo   AURA Services are now running!
echo =====================================================================
echo   - Operator Dashboard:  http://localhost:5173
echo   - Swagger API Docs:    http://127.0.0.1:8000/docs
echo   - Health Check:        http://127.0.0.1:8000/api/v1/health
echo   - Default Login:       admin / admin
echo.
echo   To simulate continuous agent traffic:
echo     Run: seed.bat
echo =====================================================================
echo.
