# Hawkins + Director integration

This branch adds a presentation foundation only. It does not replace existing routes, event workflows, Supabase clients, or schema.

## Additions
- src/theme/hawkinsTheme.ts: palette and visual-state mapper.
- src/components/cinematic/CinematicVideo.tsx: muted MP4 playback surface.
- src/components/cinematic/RiftTransition.tsx: event-triggered CSS transition.
- src/components/cinematic/cinematic.css: visual styles.
- creative/director/: Director authoring workflow.
- creative/cinematic/SCENE-BIBLE.md: three-scene production plan and asset contract.

## Integration
Import cinematic.css once from the app entry point. Use deriveHawkinsVisualState for visual presentation only; never use it for access control. Render the stage film only inside ProjectorView, behind live React data. Keep continuous video away from ParticipantArena question screens. Trigger RiftTransition on a real state transition, not during every render.

## Asset status
The React playback surface and CSS transition foundation exist. The three final MP4s and poster frames do not yet exist in the repository. The Director toolkit must be available in the local production environment to author and render those scenes. Do not claim the cinematic production is complete until the rendered files have been reviewed and committed under public/cinematics/.

## Build and validation
1. Install dependencies from the existing lockfile; do not add a second Three.js runtime just for these videos.
2. Type-check and build after copying these files.
3. Render the Director scenes locally and inspect their contact sheets before copying MP4s to public/cinematics/.
4. Test skip, media failure, mobile layout, and reduced-motion behavior.
5. Keep sound inside the existing user-controlled audio engine.

## Security boundary
The schema audit found permissive RLS policies. This branch intentionally does not change them because Registry and Event authentication relationships must be verified first. Restrict participant data by verified identity and move privileged writes server-side before public production.
