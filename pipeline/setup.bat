@echo off
rem Eenmalige installatie van de ClipMaker-pipeline (Windows).
setlocal
cd /d "%~dp0"

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (where python >nul 2>nul && set "PY=python")
if not defined PY (
  echo Python niet gevonden. Installeer Python 3.11 of 3.12:
  echo   winget install Python.Python.3.12
  echo Sluit daarna dit venster en start setup.bat opnieuw.
  pause
  exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
  echo Virtuele omgeving maken in .venv ...
  %PY% -m venv .venv || (echo Maken van .venv mislukt. & pause & exit /b 1)
)

echo Pakketten installeren (kan een paar minuten duren) ...
".venv\Scripts\python.exe" -m pip install --upgrade pip
".venv\Scripts\python.exe" -m pip install -r requirements.txt || (echo Installeren mislukt. & pause & exit /b 1)

where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo.
  echo LET OP: ffmpeg is niet gevonden. Installeer het met:
  echo   winget install Gyan.FFmpeg
  echo en open daarna een NIEUW venster, zodat ffmpeg gevonden wordt.
) else (
  echo ffmpeg gevonden.
)

echo.
echo Installatie klaar. Start nu maak-clips.bat
pause
