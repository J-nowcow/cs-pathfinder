# Orbit Lab

Replay the same arrival table on two directed service graphs. Open Orbit-Lab.html in desktop Chrome, choose **부하 실험** (load simulation), then **공연 예매 예시** (concert). WebGL 2 is optional. The browser runs offline and never contacts a real service.

With two shared sender slots, the first verification request takes 8,370 ms. With one dedicated slot per flow it takes 1,780 ms. The tradeoff is visible in notification p95, which rises from 8,220 to 16,245 ms. Click an earlier request to trace it or remove just that row and re-run. All timings are simulated.

Open **결제와 정산이 겹칠 때** from the example arrow and select **실패 구간 찾기**. Scanning every integer from 1 to 5 ms gives 0, 12, 0, 0, 0 failures. Both endpoints pass. Click **2 → 3** to inspect the first affected settlement at 3 ms. Fixed timing, a one-slot DB, zero waiting capacity and simultaneous arrivals in flow order are essential assumptions.

## Standalone CLI · Node.js 22

```sh
node orbit-replay.mjs --help
node orbit-replay.mjs Concert.orbit.json --trace F2-0001
node orbit-replay.mjs Concert.orbit.json --at 3330
node orbit-replay.mjs collision.orbit.json --scan B pay 1 5
node orbit-replay.mjs conformance-v1.json --suite
```

Regular replay verifies the arrival table and SHA-256 digests. Hashes compare reproductions and do not authenticate the publisher. The independent suite compares 119 fixtures, 231 designs and 2,652 included rows. Exit codes are 0 for success, 1 for input or verification failure and 2 for incorrect usage. The file format is orbit-lab/1. Events use integer milliseconds. Completions precede expiration, queued work and new arrivals. Expiration releases a running slot. Pauses freeze work over [start,end). Completion p95 uses nearest rank. Empty samples return null.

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
