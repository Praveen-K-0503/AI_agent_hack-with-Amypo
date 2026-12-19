@echo off
setlocal

title AMYPO Campus - Test Suite & Benchmark Evaluator

echo =====================================================================
echo   AMYPO Campus: Test Suite & Benchmark Evaluator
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

echo [1/2] Running PyTest Test Suite...
%PY_CMD% -m pytest test_api.py test_sec_ops.py test_websockets.py test_qa.py test_security_upgrade.py -v

echo.
echo [2/2] Running Benchmark Evaluation Harness...
%PY_CMD% scripts\evaluate_harness.py

echo.
echo Evaluation complete! Report saved to docs\EVALUATION_REPORT.md
pause
