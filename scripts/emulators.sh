#!/usr/bin/env bash
# Menjalankan Firebase Emulator Suite (Auth, Firestore, Functions) untuk project demo-jualokal.
# Tidak butuh akun Firebase. Data emulator disimpan di .emulator-data/ (diabaikan git)
# supaya akun uji tidak hilang setiap restart.
set -euo pipefail
cd "$(dirname "$0")/.."

npm --prefix functions run build

DATA_DIR=.emulator-data
ARGS=(emulators:start --project demo-jualokal --export-on-exit="$DATA_DIR")
if [ -f "$DATA_DIR/firebase-export-metadata.json" ]; then
  ARGS+=(--import="$DATA_DIR")
fi

exec functions/node_modules/.bin/firebase "${ARGS[@]}"
