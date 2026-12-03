@echo off
chcp 65001 >nul
title Journal des arrets SBC
cd /d "%~dp0"
where py >nul 2>nul && (py app.py & goto :fin)
where python >nul 2>nul && (python app.py & goto :fin)
echo.
echo Python n est pas installe sur ce PC.
echo Installez-le depuis https://www.python.org/downloads/
echo en cochant la case "Add python.exe to PATH", puis relancez ce fichier.
echo.
:fin
pause
