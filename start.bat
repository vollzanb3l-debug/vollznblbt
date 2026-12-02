@echo off
setlocal enabledelayedexpansion
title Vollzanbel Bot - WhatsApp Assistant

cd /d "%~dp0"

echo ==============================================================
echo              VOLLZANBEL BOT - WINDOWS LAUNCHER
echo ==============================================================
echo.

REM 1. Daftarkan path Python, Pip, dan FFmpeg ke sesi PATH saat ini
set "PATH=%PATH%;%LOCALAPPDATA%\Programs\Python\Python313\Scripts;%LOCALAPPDATA%\Programs\Python\Python313;%LOCALAPPDATA%\Programs\Python\Python312\Scripts;%LOCALAPPDATA%\Programs\Python\Python312;%LOCALAPPDATA%\Programs\Python\Python311\Scripts;%LOCALAPPDATA%\Programs\Python\Python311;%LOCALAPPDATA%\Programs\Python\Launcher;%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0.1-essentials_build\bin"

REM 2. Periksa apakah Node.js terpasang
where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js belum terpasang di komputer Anda!
    echo Silakan unduh dan pasang Node.js LTS dari: https://nodejs.org/
    echo.
    pause
    exit /b 1
)

REM 3. Periksa berkas .env
if not exist ".env" (
    if exist ".env.example" (
        echo [INFO] Berkas .env belum ditemukan. Menyalin dari .env.example...
        copy /y ".env.example" ".env" >nul
        echo [INFO] Berkas .env berhasil dibuat.
        echo [PENTING] Silakan buka file .env dan isi OWNER_NUMBER dengan nomor WhatsApp Anda.
        echo.
    )
)

REM 4. Periksa node_modules
if not exist "node_modules" (
    echo [INFO] Dependensi npm belum terpasang. Menjalankan npm install...
    call npm install
    if %ERRORLEVEL% NEQ 0 (
        echo [ERROR] Gagal memasang dependensi npm.
        pause
        exit /b 1
    )
    echo.
)

REM 5. Periksa dan pasang yt-dlp jika belum ada
where yt-dlp >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [INFO] Memeriksa ketersediaan yt-dlp via Python pip...
    py -m yt_dlp --version >nul 2>&1
    if %ERRORLEVEL% NEQ 0 (
        echo [INFO] Mengunduh dan memasang yt-dlp via pip...
        py -m pip install -U "yt-dlp[default]"
    )
)

REM 6. Periksa dan pasang FFmpeg jika belum ada
where ffmpeg >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    if not exist "%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.0.1-essentials_build\bin\ffmpeg.exe" (
        echo [INFO] Mengunduh dan memasang FFmpeg via winget...
        winget install Gyan.FFmpeg.Essentials --accept-source-agreements --accept-package-agreements
    )
)

echo ==============================================================
echo [INFO] Memulai Vollzanbel Bot...
echo [TIPS] Tekan Ctrl + C di jendela ini jika ingin mematikan bot.
echo ==============================================================
echo.

:run_loop
node index.js
set "EXIT_CODE=%ERRORLEVEL%"

if "%EXIT_CODE%"=="0" (
    echo.
    echo [INFO] Bot melakukan restart otomatis dalam 3 detik...
    timeout /t 3 /nobreak >nul
    goto run_loop
) else (
    echo.
    echo [WARNING] Bot berhenti dengan kode keluar %EXIT_CODE%.
    echo Tekan sembarang tombol untuk menjalankan ulang, atau tutup jendela ini.
    pause >nul
    goto run_loop
)
