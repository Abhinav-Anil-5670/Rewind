#!/usr/bin/env bash
# On a disposable emulator, show a populated Recently Played widget. Start
# from a paused, freshly launched Rewind with no active foreground service.
# Choose a *different* synthetic track longer than 30 seconds.
set -euo pipefail
serial=${1:?Pass an emulator serial}
x=${2:?Card center X in pixels}
y=${3:?Card center Y in pixels}
title=${4:?Expected synthetic track title}
[[ $serial =~ ^emulator-[0-9]+$ && $x =~ ^[0-9]+$ && $y =~ ^[0-9]+$ ]] || exit 2
device() { adb -s "$serial" shell "$@"; }
pkg=app.rewind.player
before=$(device pidof "$pkg")
device am kill "$pkg"
sleep 3
if device pidof "$pkg" >/dev/null; then
  echo "Process retained. Cannot test eviction with an active service." >&2
  exit 2
fi
device input tap "$x" "$y"
sleep 7
after=$(device pidof "$pkg")
[[ -n $before && -n $after && $before != "$after" ]]
# Inspect the foreground session only. Never log the complete device history.
session=$(device dumpsys media_session)
grep -m1 'state=PlaybackState' <<<"$session" | grep -qF 'PLAYING(3)'
grep -m1 'metadata: size' <<<"$session" | grep -qF "description=$title,"
echo "PASS: absent process, new PID, expected song playing"
