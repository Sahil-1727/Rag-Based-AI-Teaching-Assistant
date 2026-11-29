#!/bin/sh
set -eu
if [ ! -f "$CHROMA_PATH/chroma.sqlite3" ]; then
  : "${INDEX_PASSPHRASE:?Set INDEX_PASSPHRASE in Render environment}"
  mkdir -p "$CHROMA_PATH"
  printf '%s' "$INDEX_PASSPHRASE" | openssl enc -d -aes-256-cbc -pbkdf2 -pass stdin -in /app/coursewise-index.tar.gz.enc | tar -xzf - -C "$CHROMA_PATH"
fi
exec uvicorn backend.app:app --host 0.0.0.0 --port "${PORT:-10000}"
