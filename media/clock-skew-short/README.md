# TIMELINE CORRUPTED — clock-skew short (9:16, 6 s)

A 6-second vertical cold open about NTP clock drift destroying an incident-response timeline.
Rendered procedurally (canvas → headless Chromium → ffmpeg) so every word and digit is exact.
It is CG built to emulate the Alexa Mini LF / 40mm anamorphic look, not camera footage.

| File | What it is |
|---|---|
| `timeline-corrupted_clean_9x16.mp4` | Master. Bottom-right PiP quadrant and lower-centre caption strip left dark, per the brief. |
| `timeline-corrupted_captioned_9x16.mp4` | Ready-to-post cut with burned-in captions in the reserved strip. |
| `cover_9x16.jpg` | Thumbnail / cover (alert-banner hold, frame 175). |
| `build.sh`, `render/` | Full source: `render/scene.js` (picture), `render/audio.py` (sound), `render/captions.py`. |

**Specs:** 1080×1920, 30 fps, 180 frames, H.264 High (BT.709), AAC 48 kHz, −14.5 LUFS integrated, −1.8 dBTP.

## Shot list as built

| Time | Shot | Picture | Sound |
|---|---|---|---|
| 0.0–1.2 | 1A glide-in | Dolly 7 ft → ~3.3 ft down the cold aisle, focus pull onto three 2U blades, LEDs flicker behind hex mesh, cyan shafts with rising dust | 60 Hz fan hum + transformer buzz |
| 1.2–2.0 | 1B ignition | Three glass HUD panels scan-reveal upward at 20% / 38% / 55% of frame. `SRV-01 \| 14:04:12`, `SRV-02 \| 14:01:09` (amber→red flicker), `SRV-03 \| 13:57:44`. Milliseconds tick out of cadence. Cyan bounce on bezels and screws | 3 relay clicks at 1.20 s; L/C/R out-of-sync ticks from 1.40 s |
| 2.0–3.2 | 2A macro | Hard cut (frame 60) to SRV-02 glass with a thin focal plane. At 2.30 s the digits tear 5 px right with RGB trails, then snap to `#FF2A3C`. Red floods the steel and glints off the torx screws | Data-rip glitch + 40 Hz sub drop at 2.0 s; snap accent at 2.33 s |
| 3.2–4.0 | 2B log cascade | 10% push-in. Syslog waterfall behind the glass; `[14:01:09] DATA_EXFIL_COMPLETE` slides **above** `[14:04:12] AUTH_LOGIN_SUCCESS`. Dust drifts through the red beam | HF data chatter |
| 4.0–5.2 | 3A timeline collapse | Hard cut (frame 120), 4° Dutch tilt. Panels fracture into crimson bars that miss the white `UTC REF` axis and jitter | Magnetic-lock whoosh; metallic clanks as the bars miss |
| 5.2–6.0 | 3B alert lock | Tilt snaps level. `TIMELINE CORRUPTED` / `CLOCK SKEW > 5 MIN \| LOGS INADMISSIBLE` locks in the upper third. One heavy pulse at 5.5 s, then holds | Low sine double-ping at 5.2 s → analog tension drone, left open for the next scene |

The skew is internally consistent: SRV-02 is 3 min 03 s behind SRV-01 (the log line `System clock wrong by 183.4 s` matches), and SRV-03 is 6 min 28 s behind, which is where "> 5 MIN" comes from.

## Posting kit

**Narrator VO for the PiP (~6 s, fast read):**
> "Three servers. Three clocks — six minutes apart. Now your logs say the data left *before* anyone logged in."

**Hook / title options**
1. Your logs say the breach happened *before* the login.
2. 6 minutes of clock drift just wrecked this investigation.
3. The most boring setting in your SOC can sink your case.

**Caption**
> Three servers, three different times. When clocks drift, your SIEM sorts events into an order that can't have happened, and your incident timeline stops being trustworthy evidence.
> Fix: point every host at the same NTP/chrony source, log in UTC, and alert on offset > 1 s.
> Would your logs hold up? 👇

**Hashtags:** #cybersecurity #infosec #DFIR #incidentresponse #SOC #blueteam #digitalforensics #NTP #sysadmin

**Tips that tend to help short-form reach**
- Upload the captioned cut natively; most viewers watch muted.
- The open drone tail loops cleanly back into the hum, so rewatches feel seamless.
- Pin the "Fix:" line as the first comment. Practical takeaways get saved and shared.
- Use `cover_9x16.jpg` as the cover so the grid shows the banner, not a dark corridor.

## Rebuild

```bash
./build.sh                 # renders 180 frames (~4 min), sound, captions, both cuts, cover
SKIP_FRAMES=1 ./build.sh   # re-encode only
```

Requires Node + Playwright (Chromium), Python 3 with numpy and Pillow, ffmpeg, and the JetBrains Mono and Inter fonts.
