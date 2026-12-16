@echo off
venv\Scripts\python.exe manage.py migrate --noinput
venv\Scripts\python.exe manage.py runserver 127.0.0.1:8001
