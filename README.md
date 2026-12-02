# Project Poseidon

Explore 12 ships in a browser, from the silhouette of a container ship off Busan to the machinery inside its engine room. Use fixed daylight to compare hulls, or set a departure time to see the sun, water and navigation lights change with the voyage.

[**Open the 3D vessel demo**](https://jonghyun0000.github.io/project-poseidon/) · [Local setup](#run-locally) · [Rendering checks](docs/vessel-review/CHECKS.md) · [Original wave research and Python setup](README-V1.md)

[![Berlin Express at sea, moving through the water with a wake along the hull](docs/vessel-review/berlin-at-sea.webp)](https://jonghyun0000.github.io/project-poseidon/)

## Your first minute aboard

The interface is in Korean. These labels appear in the demo. [View a still screenshot with the controls](docs/vessel-review/berlin-express-busan.png).

1. **Compare the ships.** In **선박** (ship), switch from **Berlin Express** to **Queen Mary 2**. Keep **형상 검토용 주광** (fixed daylight) and select **궤도** (orbit) to compare their silhouettes from the same side.
2. **Change the light.** Switch back to Berlin Express. Under **외부 장면 조명** (exterior lighting), choose **항해 시각에 맞춤** (voyage time). Compare midday and midnight using the departure-time field and its time-zone selector.
3. **Step inside.** Choose **내부 탑승** (board), then **목적지 검색** (destination search) to find the engine room. Move with WASD, the arrow keys or the on-screen touch pad. Drag to look around. On a keyboard, E operates a door and Esc leaves the interior.

![Auxiliary generator and engine-room walkway seen at eye level inside the Berlin Express model](docs/vessel-review/berlin-express-engine-room.png)

**한국어** · 부산 앞바다에서 선박 12척의 외형을 같은 빛으로 비교하고, 출항 시각을 바꿔 야간 등화를 살펴보세요. Berlin Express에서는 외부 갑판부터 기관실까지 직접 걸어갈 수 있습니다. 이 데모는 선박 형상과 개념 배치를 검토하는 도구입니다. 실선 등화의 가시거리와 선내 치수에는 별도 검증이 필요합니다.

## Run locally

Use Node.js 22.18 or newer and a browser with WebGL 2. Run the following from a checkout of this repository.

```sh
cd v2
npm ci
npm run dev
```

Open the local address printed by Vite. The hosted demo serves the vessel-review interface as a static site. The Python forecasting engine has its own setup, data requirements and validation reports. [Read the wave research documentation](README-V1.md).

If Poseidon helped you review a vessel or teach a concept, a GitHub star helps others find the demo.
