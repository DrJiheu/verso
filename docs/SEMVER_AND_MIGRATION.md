# Semver And Migration Contract

This project now follows an explicit compatibility contract for the public API exported from `src/index.ts`.

## Versioning Rules

- `MAJOR`: breaking changes to documented public API or runtime behavior.
- `MINOR`: backwards-compatible features and new APIs.
- `PATCH`: backwards-compatible fixes and performance improvements.

## Public Surface Covered By This Contract

- `Chart`, `AxisBuilder`, and fluent chart composition.
- Public plot constructors and option types exported from `src/index.ts`.
- Public configuration APIs:
  - `setPerformanceConfig`, `setDebugConfig`, `setRenderConfig`
  - AA/MSAA getters and setters
- Annotation serialization APIs:
  - `exportAnnotationSnapshot`, `importAnnotationSnapshot`, `migrateAnnotationSnapshot`
  - `ANNOTATION_SCHEMA_VERSION`

Internal files under `src/core`, `src/renderer`, and non-exported helpers are not covered by this contract.

## Deprecation Policy

- Deprecations are announced in release notes and kept for at least one `MINOR` release before removal.
- Deprecated APIs keep runtime behavior unless explicitly marked otherwise.
- Removals only happen in a `MAJOR` release.
- v1 freeze gates and policy details are documented in `docs/V1_STABILIZATION.md`.

## Migration Notes

## 0.1.0

- Established semver/public API contract for exported APIs.
- Added dedicated API reference document: `docs/API_REFERENCE.md`.
- Added first-class validation commands for smoke, leaks, visual regression, and perf-smoke gates.
- Added 3D scientific MVP APIs:
  - `AxisBuilder.addVolume(...)`, `AxisBuilder.addIsoSurface(...)`
  - exported constructors `volume3d(...)`, `isosurface3d(...)`
  - `Chart.themePreset3D(...)` for 3D publication/presentation/minimal-style defaults.

## 1.0.0 (planned)

- Freeze stable export surface via `docs/api-freeze-v1.json`.
- Gate release readiness with `npm run release:check:v1`.
- Require tier certification records defined by `benchmarks/certification_matrix.json`.
- Introduce formal LTS policy (`docs/LTS_POLICY.md`).

No source changes are required for consumers upgrading from `0.0.x` to `0.1.0`.

## Release Checklist

1. Run:
   - `npm test`
   - `npm run test:smoke`
   - `npm run test:leaks`
   - `npm run test:visual`
   - `npm run test:picking-regression`
   - `npm run test:perf-smoke`
   - `npm run build`
   - `npm run build:lib`
   - `npm run release:api-freeze`
   - `npm run release:check`
2. Update migration notes in this file.
3. Update version in `package.json`.
4. Publish release notes summarizing deprecations, additions, and behavior changes.

## Additional v1 Documents

- API freeze + stabilization gates: `docs/V1_STABILIZATION.md`
- Performance tier matrix: `docs/PERFORMANCE_CERTIFICATION_MATRIX.md`
- LTS policy: `docs/LTS_POLICY.md`
