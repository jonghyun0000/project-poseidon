# Vessel review in the browser

The V2 vessel viewer lets you compare 12 ship exteriors and walk into the conceptual engine room aboard Berlin Express. It runs in a WebGL 2 browser. [Open the demo](https://jonghyun0000.github.io/project-poseidon/) · [Take the one-minute tour](https://github.com/jonghyun0000/project-poseidon#your-first-minute-aboard).

- Compare ships under fixed daylight, then select voyage lighting to see the effect of UTC, latitude and longitude on the sun, shadows, sea and running lights.
- Watch foam follow the moving hull. Board Berlin Express to inspect the main engine and auxiliary generators from the central walkway.
- The December reference run checked 48 exterior navigation-light views and walked nine interior waypoints on three browser viewport sizes. The initial 320-pixel walk recorded a 933.3 ms maximum callback interval. Repeating the same probe on the same version gave 50.0 ms. [Read the measurements and limits](https://github.com/jonghyun0000/project-poseidon/blob/main/docs/vessel-review/CHECKS.md).

The static demo uses modeled lighting and conceptual interiors. Vessel-specific photometry and interior dimensions require independent verification. The existing Python wave-research project and its validation history remain available. [Original research documentation](https://github.com/jonghyun0000/project-poseidon/blob/main/README-V1.md).

**한국어** · 브라우저에서 선박 12척을 비교하고 Berlin Express 기관실까지 걸어갈 수 있는 검토판입니다. 부산 출항 시각을 바꿔 태양 방향과 야간 등화를 살펴보세요. 최초 보행 지연과 재측정 결과를 함께 공개합니다.

### Run the downloadable viewer

Extract `poseidon-v2-web.zip`. In the directory containing `index.html`, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [the local viewer](http://127.0.0.1:8000/). The prebuilt site includes its models, map data, fonts and attribution notices. The public package offers 12 exteriors and 11 conceptual interiors. The separate live forecast service is optional for the local research platform.
