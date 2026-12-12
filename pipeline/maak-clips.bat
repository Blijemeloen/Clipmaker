@echo off
rem Start de ClipMaker-pipeline. Dubbelklik, of: maak-clips.bat "https://youtu.be/..." -n 5
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
  echo Eerst setup.bat uitvoeren.
  pause
  exit /b 1
)

".venv\Scripts\python.exe" -m clipmaker %*
set "RC=%ERRORLEVEL%"

rem Venster open laten als het script met dubbelklik is gestart.
if "%~1"=="" pause
exit /b %RC%
