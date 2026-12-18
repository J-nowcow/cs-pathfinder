# Orbit Harbor assets

The only scene bitmap is `reef.webp` (1254 × 1254, SHA-256 `57c568e653c9dc31b2aecb8de9fa25fd9661faa623a2e16ac8b22cd8f66afec6`). It was converted locally with libwebp from `Reef-Albedo.png`, an original ImageGen seabed texture provided by the coordinator for this project on 2026-12-18. The provided PNG has SHA-256 `60e14a9f91872b28cbe33ef2d15bedfbd0472436436dcea12241a0064d4cba27`. The build embeds the optimized WebP. It needs neither the PNG nor a network connection at runtime.

The shader samples the terrain texture below the surface. It derives reef height, depth-dependent light, wave normals, ripples and foam separately. The reflection pass renders the scene from the mirrored camera. The structures, rails, vehicles and terrain silhouettes use original procedural geometry. No concept renders are packaged as backgrounds.

The build embeds Pretendard Variable and the license texts from React, React DOM, Scheduler, Three.js, Lucide React, Dagre, Graphlib and Pretendard in the HTML element `third-party-licenses`. The project license is in `../LICENSE`. Development dependencies and the optional film recorder are separate from the offline app.
