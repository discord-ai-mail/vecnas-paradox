# Cinematic video assets

Place the three approved Google Flow exports in this directory using these exact filenames:

| Scene | Required file | Used in |
|---|---|---|
| 01 — Hawkins Clock | `hawkins-clock-intro.mp4` | Entry portal hero |
| 02 — Rift Awakening | `rift-awakening.mp4` | Round-state transition overlay |
| 03 — Upside Down Stage | `upside-down-stage-loop.mp4` | Projector/stage background loop |

Optional matching poster images (JPEG):
- `hawkins-clock-intro.jpg`
- `rift-awakening.jpg`
- `upside-down-stage-loop.jpg`

## Export recommendations
- MP4, H.264 video, 1920×1080, 16:9.
- 24 or 30 fps; avoid variable frame rate if possible.
- Keep audio muted/removed; website sound is controlled separately.
- Aim for a reasonable bitrate (roughly 6–10 Mbps for 1080p) and keep each file optimized for event Wi-Fi.
- Scene 03 should have a seamless loop. The site repeats it continuously.

The video component respects reduced-motion preferences and keeps interface content above the footage. If an MP4 is absent, the surrounding CSS atmosphere remains visible.
