@echo off
cd /d "%~dp0.."
set "PATH=%ProgramFiles%\GitHub CLI;%~dp0..\.local\gh\bin;%ProgramFiles%\Git\cmd;%LocalAppData%\Programs\Git\cmd;%PATH%"
set ASTRO_TELEMETRY_DISABLED=1
for /f "tokens=2,*" %%A in ('reg query "HKLM\SOFTWARE\GitForWindows" /v InstallPath 2^>nul') do set "PATH=%%B\cmd;%PATH%"
for /f "tokens=2,*" %%A in ('reg query "HKCU\SOFTWARE\GitForWindows" /v InstallPath 2^>nul') do set "PATH=%%B\cmd;%PATH%"
if not defined HTTPS_PROXY for /f "tokens=*" %%P in ('powershell.exe -NoProfile -Command "$p=Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'; if($p.ProxyEnable -and $p.ProxyServer -match '^127\.0\.0\.1:\d+$'){ 'http://'+$p.ProxyServer }"') do set "HTTPS_PROXY=%%P"
if not exist node_modules call npm.cmd ci
