@echo off
rem Double-click to start SlideStudio. Works from any folder.
title SlideStudio
if not exist "%~dp0server\serve.ps1" (
    echo Unzip the whole folder first: right-click the zip and choose "Extract All".
    pause
    exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server\serve.ps1"
if errorlevel 1 pause
