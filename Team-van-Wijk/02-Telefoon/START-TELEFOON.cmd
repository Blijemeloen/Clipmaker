@echo off
setlocal
title Team van Wijk V27 - Android
pushd "%~dp0" || exit /b 1
node "Programma\monitor.cjs"
popd
pause
