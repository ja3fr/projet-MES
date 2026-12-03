@echo off
chcp 65001 >nul
title Retirer les donnees fictives
cd /d "%~dp0"
set "CODE=import sqlite3;c=sqlite3.connect(r'donnees\arrets.db');n=c.execute('delete from arrets where id like ?',('demo-%%',)).rowcount;c.commit();print(n,'arrets fictifs retires. Vos vrais arrets ne sont pas touches.')"
where py >nul 2>nul && (py -c "%CODE%" & goto :fin)
where python >nul 2>nul && (python -c "%CODE%" & goto :fin)
echo Python n est pas installe sur ce PC.
:fin
echo.
echo Actualisez la page du journal avec la touche F5.
pause
