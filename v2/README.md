# Poseidon V2 ship explorer

Select a ship, take the helm or compare its dimensions in Busan and Singapore. The browser edition includes 12 ship exteriors and 11 concept interiors. Berlin Express has a continuous walking route from the deck to the bridge and engine room. Stan Patrol 4207 is available in the exterior viewer.

**[Open the browser demo](https://jonghyun0000.github.io/project-poseidon/)**

## Run locally

Use Node.js 22.18 or newer and a WebGL2 browser. From this directory:

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5178/`. The Korean **내부 탑승** control opens the interior. Walk using WASD, the arrow keys or the touch pad; E operates a nearby door and Escape returns you to the exterior.

```sh
npm test
npm run build
npm run preview
```

Vite writes a self-contained static site to `dist/`. Serve this directory over HTTP or HTTPS. Relative asset paths work at either a domain root or a project subdirectory. No API key is necessary.

## Data and operating scope

The simulator, both harbor views, saved geostrophic samples and research workbench run from the packaged data. To query the optional forecast service locally, start the parent project's service on port 8811 with an existing forecast cycle, then run `VITE_LOCAL_FORECAST=1 npm run dev`. The proxy reads status and point forecasts on loopback. The public demo uses the packaged data.

The ship hulls and interiors are reference models. The lighting, forces, harbor geometry and voyage scenarios are intended for visual review and research. Operational navigation and berth-clearance decisions require approved charts, applicable tide data and vessel-specific validation.

## Sources and notices

- The [asset ledger](public/data/audit.json) identifies the ship facts, port records, route and harbor data. Vessel-specific source links also appear in the explorer.
- Harbor data includes © OpenStreetMap contributors, distributed under ODbL. See the [attribution notice](public/data/licenses/OpenStreetMap-NOTICE.md). The coastline is from [Natural Earth](public/data/coast.metadata.json).
- The SeaRoute-derived route and network are distributed with the [EUPL-1.2 text](public/data/licenses/LICENSE-EUPL-1.2.txt) and [upstream documentation](public/data/licenses/SeaRoute-README.md).
- Saved current observations carry [NOAA/AOML provenance](public/data/sources/geostrophic-stage11/receipt.json). The actuator reference includes the [MSS notice](public/data/sources/mss-actuators/LICENSE.txt).
- IBM Plex Mono and IBM Plex Sans KR ship with their [Mono](public/data/licenses/ibmplexmono-OFL.txt) and [Sans KR](public/data/licenses/ibmplexsanskr-OFL.txt) SIL Open Font License notices. The static build includes package license notices in `THIRD-PARTY-LICENSES.md`.
