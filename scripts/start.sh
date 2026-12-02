#!/bin/bash
# ========================================================
# Script Auto-Restart & Setup Bot Vollzanbel untuk Termux (Android)
# ========================================================

cd "$(dirname "$0")/.." || exit 1

echo "=============================================================="
echo "          VOLLZANBEL BOT - TERMUX (ANDROID) LAUNCHER          "
echo "=============================================================="
echo ""

# 1. Periksa ketersediaan Node.js
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js belum terpasang di Termux!"
  echo "Jalankan: pkg update && pkg install nodejs -y"
  exit 1
fi

# 2. Periksa berkas .env
if [ ! -f ".env" ]; then
  if [ -f ".env.example" ]; then
    echo "[INFO] Berkas .env belum ditemukan. Menyalin dari .env.example..."
    cp .env.example .env
    echo "[INFO] Berkas .env berhasil dibuat. Silakan sesuaikan OWNER_NUMBER."
  fi
fi

# 3. Periksa node_modules
if [ ! -d "node_modules" ]; then
  echo "[INFO] Dependensi npm belum terpasang. Menjalankan npm install..."
  npm install
  if [ $? -ne 0 ]; then
    echo "[ERROR] Gagal memasang dependensi npm."
    exit 1
  fi
  echo ""
fi

# 4. Periksa yt-dlp
if ! command -v yt-dlp >/dev/null 2>&1; then
  echo "[INFO] yt-dlp belum terdeteksi. Memasang via pip..."
  pkg install python -y >/dev/null 2>&1
  pip install -U "yt-dlp[default]"
fi

# 5. Periksa ffmpeg & ffprobe
if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "[INFO] ffmpeg/ffprobe belum terpasang. Memasang via pkg..."
  pkg install ffmpeg -y
fi

echo "=============================================================="
echo "[INFO] Memulai Vollzanbel Bot di Termux..."
echo "[TIPS] Tekan Ctrl + C untuk mematikan bot."
echo "=============================================================="
echo ""

while true; do
  node index.js
  EXIT_CODE=$?
  if [ $EXIT_CODE -eq 0 ]; then
    echo "[Vollzanbel Bot] Melakukan restart otomatis dalam 3 detik..."
    sleep 3
  else
    echo "[WARNING] Bot berhenti dengan kode keluar: $EXIT_CODE."
    echo "[Vollzanbel Bot] Menunggu 5 detik sebelum mencoba menjalankan ulang..."
    sleep 5
  fi
done

