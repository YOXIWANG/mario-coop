@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   mario-coop  local preview
echo   http://127.0.0.1:8080
echo ============================================

set "PY="
where python >nul 2>nul
if not errorlevel 1 set "PY=python"
if not defined PY (
    where py >nul 2>nul
    if not errorlevel 1 set "PY=py -3"
)
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Python38\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python38\python.exe"
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Python39\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python39\python.exe"
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Python310\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python310\python.exe"
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PY if exist "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" set "PY=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not defined PY if exist "C:\Python38\python.exe" set "PY=C:\Python38\python.exe"

start "" http://127.0.0.1:8080/

if defined PY (
    echo Using Python: %PY%
    %PY% -m http.server 8080
    goto :end
)

where node >nul 2>nul
if not errorlevel 1 (
    echo Using Node: node server.js
    node server.js 8080
    goto :end
)

echo No python or node found. You can still open index.html directly.
pause

:end
