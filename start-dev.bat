@echo off
set PATH=C:\Program Files\nodejs;%PATH%
set ELECTRON_RUN_AS_NODE=
cd /d "D:\laezy\laezy IDE\Leazy_IDE"
call npm.cmd run dev
pause