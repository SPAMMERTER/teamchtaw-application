@echo off
setlocal
cd /d "%~dp0"
set "BASE=%CD%\"
where node >nul 2>&1 || goto missing_node
where npm.cmd >nul 2>&1 || goto missing_node
where docker >nul 2>&1 || goto missing_docker
docker info >nul 2>&1 || goto docker_stopped

if not exist "chtaw-team-backend\node_modules\.bin\prisma.cmd" (
  echo Installing backend dependencies...
  pushd "chtaw-team-backend"
  call npm.cmd ci || goto failed_pop
  popd
)
if not exist "chtaw-team-backend\.env" (
  pushd "chtaw-team-backend"
  node scripts\setup-local.mjs || goto failed_pop
  popd
  echo First local setup: enter your own SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in the file that opens.
  start /wait "" notepad.exe "%BASE%chtaw-team-backend\.env"
)
pushd "chtaw-team-backend"
call npm.cmd run prisma:generate || goto failed_pop
docker compose -p team-chtaw-partage-local up -d --wait postgres || goto failed_pop
call npm.cmd run db:migrate || goto failed_pop
findstr /R /C:"^SEED_ADMIN_EMAIL=." .env >nul 2>&1
if not errorlevel 1 (
  findstr /R /C:"^SEED_ADMIN_PASSWORD=." .env >nul 2>&1
  if not errorlevel 1 (
    call npm.cmd run db:seed || goto failed_pop
  ) else (
    echo No seed password configured. An existing admin account is required for login.
  )
) else (
  echo No seed email configured. An existing admin account is required for login.
)
popd

if not exist "chtaw-team-pwa\node_modules\.bin\next.cmd" (
  echo Installing PWA dependencies...
  pushd "chtaw-team-pwa"
  call npm.cmd ci || goto failed_pop
  popd
)
if not exist "chtaw-team-pwa\.env.local" copy /Y "chtaw-team-pwa\.env.example" "chtaw-team-pwa\.env.local" >nul
if not exist "node_modules\.bin\vite.cmd" (
  echo Installing showcase dependencies...
  call npm.cmd ci || goto failed
)
if not exist ".env.local" copy /Y ".env.example" ".env.local" >nul

start "Chtaw backend" /D "%BASE%chtaw-team-backend" cmd /k "npm.cmd run dev"
start "Chtaw PWA" /D "%BASE%chtaw-team-pwa" cmd /k "npm.cmd run dev"
start "Chtaw site" /D "%BASE%" cmd /k "npm.cmd run dev -- --host 127.0.0.1"
echo Waiting for local servers...
timeout /t 10 /nobreak >nul
start "" "http://127.0.0.1:3000/"
start "" "http://127.0.0.1:3001/"
echo Site: http://127.0.0.1:3000/
echo PWA:  http://127.0.0.1:3001/
echo API:  http://127.0.0.1:3002/docs
exit /b 0

:failed_pop
popd
:failed
echo Startup stopped because a command failed. Read the error above.
pause
exit /b 1
:missing_node
echo Install Node.js 22.13+ or 24 LTS, then retry.
pause
exit /b 1
:missing_docker
echo Install Docker Desktop, then retry.
pause
exit /b 1
:docker_stopped
echo Start Docker Desktop and wait until its engine is ready, then retry.
pause
exit /b 1
