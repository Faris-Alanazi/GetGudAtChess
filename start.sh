#!/usr/bin/env bash
# Starts GetGudAtChess on Mac or Linux:  bash start.sh
# Keep this window open while you use the app. Press Ctrl+C here to stop it.

cd "$(dirname "$0")" || exit 1
cd app || { echo "The app folder was not found next to this file."; exit 1; }

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is missing. Install it from nodejs.org, then start this file again."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "First start: installing the libraries. This takes a few minutes."
  if ! npm install; then
    echo "The libraries could not be installed. Check your internet connection, then start this file again."
    exit 1
  fi
fi

echo "Starting GetGudAtChess. Keep this window open while you use the app."
echo "Press Ctrl+C in this window to stop it."

URL="http://localhost:5173"
# Open the browser after a few seconds, in the background. Mac uses "open", Linux uses "xdg-open".
if [ "$(uname)" = "Darwin" ] && command -v open >/dev/null 2>&1; then
  (sleep 4; open "$URL") >/dev/null 2>&1 &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 4; xdg-open "$URL") >/dev/null 2>&1 &
fi

npm run dev -- --port 5173 --strictPort
echo "The app has stopped. If it says the port is already in use, the app is already open in another window."
