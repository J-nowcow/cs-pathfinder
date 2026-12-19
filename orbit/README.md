# Orbit

Start with [AI Review](ai-review/README.md) for guided practice, learning paths, and design feedback. Start with [Harbor](harbor/README.md) for the 3D simulator and its load experiments.

For daily fictional incident practice, open [오늘의 사건](daily/README.md).

Use Node.js 22 and npm. Follow the [Daily build instructions](daily/README.md) for the complete incident catalog and pair notes. For the other versions, open the version directory and run these commands there.

```sh
npm ci
npm test
npm run build
npm start -- 54321
```

Open the local URL printed by the server. If port `54321` is in use, choose another free port.

| Version | Directory | Built HTML |
| --- | --- | --- |
| Architecture Village | [village](village/README.md) | `dist/Orbit-Architect.html` |
| Load Lab | [lab](lab/README.md) | `dist/Orbit-Lab.html` |
| Harbor | [harbor](harbor/README.md) | `dist/Orbit-Harbor.html` |
| Learning Paths | [paths](paths/README.md) | `dist/Orbit.html` |
| First 10 Minutes | [first10](first10/README.md) | `dist/Orbit.html` |
| AI Review | [ai-review](ai-review/README.md) | `dist/Orbit.html` |
| 오늘의 사건 (Daily) | [daily](daily/README.md) | `dist/Orbit.html` |

Each version has its own lockfile and examples. Lab and Harbor also provide `npm run verify` for type checks, CLI tests, and benchmarks. AI Review includes two saved responses for a synthetic exercise. Its [usage guide](ai-review/사용법.md) covers the optional on-device Swift model.
