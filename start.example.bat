@echo off
cd /d "%~dp0"
rem ============================================================
rem  SALIN file ini jadi start.bat, lalu isi nilainya.
rem  start.bat TIDAK di-upload ke GitHub (berisi data pribadi).
rem ============================================================
set "BOT_NUMBER=628xxxxxxxxxx"
set "OWNER=628xxxxxxxxxx"
set "OWNER_LID="
set "PIXIV_COOKIE="
set "GDL_COOKIES=%~dp0cookies.txt"
set "SAUCENAO_API_KEY="
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0batas-ram.ps1"
pause
