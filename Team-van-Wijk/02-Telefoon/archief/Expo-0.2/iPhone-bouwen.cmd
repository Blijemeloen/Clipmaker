@echo off
cd /d "%~dp0"
echo Vereist Node.js 22+, Expo-account en Apple Developer-lidmaatschap.
echo EAS uploadt de appbron naar Expo voor een interne testbuild.
pause
call npm ci || goto einde
call npx eas-cli@latest login || goto einde
call npx eas-cli@latest init || goto einde
call npx eas-cli@latest device:create || goto einde
call npx eas-cli@latest build --profile preview --platform ios
:einde
pause
