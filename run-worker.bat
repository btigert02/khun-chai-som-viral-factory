@echo off
chcp 65001 >nul
title Khun Chai Som - Local Flow Worker (Port 4100)
echo ==================================================================
echo 🐱 กำลังเปิด Local Flow Worker สำหรับเชื่อมเว็บออนไลน์ / localhost...
echo    อย่าเพิ่งปิดหน้าต่างนี้ระหว่างสร้างคลิป 1080p อัตโนมัติ
echo ==================================================================
cd /d "%~dp0"
npm.cmd run flow-worker
pause
