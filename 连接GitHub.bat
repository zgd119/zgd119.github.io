@echo off
setlocal
call "%~dp0editor\env.bat"
gh auth status || gh auth login -h github.com -p https --web --clipboard
if errorlevel 1 goto end
node --input-type=module -e "import {connect} from './editor/publish.mjs'; console.log(await connect())"
:end
pause
