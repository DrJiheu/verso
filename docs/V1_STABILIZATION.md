# v1.0.0 Stabilization Plan

Date: February 11, 2026

This document defines the public API freeze and deprecation policy for `v1.0.0`.

## API Freeze Scope

The stable API is the named exports from `src/index.ts` at release cut time.

- Freeze baseline file: `docs/api-freeze-v1.json`
- Validation script: `npm run release:api-freeze`
- Update baseline intentionally (pre-release only): `npm run release:api-freeze:update`

## Stability Classes

- `stable`: documented exports in `docs/API_REFERENCE.md`.
- `provisional`: documented as experimental and may change before next minor.
- `internal`: not exported from `src/index.ts`; no compatibility guarantee.

## Deprecation Policy (v1 line)

1. Deprecations are announced in release notes and migration notes.
2. A deprecated API is kept for at least one minor release unless there is a security/correctness exception.
3. Deprecated APIs emit runtime warnings where practical.
4. Removal happens in the next major version.

## Breaking Change Bar For v1.x

- No behavior-changing defaults without explicit migration notes.
- No public type signature breaks for stable exports.
- No removal/rename of stable symbols.
- Optional additive fields are allowed in options objects.

## Release Gates For v1.0.0

1. `npm test`
2. `npm run test:smoke`
3. `npm run test:leaks`
4. `npm run test:visual`
5. `npm run test:picking-regression`
6. `npm run test:export-regression`
7. `npm run test:perf-smoke`
8. `npm run bench:check`
9. `npm run build`
10. `npm run build:lib`
11. `npm run release:api-freeze`
12. `npm run release:check:v1`
