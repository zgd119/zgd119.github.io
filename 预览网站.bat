@echo off
setlocal
call "%~dp0editor\env.bat"
call npm.cmd run build && call npm.cmd run preview -- --open
pause
