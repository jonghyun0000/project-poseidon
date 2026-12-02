# Vessel rendering checks

These figures come from the 2 December 2026 local V2 rendering review. The browser ran on an Apple M4 with 16 GiB of RAM, macOS 27.3 and Chrome 155.0.8059.85. The narrow-screen checks used a Chrome touch viewport on that Mac. The public demo omits the local live-forecast bridge and detailed patrol-vessel drawing material.

## Check the public demo

With the V2 development dependencies installed and Google Chrome available, run the following from the repository root.

```sh
cd v2
node scripts/smoke-public.mjs
```

The default target is the GitHub Pages deployment. Pass an HTTP URL as the first argument to check another server. Set `CHROME_PATH` to use a particular executable. The script opens desktop and 390×844 touch viewports, switches ships and quality, changes lighting, boards and exits Berlin Express, opens the route map, and visits both 3D harbors. It records screenshots, browser errors and failed requests in a new temporary folder and prints its location.

## What the test observed

| Case | Result |
| --- | --- |
| Exterior review | The 12 reference ships retained their displayed length, beam, lateral separation and alignment in the Busan comparison. All 35 paired scene and simulation-state checks passed. |
| Navigation lights | All 48 vessel-and-view combinations passed, covering 12 vessels seen from ahead, astern, port and starboard. Of the 57 modeled light positions, 14 were tied to exterior model features and 43 were estimated. |
| Time and position | Holding the clock still held the sun still. Advancing the voyage changed its position. At the same instant, switching between Busan and Singapore changed the observer position. |
| Wake | With the vessel moving at 10 m/s, attached foam advanced 1 m between samples 0.1 s apart, in both forward and reverse cases. |
| Interior | The Berlin Express walk visited nine marked points using keyboard and touch controls. On exit, the interior WebGL context was released and its remaining listeners, observers and pending frames each counted zero. |
| Local reference build | All 436 unit tests, the TypeScript check and the production build passed. |

## How frame timing was measured

The sailing test used an A–B–B–A order, two seconds of warm-up and eight measured seconds per run, starting at 480 seconds of simulation time. At a 1440×1000 browser viewport and device pixel ratio 1, updated p95 intervals were 16.7–16.8 ms across standard and high quality, in fixed daylight and at night. These are intervals between browser animation callbacks. GPU completion, touch-to-photon latency and physical display presentation were outside this measurement.

The first complete walk under host load exceeded the 100 ms maximum-interval target on two viewports. The same candidate build and original probe were then exercised again.

| Browser viewport | First candidate maximum | Repeat candidate maximum | Repeat candidate p95 |
| --- | ---: | ---: | ---: |
| 1440×1000 | 266.7 ms | 16.8 ms | 16.8 ms |
| 320×844 | 933.3 ms | 50.0 ms | 16.7 ms |
| 704×390 | 16.8 ms | 33.4 ms | 16.8 ms |

The long frames in the first run remain part of the result. Device, browser, scene and host load matter for an interactive walkthrough.

## Use of the model

The viewer supports visual comparison, explanation and walkthrough planning. Naval architecture, navigation, verified equipment placement, vessel acceptance and night-light compliance require vessel-specific source documents and measurements.

한국어 · 동일한 검토판으로 전후 측정과 재측정을 진행했습니다. 최초 320×844 보행에서 최대 프레임 간격이 933.3ms였고, 같은 계측기로 다시 측정했을 때 50.0ms였습니다. 이 수치는 브라우저 애니메이션 콜백 간격입니다.
