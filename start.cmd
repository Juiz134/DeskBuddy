@echo off
rem Funke starten: richtet beim ersten Mal die Python-Umgebung (.venv) ein,
rem danach laeuft Funke ohne Konsolenfenster. Protokoll: %LOCALAPPDATA%\DeskBuddy\deskbuddy.log
rem "start.cmd debug" (bzw. debug.cmd) startet mit Konsole und Entwicklerwerkzeugen.
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo Richte Python-Umgebung ein ...
  py -3 -m venv .venv || goto :fail
)
fc /b requirements.txt .venv\req.stamp >nul 2>&1
if errorlevel 1 (
  echo Installiere Pakete ...
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto :fail
  copy /y requirements.txt .venv\req.stamp >nul
)

if /i "%~1"=="debug" (
  ".venv\Scripts\python.exe" funke.pyw --debug
  pause
  exit /b 0
)
start "" ".venv\Scripts\pythonw.exe" funke.pyw
exit /b 0

:fail
echo.
echo Einrichtung fehlgeschlagen - siehe Meldungen oben.
pause
exit /b 1
