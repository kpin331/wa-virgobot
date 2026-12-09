#!/usr/bin/env bash
# ============================================================
#  SALIN file ini jadi start.sh, lalu isi nilainya.
#  start.sh TIDAK di-upload ke GitHub (berisi data pribadi).
# ============================================================
cd "$(dirname "$0")" || exit 1

export BOT_NUMBER='628xxxxxxxxxx'   # nomor bot, format 62xxx
export OWNER='628xxxxxxxxxx'        # nomor owner, format 62xxx
export OWNER_LID=''                 # LID owner, boleh dikosongkan
export PIXIV_COOKIE=''              # boleh dikosongkan
export GDL_COOKIES="$HOME/stickerbot/cookies.txt"
export SAUCENAO_API_KEY=''          # boleh dikosongkan

exec node virgobot8.js
