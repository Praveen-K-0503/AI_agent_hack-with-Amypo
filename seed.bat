@echo off
setlocal

title AURA - Multi-Agent Traffic Simulator

echo =====================================================================
echo   AURA: Multi-Agent Traffic Simulator & Seeder
echo =====================================================================
echo.

set ROOT_DIR=%~dp0
set VENV_PY=%ROOT_DIR%.venv\Scripts\python.exe

if not exist "%VENV_PY%" (
    echo [ERROR] Virtual environment python not found at: %VENV_PY%
    pause
    exit /b 1
)

echo Streaming simulated traffic from ResearchAgent, DeveloperAgent, and OperationsAgent...
cd /d "%ROOT_DIR%backend"
"%VENV_PY%" scripts\seed_data.py
pause
