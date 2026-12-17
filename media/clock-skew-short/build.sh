#!/usr/bin/env bash
# Rebuilds every deliverable for the "TIMELINE CORRUPTED" short from source.
# Needs: node + playwright (Chromium), python3 + numpy + Pillow, ffmpeg, JetBrains Mono + Inter fonts.
#   ./build.sh            full render (~4 min)
#   SKIP_FRAMES=1 ./build.sh   re-encode only, reusing frames in $WORK/frames
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${WORK:-$HERE/.work}"
mkdir -p "$WORK/frames" "$WORK/caps"

if [[ -z "${SKIP_FRAMES:-}" ]]; then
  rm -f "$WORK"/frames/*.png
  node "$HERE/render/render.js" "$WORK/frames" all
fi
python3 "$HERE/render/audio.py" "$WORK/sfx.wav"
python3 "$HERE/render/captions.py" "$WORK/caps"

VENC=(-c:v libx264 -preset slow -crf 18 -tune grain -profile:v high -level 4.2 -g 30
      -color_primaries bt709 -color_trc bt709 -colorspace bt709)
AENC=(-c:a aac -b:a 256k -ar 48000 -movflags +faststart -t 6)
TOV="scale=out_color_matrix=bt709:out_range=tv,format=yuv420p"
LOUD="loudnorm=I=-14:TP=-2:LRA=11,aresample=48000"

# 1) clean master — PiP + caption safe zones left empty, per the brief
ffmpeg -loglevel error -y -framerate 30 -i "$WORK/frames/f_%04d.png" -i "$WORK/sfx.wav" \
  -filter_complex "[0:v]$TOV[v];[1:a]$LOUD[a]" -map "[v]" -map "[a]" "${VENC[@]}" "${AENC[@]}" \
  "$HERE/timeline-corrupted_clean_9x16.mp4"

# 2) ready-to-post cut — burned-in captions in the lower-centre strip
ffmpeg -loglevel error -y -framerate 30 -i "$WORK/frames/f_%04d.png" -i "$WORK/sfx.wav" \
  -loop 1 -framerate 30 -t 6 -i "$WORK/caps/cap_0.png" \
  -loop 1 -framerate 30 -t 6 -i "$WORK/caps/cap_1.png" \
  -loop 1 -framerate 30 -t 6 -i "$WORK/caps/cap_2.png" \
  -filter_complex "\
[2:v]format=rgba,fade=t=in:st=0.10:d=0.12:alpha=1[c0];\
[3:v]format=rgba,fade=t=in:st=2.00:d=0.08:alpha=1[c1];\
[4:v]format=rgba,fade=t=in:st=4.00:d=0.10:alpha=1[c2];\
[0:v][c0]overlay=0:0:enable='between(t,0.10,1.966)'[v0];\
[v0][c1]overlay=0:0:enable='between(t,2.00,3.966)'[v1];\
[v1][c2]overlay=0:0:enable='gte(t,4.00)',$TOV[v];[1:a]$LOUD[a]" \
  -map "[v]" -map "[a]" "${VENC[@]}" "${AENC[@]}" "$HERE/timeline-corrupted_captioned_9x16.mp4"

# 3) cover / thumbnail (the alert-banner hold)
ffmpeg -loglevel error -y -i "$WORK/frames/f_0175.png" -q:v 2 "$HERE/cover_9x16.jpg"

for f in timeline-corrupted_clean_9x16.mp4 timeline-corrupted_captioned_9x16.mp4; do
  ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames:format=duration,size -of compact "$HERE/$f"
done
