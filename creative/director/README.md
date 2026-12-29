# Director production sources

The downloadable pack contains three starter films: Hawkins Clock intro, Rift Awakening transition, and Upside Down projector atmosphere. Extract the supplied Director toolkit and set S to its director folder. Run each scene from its folder:

```bash
node "$S/scripts/direct.mjs" check film.js
node "$S/scripts/direct.mjs" stills film.js 3.6,5.2
node "$S/scripts/direct.mjs" all film.js
```

Inspect check/sheet.jpg and the generated stills. These sources must be rendered and visually reviewed before production. Keep projector statistics, countdowns, status and incident ticker in React overlays, not baked into video.
