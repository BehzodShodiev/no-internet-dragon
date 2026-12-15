# UI refresh performance checks

Tested with headless Edge on Windows, one benchmark at a time. Desktop scenes use 1280 × 720. The phone scene emulates an 844 × 390 screen at DPR 2 on the laptop GPU. Actual phone performance remains unverified.

The 60 Hz baseline at `561e3f6` and the first UI build before adding frame pacing both measured 16.8 ms at p95 in all eight scenes, with zero measured frames above 33.4 ms. The project’s desktop threshold remains 16.7 ms at p95 and zero frames above 50 ms. The baseline and refreshed build both missed that threshold.

## Frame times after adding frame pacing

All p95 values are in milliseconds. The long frame counts are from the first 60 Hz pass after adding pacing. The monitor starts counting long frames 0.5 s after reset. The final column uses the browser’s uncapped flags with game pacing still active.

| Scene | 60 Hz p95 | >33.4 ms | >50 ms | Uncapped p95 |
| --- | ---: | ---: | ---: | ---: |
| Run start | 16.9 | 0 | 0 | 8.2 |
| Desert | 17.0 | 0 | 0 | 8.0 |
| City boss | 18.2 | 5 | 2 | 8.0 |
| Thornwood | 18.1 | 3 | 2 | 10.3 |
| Frostfall | 16.8 | 0 | 0 | 7.3 |
| Harbor boss | 16.8 | 0 | 0 | 8.0 |
| Lantern Hollow | 49.9 | 41 | 17 | 7.6 |
| Phone, Medium | 16.8 | 0 | 0 | 8.3 |

All 11 uncapped scenes recorded zero frames above 33.4 ms. The extra scenes were Hollow 2D (8.0 ms), Desert night 2D (7.3 ms) and Volcano boss 3D (12.1 ms).

## Investigation

City recorded a 775 ms interval after a 0.7 ms game update and 2.3 ms render submission with no new shader programs. The measurements do not establish the cause. On 15-second repeats with page raster tracing, City, Thornwood and Hollow all averaged 60 FPS with p95 of 16.8, 16.8 and 16.9 ms respectively. No frames exceeded 33.4 ms and no traced page raster flushes exceeded 50 ms.

An eight-second repeat without tracing measured 17.1, 16.8 and 16.8 ms at p95 for the same three scenes, again with zero frames above 33.4 ms. The earlier stalls remain unexplained.

## Reproduce

Run each command separately. The start scene has a dedicated five-second measurement window after the title settles.

```sh
node tools/perf.mjs --scenes run-start,desert-noon-3d,city-boss-3d,thornwood-3d,frostfall-3d,harbor-boss-3d,hollow-3d,phone-medium --secs 8
node tools/perf.mjs --scenes run-start,desert-noon-3d,city-boss-3d,thornwood-3d,frostfall-3d,harbor-boss-3d,hollow-3d,hollow-2d,desert-night-2d,volcano-boss-3d,phone-medium --secs 8 --uncapped
node tools/perf.mjs --scenes city-boss-3d,thornwood-3d,hollow-3d --secs 15 --raster
node tools/perf.mjs --scenes city-boss-3d,thornwood-3d,hollow-3d --secs 8
```
