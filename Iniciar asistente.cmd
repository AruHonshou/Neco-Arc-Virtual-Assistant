@echo off
cd /d "%~dp0"
if not exist "node_modules\three" call npm install
if not exist "node_modules\electron\dist\electron.exe" node "node_modules\electron\install.js"
if not exist "node_modules\electron\dist\electron.exe" (
  echo No se pudo preparar Electron. Revisa la conexion e intentalo de nuevo.
  pause
  exit /b 1
)
start "" "node_modules\electron\dist\electron.exe" .
