# Vecna's Paradox — Cinematic Scene Bible

This document is the production source of truth for the first cinematic asset pass. It deliberately keeps generated footage separate from application logic.

## Visual direction
- Format: 16:9 landscape, 1920×1080 delivery target; 24 fps.
- Visual language: grounded 1980s supernatural mystery, analog film texture, practical fog, wet asphalt, electrical interference, restrained crimson and cold teal.
- Keep the image legible at projector distance. Avoid crushed blacks, excessive bloom, rapid strobing, illegible generated typography, and recognizable actors or existing franchise characters.
- Do not bake event statistics, participant names, timers, round status, QR codes, or operational instructions into footage. Those remain live React overlays.
- No continuous background video on participant question/submission screens. Use video only for the entry reveal, meaningful state transitions, and projector stage.

## Scene 01 — Hawkins Clock / Entry Reveal
**Target:** 8–10 seconds, 16:9.
**Purpose:** Make the first visit feel like crossing into a mysterious town, not opening a generic event dashboard.

**Beat sheet**
1. Establishing wide: empty small-town street at night, wet road, amber streetlights, telephone wires, low fog.
2. Camera advances toward a distant antique clock silhouette. The clock is a visual motif, not a readable title card.
3. A restrained crimson electrical fracture appears in the storm clouds; one pulse travels across the road.
4. End on a dark, stable composition with negative space in the center for the React-rendered event title and Enter controls.

**Sound direction:** Distant thunder, low electrical hum, one deep clock strike, then a short tail. Keep music and sound independently controllable in the existing audio engine; do not autoplay unmuted media.
**React placement:** EntryPortal hero backdrop. The portal UI, registration verification, login, and session controls remain above the video. Provide a skip/continue path and a static poster fallback.

## Scene 02 — Rift Awakening / Live Transition
**Target:** 4–5 seconds, 16:9.
**Purpose:** Mark a real round transition into the live state.

**Beat sheet**
1. A dark, empty atmospheric frame; fine airborne ash moves across the lens.
2. A narrow vertical red fracture opens at center with a brief electrical pulse.
3. The fracture expands, reveals a cold-lit environment beyond, then collapses into a clean dark frame for the live stage.

**Sound direction:** Short electrical crackle, sub-bass impact, then silence/room tone. Avoid a long trailer music cue.
**React placement:** Existing RiftTransition remains the fallback and accessibility-safe version. Only play the clip on a genuine transition into live; never trigger it on initial hydration or every poll. Respect reduced-motion settings and provide a no-video fallback.

## Scene 03 — Upside Down / Projector Atmosphere
**Target:** 12–18 seconds, seamless loop, 16:9.
**Purpose:** Give the projector view a cinematic world while keeping all event information live and readable.

**Beat sheet**
1. Wide view of an abandoned forest edge and distant industrial silhouettes under a bruised red sky.
2. Slow, controlled camera drift; airborne spores/ash and thin mist create depth.
3. A distant lightning pulse reveals the scale of the landscape.
4. Return to the opening composition with matching light and fog density for a seamless loop.

**Sound direction:** Optional low atmospheric bed only, routed through the existing audio controls. No voices or recognizable musical themes.
**React placement:** ProjectorView only, behind live React overlays. Ensure contrast behind scoreboards, timers, participant status, and incident ticker.

## Asset contract
Store final, reviewed files under public/cinematics/:

| File | Intended use | Playback |
|---|---|---|
| hawkins-clock-intro.mp4 | EntryPortal | Once; skippable |
| rift-awakening.mp4 | Live-state transition | Once per genuine transition |
| upside-down-stage-loop.mp4 | ProjectorView | Muted seamless loop |

For each MP4, include a matching poster JPEG with the same basename. Use H.264 MP4, yuv420p, fast-start metadata, and a reasonable bitrate for reliable browser playback. Keep the intro and transition short; do not ship oversized 4K files to mobile clients.

## Integration and QA checklist
- [ ] Render each scene and inspect a contact sheet before accepting it.
- [ ] Check the opening, middle, and final frames for visual continuity and artifacts.
- [ ] Verify the stage loop joins without a visible jump.
- [ ] Verify video failure falls back to its poster/CSS treatment.
- [ ] Verify reduced-motion users receive the static presentation.
- [ ] Verify the entry experience can be skipped and never blocks registration.
- [ ] Verify the live transition triggers once per actual status change.
- [ ] Verify projector data remains React-rendered and readable above footage.
- [ ] Verify no sound plays before explicit user interaction.
- [ ] Run npm run build and test desktop, mobile, and projector display sizes.

## Production status
The repository currently has the React playback surface and CSS transition foundation. The three final MP4s and poster frames are not yet present. Do not mark the cinematic phase complete until generated/rendered assets have been reviewed and committed.