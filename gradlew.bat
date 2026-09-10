@echo off
setlocal
pushd "%~dp0android" || exit /b 1
call gradlew.bat %*
set EXIT_CODE=%ERRORLEVEL%
popd
exit /b %EXIT_CODE%
