@echo off
setlocal
title Team van Wijk V27.33 - Kantoor
pushd "%~dp0" || exit /b 1
if not exist "Programma\bridge.cjs" goto ontbreekt

if not exist "TeamVanWijk.mq5" goto ontbreekt
node -e "process.exit(Number(process.versions.node.split('.')[0])>=22?0:1)" >nul 2>nul
if errorlevel 1 (
 echo Installeer Node.js 22 of hoger via https://nodejs.org/
 goto einde
)
echo Team van Wijk V27.33
echo Het kantoor wordt gestart.
echo Houd dit venster open. Deel de sleutel niet.
node "Programma\bridge.cjs" --open
goto einde
:ontbreekt
echo Pak de volledige ZIP uit. Laat de map Programma naast START.cmd staan.
:einde
popd
pause
