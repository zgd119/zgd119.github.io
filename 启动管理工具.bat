@echo off
setlocal
call "%~dp0editor\env.bat"
node editor/server.mjs --open
pause
