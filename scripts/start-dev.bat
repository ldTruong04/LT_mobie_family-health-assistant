@echo off
chcp 65001 >nul
title KHOI DONG HE THONG DEMO N22 - FAMILY HEALTH ASSISTANT
echo ============================================================================
echo   HE THONG QUAN LY SUC KHOE GIA DINH TICH HOP TRO LY AI (NHOM N22 - IUH)
echo ============================================================================
echo.
echo [1/2] Dang khoi dong Backend Server (Port 5001)...
start "N22 - Backend Server (Port 5001)" cmd /k "cd /d "%~dp0..\backend" && npm run dev"

timeout /t 3 /nobreak >nul

echo [2/2] Dang khoi dong Expo Mobile Server (Quet ma QR bang app Expo Go tren dien thoai)...
echo.
echo LUU Y KHI CHAY TREN DIEN THOAI:
echo  - Cung mang Wi-Fi (o nha): Quet thang ma QR ben duoi bang Expo Go (Android) hoac Camera (iOS).
echo  - Khac mang / Wi-Fi truong IUH: Bam Ctrl+C roi chay: npx expo start --tunnel
echo ============================================================================
cd /d "%~dp0..\mobile"
npx expo start
