# Director production workspace

This folder documents the workflow for producing cinematic MP4 assets for Vecna's Paradox.

The scene plan and shot requirements are in [creative/cinematic/SCENE-BIBLE.md](../cinematic/SCENE-BIBLE.md). The production assets themselves are not committed yet. Do not assume that a downloadable companion pack or ready-to-render film scripts exist in this repository.

## Render workflow

1. Use the supplied Director toolkit in your local environment.
2. Author one scene at a time from the scene bible: Hawkins Clock intro, Rift Awakening transition, then Upside Down projector atmosphere.
3. Run the toolkit's validation/check command before rendering.
4. Render stills/contact sheets and inspect the opening, middle, and ending frames.
5. Render the final MP4 only after visual review.
6. Place reviewed MP4s and matching poster JPEGs in public/cinematics/.

Keep projector statistics, countdowns, status, participant information, and incident ticker in React overlays. Do not bake live event data into footage.

## Playback and accessibility

- Use the existing CinematicVideo component for decorative muted MP4 playback.
- Keep the intro skippable and never block registration.
- Trigger the rift transition only on a genuine round-state change.
- Keep the stage loop behind projector data.
- Respect prefers-reduced-motion and provide static poster/CSS fallbacks.
- Route any audio through the existing user-controlled audio engine; never autoplay unmuted media.

See the scene bible for delivery names, visual direction, sound direction, and QA requirements.
