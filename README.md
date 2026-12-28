# Game Playground

A place to build and try reusable three.js pieces for use in other games.

    npm install
    npm run dev        # playground with hot reload
    npm test           # unit tests
    npm run typecheck
    npm run build
    npm run models     # rebuild the 3D models (needs Blender)

- `src/lib/` - reusable code. Must not import from `playground/` or `scenes/`.
- `src/scenes/` - demos. Each file default-exports `defineScene({...})` and shows up in the sidebar automatically.
- `src/playground/` - the shell that hosts the demos (renderer, loop, camera, GUI).
- `public/assets/` - models, textures and audio, loaded by URL such as `/assets/tree.glb`.
- `tools/` - scripts that build assets. `tools/models/` holds one Blender script per model. `node tools/build-vemork-terrain.mjs` rebuilds the Vemork terrain, and `node tools/build-vemork-river.mjs` then the line of its river. `node tools/build-vemork-mountains.mjs` rebuilds the mountains around it.

Elevation data: ©Kartverket, CC BY 4.0, https://www.kartverket.no

Sources and licences for all assets are in [CREDITS.md](CREDITS.md).
