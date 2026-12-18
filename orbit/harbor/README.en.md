# Orbit Harbor

Open Orbit-Harbor.html offline in desktop Chrome. Select intervals on the two-row timetable to seek. At 3 ms the DB accepts the payment first. Add one waiting position to let settlement enter at 4 ms. Select **실험 도구 → 타이밍 검증** to check 441 fixed samples, or **설계 편집** to change a graph and inspect it in the harbor, village or diagram. WebGL 2 is optional. The app never contacts a real service.

The ordinary experiment file uses integer milliseconds. The separate orbit-harbor-timing/1 file specifies ticksPerMs=10. In the example below the payment takes 20 ticks and settlement arrives after 30 ticks. The deadline argument is 1 millisecond. Reading the timing file at tick 40 shows a timeout at 4 ms. Only the listed samples are evaluated.

## Inside the DB

Use **DB 내부** from the overview or open #timing. Select 3 on the timetable, then switch from **대기 1개** to **처리 2개**. One waiting position keeps a vehicle outside the occupied berth. Two processing positions can serve both requests at once. At 4 ms, a settlement deadline of 1 ms has expired if settlement was still waiting. The barrier marks rejected vehicles with a cross and expired ones with a clock. Finished vehicles leave the processing area. A change to the deadline or capacity keeps the replay time within the new range. Selecting a different sample seeks that sample’s event.

## Concert example

Open #concert to replay the same arrival table on two directed graphs. With two shared sender slots, the first verification request takes 8,370 ms. With one dedicated slot per flow it takes 1,780 ms. The tradeoff is visible in notification p95, which rises from 8,220 to 16,245 ms. Click an earlier request to trace it or remove just that row and re-run. All timings are simulated.

In the load experiment, open **결제와 정산이 겹칠 때** from **예시 열기** and select **실패 구간 찾기**. Scanning every integer from 1 to 5 ms gives 0, 12, 0, 0, 0 failures. Both endpoints pass. Click **2 → 3** to inspect the first affected settlement at 3 ms. Fixed timing, a one-slot DB, zero waiting capacity and simultaneous arrivals in flow order are essential assumptions.

## Standalone CLI · Node.js 22

Run the commands with the executable, examples and conformance suite in one directory. The source ZIP stores the examples in `examples/` and the suite in `tests/conformance-v1.json`.

```sh
node orbit-replay.mjs --help
node orbit-replay.mjs --grid
node orbit-replay.mjs --timing queue 20 30 1 > trial.json
node orbit-replay.mjs trial.json --at 40
node orbit-replay.mjs Concert.orbit.json --trace F2-0001
node orbit-replay.mjs Concert.orbit.json --at 3330
node orbit-replay.mjs collision.orbit.json --scan B pay 1 5
node orbit-replay.mjs conformance-v1.json --suite
```

Regular replay verifies the arrival table and SHA-256 digests. Hashes compare reproductions and do not authenticate the publisher. The independent suite compares 119 fixtures, 231 designs and 2,652 included rows. Exit codes are 0 for success, 1 for input or verification failure and 2 for incorrect usage. The original orbit-lab/1 format uses integer milliseconds. Completions precede expiration, queued work and new arrivals. Expiration releases a running slot. Pauses freeze work over [start,end). Completion p95 uses nearest rank. Empty samples return null.

## From source

```sh
npm ci --ignore-scripts
npm run verify
node dist/orbit-replay.mjs examples/Concert.orbit.json --json
node dist/orbit-replay.mjs tests/conformance-v1.json --suite
npm run verify:chrome
npm start
```

Run verify before the desktop Chrome tests. It includes type checks, unit tests, the HTML and CLI builds, CLI tests and a benchmark. Use npm run bench for timings and 1,024 forward/reverse state comparisons. The local app supports #concert, #collision, #one-ms and #order-103 on first load. Limits per experiment are 4 flows, 5,000 requests, 40 services, 100 edges and 60,000 route visits per design. Sweeps are bounded by 201 values and 1,200,000 estimated visits. No retries or fan-out. See Protocol.md for the detailed format. MIT license and embedded third-party notices.
