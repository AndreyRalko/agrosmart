@echo off
cd /d "%~dp0"

echo Backend:  http://127.0.0.1:8001
echo Frontend: http://localhost:3000
echo.

start "AgroSmart backend" /D "%~dp0backend-main" cmd /k "venv\Scripts\python.exe manage.py migrate --noinput && venv\Scripts\python.exe manage.py runserver 127.0.0.1:8001"
start "AgroSmart frontend" /D "%~dp0frontend-main" cmd /k npm run dev
