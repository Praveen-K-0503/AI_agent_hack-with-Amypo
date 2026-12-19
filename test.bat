@echo off
setlocal

title AURA - Test Suite & Benchmark Evaluator

echo =====================================================================
echo   AURA: Test Suite & Benchmark Evaluator
echo =====================================================================
echo.

set ROOT_DIR=%~dp0
set VENV_PY=%ROOT_DIR%.venv\Scripts\python.exe

if not exist "%VENV_PY%" (
    echo [ERROR] Virtual environment python not found at: %VENV_PY%
    pause
    exit /b 1
)

cd /d "%ROOT_DIR%backend"

echo [1/2] Running PyTest Test Suite...
"%VENV_PY%" -m pytest test_api.py test_sec_ops.py test_websockets.py -v

echo.
echo [2/2] Running Benchmark Evaluation Harness...
"%VENV_PY%" scripts\evaluate_harness.py

echo.
echo Evaluation complete! Report saved to docs\EVALUATION_REPORT.md
pause
