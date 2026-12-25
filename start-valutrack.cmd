@echo off
rem Starts ValuTrack on this PC and opens it in your browser. Close this window to stop it.
cd /d "%~dp0"
start "" /b cmd /c "ping -n 5 127.0.0.1 >nul & start http://localhost:8765"
"%USERPROFILE%\.venvs\finance\Scripts\python.exe" -m uvicorn app.main:app --port 8765
pause
