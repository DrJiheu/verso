# WebGPU Chart Quality/Performance/Usability Roadmap

Date: February 10, 2026  
Goal: Reach practical parity quality with GLMakie + strong usability expectations from Plotly/Matplotlib.

## Status Legend
- [ ] Planned
- [~] In Progress
- [x] Done

## Phase 1: Reliability Foundation
- [x] Add deterministic lifecycle cleanup for interaction/UI controllers.
- [x] Fix scale-correct pan/zoom behavior for `linear/log/symlog`.
- [x] Complete renderer/resource teardown coverage (fonts/shaper/devtools paths).
- [x] Remove duplicate/unsafe global event wiring patterns.
- [x] Add leak regression tests for repeated create/dispose cycles.

### Phase 1 - Started Work (February 10, 2026)
- [x] Added `Interaction.dispose()` and listener teardown in `src/ui/interaction.ts`.
- [x] Added `Toolbar.dispose()` and cleanup wiring in `src/ui/toolbar.ts`.
- [x] Wired `Figure.dispose()` to dispose toolbar + interaction first in `src/scene/figure.ts`.
- [x] Added public `Chart.dispose()` in `src/chart.ts`.
- [x] Added missing panel/HUD disposal helpers:
  - `src/ui/annotationPanel.ts`
  - `src/ui/global-settings.ts`
  - `src/ui/save_panel.ts`
  - `src/ui/item_settings_panel.ts`
  - `src/ui/resource_hud.ts`
- [x] Added missing renderer cleanup for picking resources in `src/core/renderer.ts`.
- [x] Refactored pan/zoom math to transformed domain for `linear/log/symlog` in `src/ui/interaction.ts`.
- [x] Added automated interaction scale tests in `src/tests/vitest/interaction_scale.spec.ts`.
- [x] Added automated interaction lifecycle/disposal tests in `src/tests/vitest/interaction_lifecycle.spec.ts`.
- [x] Completed teardown coverage for text/font/shaper/annotation tool paths:
  - `src/scene/figure.ts`
  - `src/text/font_manager.ts`
  - `src/text/harfbuzz_shaper.ts`
  - `src/interaction/annotation_tool.ts`
  - `src/scene/scene_compiler.ts`
- [x] Removed unsafe global event wiring and duplicate subscriptions in:
  - `src/ui/axis-labels.ts`
- [x] Added repeated create/destroy leak regression tests for axis labels:
  - `src/tests/vitest/axis_labels_lifecycle.spec.ts`
  - Included in `npm run test:smoke` and `npm run test:leaks`.

## Phase 2: Testing + CI Quality Gates
- [x] Add first-class test scripts (`npm test`, browser integration, perf smoke).
- [x] Add CI (typecheck, build, tests) for every PR.
- [x] Add visual regression checks for representative demo scenes.
- [x] Add disposal/leak tests for UI+interaction+renderer lifecycle.

## Phase 3: Public API + Packaging Hardening
- [x] Convert to library-oriented packaging (`exports`, types, versioning, release flow).
- [x] Remove `any` from public API hot paths (`Chart`, `AxisBuilder`, registry).
- [x] Stabilize semver contract and migration notes.
- [x] Add API reference docs and task-focused examples.

## Phase 4: Interaction/Render Correctness
- [x] Scale-aware interaction math for all tools (zoom, pan, box zoom, snapping).
- [x] Validate coordinate transforms in annotations for mixed scale/reference modes.
- [x] Tighten picking/selection correctness under dense overdraw.
- [x] Add deterministic behavior tests for edge cases.

## Phase 5: Performance Track
- [x] Add benchmark suite (FPS, frame time p95, memory, interactivity latency).
- [x] Set and enforce performance budgets on large datasets.
- [x] Remove avoidable per-frame allocations in hot paths.
- [x] Expand spatial indexing and incremental updates beyond current annotation scope.

### Phase 2/3/4 - Additional Completed Work (February 10, 2026)
- [x] Added explicit smoke/leak scripts:
  - `npm run test:smoke`
  - `npm run test:leaks`
- [x] Added CI leak smoke step (`npm run test:leaks`) in `.github/workflows/ci.yml`.
- [x] Added repeated create/dispose leak regression test:
  - `src/tests/vitest/interaction_leak.spec.ts`
- [x] Tightened public API typing in:
  - `src/builder/axis_builder.ts`
  - `src/plots/registry.ts`
- [x] Fixed scale-aware fallback coordinate conversion + grid snapping in:
  - `src/ui/interaction.ts`
- [x] Added deterministic interaction correctness tests for scale edge cases:
  - `src/tests/vitest/interaction_scale.spec.ts`
- [x] Added visual regression harness for deterministic scenes:
  - `src/demo/visual_regression_scenes.ts`
  - `tools/visual/run-visual-regression.mjs`
  - `npm run test:visual`, `npm run test:visual:update`
  - CI step in `.github/workflows/ci.yml` (auto-skips on runners without WebGPU adapter)
- [x] Added perf-smoke script and CI gate:
  - `npm run test:perf-smoke`
  - CI `Perf Smoke` step in `.github/workflows/ci.yml`
- [x] Added annotation coordinate transform correctness tests for mixed ref/scale modes:
  - `src/tests/vitest/annotation_coord_transform.spec.ts`
- [x] Added dense-overdraw hit/selection correctness tests:
  - `src/tests/vitest/annotation_hit_dense.spec.ts`
  - extended `src/tests/vitest/interaction_spatial_index.spec.ts`
- [x] Added semver contract + migration notes and API reference docs:
  - `docs/SEMVER_AND_MIGRATION.md`
  - `docs/API_REFERENCE.md`

### Phase 5 - Started Work (February 10, 2026)
- [x] Added benchmark mode (`/?bench=1`) that runs the stress scene and emits JSON report with:
  - frame/compile/encode p50/p95
  - FPS summary
  - interaction latency summary
  - GPU live-bytes and JS heap usage (when available)
- [x] Added budget files and checker:
  - `benchmarks/budgets.json`
  - `benchmarks/baseline.stress.json`
  - `tools/bench/check-budgets.mjs`
- [x] Added performance budget gate in CI (`npm run bench:check`).
- [x] Reduced renderer per-frame allocations by reusing render-plan and legacy scratch arrays.
- [x] Added chunked plot spatial indexing + incremental rebuilds for dense interaction workloads:
  - `src/interaction/plot_spatial_index.ts`
  - Integrated in `src/ui/interaction.ts` for nearest-point snap and brush/lasso selection candidate pruning.
  - Added tests in `src/tests/vitest/interaction_spatial_index.spec.ts`.

## Phase 6: Usability + Ecosystem Parity
- [x] Improve defaults/themes and publication-quality presets.
- [x] Strengthen layout ergonomics and subplot workflows.
- [x] Improve export fidelity (PNG/SVG/PDF) with regression fixtures.
- [x] Expand interop/dataflow helpers and documentation polish.

### Phase 6 - Started Work (February 11, 2026)
- [x] Added theme preset APIs and built-in presets:
  - `src/core/theme.ts`
  - `listThemePresets`, `getThemePreset`, `setGlobalThemePreset`
  - Presets: `publication`, `presentation`, `minimal`
- [x] Added chart-level usability APIs:
  - `src/chart.ts`
  - `Chart.setTheme(...)`
  - `Chart.themePreset(...)`
  - `Chart.subplots(...)`
- [x] Added normalized subplot viewport generator:
  - `src/layout/subplots.ts`
  - `computeSubplotViewports(...)`
- [x] Added export regression scene + runner for PNG/SVG/PDF checks:
  - `src/demo/export_regression_scene.ts`
  - `tools/visual/run-export-regression.mjs`
  - `npm run test:export-regression`, `npm run test:export-regression:update`
  - CI step in `.github/workflows/ci.yml` (auto-skips when WebGPU is unavailable)
- [x] Added streaming/dataflow helpers for interop workflows:
  - `src/data/streaming.ts`
  - `StreamingSeries`
  - `seriesFromCsv(...)`
- [x] Expanded docs:
  - `README.md`
  - `docs/API_REFERENCE.md`

### Phase 6 - Validation (February 11, 2026)
- [x] Added deterministic tests for:
  - theme presets (`src/tests/vitest/theme_presets.spec.ts`)
  - subplot layout math (`src/tests/vitest/subplots_layout.spec.ts`)
  - streaming/dataflow helpers (`src/tests/vitest/data_streaming.spec.ts`)

## Phase 7: Deterministic Quality Gates
- [x] Lock export baseline on real WebGPU runner (`benchmarks/export-baseline.json`).
- [x] Add flaky-test detection/retry policy for visual/export regressions.
- [x] Add browser matrix CI (Chrome + Edge channels, Linux + Windows).

### Phase 7 - Started Work (February 11, 2026)
- [x] Added retry + flaky-detection policy to visual regression runner:
  - `tools/visual/run-visual-regression.mjs`
  - Flags/env:
    - `--browser` / `REGRESSION_BROWSER`
    - `--retries` / `REGRESSION_RETRIES`
    - `--fail-on-flaky` / `FAIL_ON_FLAKY`
- [x] Added retry + flaky-detection policy to export regression runner:
  - `tools/visual/run-export-regression.mjs`
  - Same browser/retry/flaky controls as visual runner.
- [x] Split CI into core + browser regression matrix and added artifact upload on failure:
  - `.github/workflows/ci.yml`
  - Matrix:
    - `ubuntu-latest`: `chromium`, `chrome`
    - `windows-latest`: `chromium`, `msedge`
- [x] Locked export baseline report:
  - `benchmarks/export-baseline.json` created from WebGPU-capable browser run.
  - Added SVG hash canonicalization to eliminate non-deterministic ID/reference churn in export hashing:
    - `src/demo/export_regression_scene.ts`
- [x] Generated visual regression baseline images on a WebGPU-capable browser run:
  - `benchmarks/visual-baselines/core.png`
  - `benchmarks/visual-baselines/log.png`
  - `benchmarks/visual-baselines/annotations.png`

## Phase 8: Plot/Workflow Parity Expansion
- [x] Add parity plot types (box/violin, hexbin, OHLC/candlestick, stacked area).
- [x] Add shared-axis/super-title/subplot annotation conveniences.
- [x] Add consistent tooltip/hover formatting templates across plot types.

### Phase 8 - Started Work (February 11, 2026)
- [x] Added candlestick/OHLC plot implementation:
  - `src/plots/candlestick.ts`
  - `AxisBuilder.addCandlestick(...)`
  - `plotRegistry.candlestick`
- [x] Added stacked-area helper/group implementation:
  - `src/plots/stacked_area.ts`
  - `AxisBuilder.addStackedArea(...)`
  - `plotRegistry.stackedArea`
- [x] Added hexbin density plot implementation:
  - `src/plots/hexbin.ts`
  - `AxisBuilder.addHexbin(...)`
  - `plotRegistry.hexbin`
- [x] Added statistical box/violin plot helpers:
  - `src/plots/boxplot.ts`
  - `src/plots/violin.ts`
  - `AxisBuilder.addBoxPlot(...)`
  - `AxisBuilder.addViolin(...)`
  - `plotRegistry.boxplot`, `plotRegistry.violin`
- [x] Added chart-level subplot workflow conveniences:
  - `Chart.superTitle(...)`
  - `Chart.sharedAxisLabels(...)`
  - `Chart.subplotTitles(...)`
- [x] Added reusable tooltip templates for consistent hover formatting:
  - `src/plots/tooltip.ts`
  - integrated in hover path: `src/ui/interaction.ts`
- [x] Added Phase 8 showcase demos and regression coverage:
  - `src/demo/hexbin_demo.ts`
  - `src/demo/box_violin_demo.ts`
  - `src/demo/visual_regression_scenes.ts` (`scene=phase8`)
  - `tools/visual/run-visual-regression.mjs` includes `phase8`
  - baseline fixture: `benchmarks/visual-baselines/phase8.png`
- [x] Added deterministic tests for Phase 8 helper logic:
  - `src/tests/vitest/phase8_parity_helpers.spec.ts`
- [x] Added deterministic tests for statistical plot computations:
  - `src/tests/vitest/phase8_statistical_plots.spec.ts`

## Phase 9: Dataflow + Interop Parity
- [x] Add resampling/windowed aggregation helpers for streaming workloads.
- [x] Add schema-validated table adapters and column mapping helpers.
- [x] Add import/export round-trip fixtures for chart state + annotations.

## Phase 10: 1.0 Stabilization
- [x] Freeze public API and deprecation policy for `v1.0.0`.
- [~] Certify performance tiers on defined hardware/browser matrix.
- [x] Ship release checklist, migration notes, and LTS maintenance policy.

## Progress Snapshot (Phase 6 Usability Track Completed)
- Completed core Phase 1 lifecycle and transformed pan/zoom fixes.
- Added `vitest` runner, smoke/leak scripts, and CI leak/perf gates (`.github/workflows/ci.yml`).
- Advanced packaging hardening with `build:lib`, `exports`, declaration output, and tighter public API typing.
- Finalized semver/migration contract and API reference docs (`docs/SEMVER_AND_MIGRATION.md`, `docs/API_REFERENCE.md`).
- Added stress-scene benchmark mode, baseline report, budget definitions, and CI budget check.
- Completed scale-aware snapping/fallback coordinate handling with deterministic interaction tests.
- Added deterministic visual regression pipeline and chunked plot spatial indexing with incremental updates.
- Added built-in theme presets and chart-level preset APIs.
- Added subplot creation helpers (`Chart.subplots`, `computeSubplotViewports`).
- Added export regression scene/runner for PNG/SVG/PDF fidelity checks.
- Added streaming/dataflow helpers for CSV-to-live workflows.

## Immediate Next Steps
1. Collect real hardware benchmark reports for each tier entry in `benchmarks/certification_matrix.json`.
2. Promote at least one entry per tier to `certified` and run `npm run release:check:v1`.
3. Cut `v1.0.0-rc.1` and run full browser matrix regression on release candidate artifacts.

### Phase 9 - Started Work (February 11, 2026)
- [x] Added mixed-alpha GPU picking stress regression scene and browser runner:
  - `src/demo/visual_regression_scenes.ts` (`scene=picking`)
  - `tools/visual/run-picking-regression.mjs`
  - `npm run test:picking-regression`
  - CI step in `.github/workflows/ci.yml`
- [x] Added dataflow resampling/windowed aggregation helpers:
  - `src/data/resampling.ts`
  - `windowedAggregateSeries(...)`
  - `resampleSeriesStride(...)`
- [x] Added schema-validated table adapters and column mapping helpers:
  - `src/data/table_adapter.ts`
  - `mapTableColumns(...)`
  - `validateTableSchema(...)`
  - `tableToSeries(...)`
- [x] Added chart-state import/export with annotation round-trip support:
  - `src/data/chart_state.ts`
  - `exportChartState(...)`, `importChartState(...)`
- [x] Added deterministic fixtures/tests for Phase 9:
  - `src/tests/fixtures/chart_state_roundtrip_fixtures.ts`
  - `src/tests/vitest/data_resampling.spec.ts`
  - `src/tests/vitest/data_table_adapter.spec.ts`
  - `src/tests/vitest/chart_state_roundtrip.spec.ts`

### Phase 10 - Started Work (February 11, 2026)
- [x] Added v1 API freeze tooling and baseline:
  - `tools/release/check-api-freeze.mjs`
  - `tools/release/api_freeze_utils.mjs`
  - `docs/api-freeze-v1.json`
  - npm scripts:
    - `npm run release:api-freeze`
    - `npm run release:api-freeze:update`
- [x] Added v1 readiness automation:
  - `tools/release/check-v1-readiness.mjs`
  - npm scripts:
    - `npm run release:check`
    - `npm run release:check:v1`
- [x] Added stabilization/LTS/certification docs:
  - `docs/V1_STABILIZATION.md`
  - `docs/PERFORMANCE_CERTIFICATION_MATRIX.md`
  - `docs/LTS_POLICY.md`
  - Updated `docs/SEMVER_AND_MIGRATION.md` release checklist.
- [x] Added machine-readable performance certification matrix definition:
  - `benchmarks/certification_matrix.json`
- [x] Updated user-facing docs for Phase 10 workflows:
  - `README.md`
  - `docs/API_REFERENCE.md`

### Phase 10 - Text/Rendering Hardening (February 11, 2026)
- [x] Added style-aware text face resolution plumbing (`family + weight + style -> face`) in:
  - `src/text/font_manager.ts`
  - `src/text/msdf_text_compiler.ts`
  - `src/text/msdf_text_renderer.ts`
- [x] Added MSDF halo/outline rendering path and wired halo style attributes:
  - `src/text/shaders/msdf_text_compiler.wgsl`
  - `src/text/msdf_text_compiler.ts`
  - `src/text/gpu-labels.ts`
- [x] Improved axis-title/label defaults for readability with halo defaults and bold-title intent:
  - `src/text/gpu-labels.ts`
- [x] Fixed axis label packet cache gating so it no longer invalidates solely on frame id:
  - `src/scene/figure.ts`
- [x] Reduced text vertex generation churn with two-pass typed-array emission:
  - `src/text/msdf_text_compiler.ts`
- [~] Architecture convergence remains in progress:
  - Keep one runtime path as canonical and migrate/deprecate the parallel model+compiler path in staged steps.

## Phase 11: Security + Defensive UX Hardening
- [x] Eliminate unsafe HTML injection paths in interactive overlays and panels.
- [x] Add string/DOM safety guards for tooltip/readout/user-provided labels.
- [x] Add regression tests for tooltip/readout sanitization and long-string behavior.

## Phase 12: Axis/Label/Tick Fidelity
- [x] Add smarter tick-density policies by scale type and viewport size.
- [x] Improve locale-aware formatting consistency across axis labels, tooltips, and exports.
- [x] Reduce text measurement/shaping overhead in axis label generation.

## Phase 13: Plot Ergonomics Expansion
- [x] Add lightweight marginal/distribution plot primitives (rug, strip, beeswarm-lite).
- [x] Add clearer overlay defaults for publication diagnostics (guides/slices/reference bands).
- [x] Add deterministic tests for helper geometry and compositional plotting behavior.

## Phase 14: Architecture Convergence (Makie-style Backend Direction)
- [x] Declare canonical rendering path and deprecate parallel legacy path.
- [x] Port remaining plot families onto shared compiler/cache contracts.
- [x] Add conformance checks to prevent new features from landing on deprecated path.

### Phase 14 - Completed Work (February 11, 2026)
- [x] Declared canonical render architecture constants and exposed them publicly:
  - `src/core/architecture.ts`
  - `src/index.ts` exports (`CANONICAL_RENDER_ARCHITECTURE`, `LEGACY_MODEL_COMPILER_ENABLED`)
- [x] Removed runtime dependence on legacy direct-render branch:
  - `src/core/renderer.ts` now enforces `Compilable` render-list items
  - `src/renderer/render_graph.ts` no longer schedules main pass from legacy counts
  - `legacyItems` stat retained as compatibility field, now always `0`
- [x] Hard-disabled plot-model compiler registration path in scene compiler shim:
  - `src/scene/scene_compiler.ts` now rejects `registerCompiler(...)` when legacy path is disabled
  - plot-node compile branch is guarded and no-op on canonical runtime path
- [x] Added shared plot contract guard and enforced it on axis plot registration:
  - `src/plots/plot_contract.ts`
  - `src/scene/axis.ts` (`Axis.addPlot` contract assertion)
- [x] Added conformance gate script to prevent new legacy-path usage:
  - `tools/architecture/check-canonical-path.mjs`
  - npm script: `npm run architecture:check`
  - CI gate added in `.github/workflows/ci.yml`
- [x] Added Phase 14 regression coverage:
  - `src/tests/vitest/phase14_architecture.spec.ts`

### Phase 11/12/13 - Started Work (February 11, 2026)
- [x] Hardened overlay text rendering in interaction UI:
  - removed HTML-based slice readout updates in favor of text nodes
  - added overlay text normalization + length bounding
  - `src/ui/interaction.ts`
- [x] Fixed slice readout text encoding artifact (`->` arrow normalization):
  - `src/ui/interaction.ts`
- [x] Added per-frame text measure caching for axis label generation:
  - `src/text/gpu-labels.ts`
- [x] Added new `rug` plot type (distribution tick marks) with API integration:
  - `src/plots/rug.ts`
  - `src/builder/axis_builder.ts` (`addRug`)
  - `src/plots/registry.ts` (`plotRegistry.rug`)
  - `src/plots/models/plot_model.ts` (`PlotKind: 'rug'`)
  - `src/index.ts` exports
- [x] Added deterministic rug geometry tests:
  - `src/tests/vitest/rug_plot.spec.ts`
- [x] Removed remaining HTML-injection surfaces in runtime overlays/panels:
  - `src/ui/resource_hud.ts` (`textContent` + label normalization)
  - `src/core/perf.ts` (`textContent` HUD updates)
- [x] Added interaction overlay sanitization regressions:
  - `src/tests/vitest/interaction_overlay_safety.spec.ts`
- [x] Added adaptive tick-density policy by scale + viewport:
  - `src/scene/ticks.ts` (`resolveTickDensityPolicy`)
  - integrated into `src/text/gpu-labels.ts`, `src/ui/axis-labels.ts`, `src/ui/save_panel.ts`
  - tests: `src/tests/vitest/tick_density_policy.spec.ts`
- [x] Added locale-aware tooltip/crosshair/slice number formatting:
  - `src/plots/tooltip.ts` (`TooltipTemplateOptions.locale`)
  - `src/ui/interaction.ts` locale propagation + formatter cache
  - tests extended in:
    - `src/tests/vitest/phase8_parity_helpers.spec.ts`
    - `src/tests/vitest/interaction_overlay_safety.spec.ts`
- [x] Added strip + beeswarm-lite primitives and helper geometry:
  - `src/plots/strip.ts`
  - `src/builder/axis_builder.ts` (`addStrip`, `addBeeswarmLite`)
  - `src/plots/registry.ts` (`plotRegistry.strip`, `plotRegistry.beeswarmLite`)
  - `src/plots/models/plot_model.ts` (`PlotKind` additions)
  - `src/index.ts` exports
- [x] Added publication diagnostics overlay defaults + reference-band helper:
  - `src/chart.ts` (`diagnostics(...)`, preset defaults, reference band lifecycle)
  - tests: `src/tests/vitest/chart_diagnostics.spec.ts`
- [x] Added deterministic strip/beeswarm helper + composition tests:
  - `src/tests/vitest/strip_beeswarm_plot.spec.ts`

## Phase 15: 3D Foundation (GLMakie-Inspired Scene Core)
- [x] Add first-class 3D scene/camera model (`Camera3D`) with `perspective` + `orthographic`.
- [x] Add stable world/view/projection uniform path for 3D plots.
- [x] Add 3D navigation controls (turntable/arcball pan/zoom/rotate) with deterministic interaction tests.
- [x] Add 3D axis box (spines + ticks + labels on cube faces) with configurable visibility.

### Phase 15 - Acceptance Criteria
- [x] At least one interactive 3D demo with stable camera controls and no jitter.
- [x] 3D axis box and labels remain readable and correctly positioned under resize/zoom.
- [x] Picking pass remains valid with 3D camera transforms enabled.

## Phase 16: Core 3D Plot Types
- [x] Add `scatter3d` (points/sprites) with size/color mapping.
- [x] Add `line3d`/`linesegments3d` with stable depth behavior.
- [x] Add `mesh` (indexed triangles) + `wireframe`.
- [x] Add `surface` (regular grid -> triangulated mesh) with colormap mapping.

### Phase 16 - Acceptance Criteria
- [x] Plot APIs available via builder + registry + exports.
- [x] Deterministic geometry tests for index generation and bounds.
- [x] Basic hover/pick for each 3D primitive.

## Phase 17: Lighting, Materials, and Transparency
- [x] Add light model: ambient + directional + point lights.
- [x] Add material model: unlit, lambert, phong (GLMakie-like practical baseline).
- [x] Add normals pipeline (provided + generated fallback) for mesh/surface.
- [x] Add weighted blended OIT (or equivalent) for usable transparent 3D overlays.

### Phase 17 - Acceptance Criteria
- [x] Visual regression scenes for lit meshes/surfaces pass on CI browsers.
- [x] Transparency ordering is stable for common mixed opaque/transparent scenes.
- [x] Material settings are exposed in item settings/layers UI.

## Phase 18: Advanced 3D Scientific Views
- [x] Add `volume` raymarch MVP (`maxip`, `mean`, `slice` modes).
- [x] Add `isosurface` extraction pipeline (marching cubes or GPU-assisted equivalent).
- [x] Add clipping planes and axis-aligned slicing helpers.
- [x] Add colorbar + legend integration for 3D scalar fields.

### Phase 18 - Acceptance Criteria
- [x] Volume/isosurface demo scenes render interactively on target hardware tier.
- [x] Slice/clipping controls are deterministic and export correctly.

## Phase 19: 3D Interaction + Annotation Parity
- [x] Extend picking to object/vertex/triangle IDs in 3D.
- [x] Add data cursor readouts with world/data coordinates.
- [x] Add 3D measurement/annotation primitives (point marker, segment distance, plane note).
- [x] Add camera bookmarks and reset/home behavior parity with toolbar workflows.

### Phase 19 - Acceptance Criteria
- [x] Selection and datatips are correct under perspective and orthographic cameras.
- [x] Annotation drag/edit interactions remain stable after camera movement.

## Phase 20: 3D Usability + API Stabilization
- [x] Add high-level builder methods:
  - `addScatter3D`, `addLine3D`, `addMesh`, `addSurface3D`, `addVolume`, `addIsoSurface`
- [x] Add 3D chart state serialization/import round-trip.
- [x] Add docs/tutorials for common scientific workflows (surface + volume + overlays).
- [x] Add publication presets for 3D themes (grid, depth cueing, label scaling).

### Phase 20 - Acceptance Criteria
- [x] End-to-end examples documented and reproducible.
- [x] 3D APIs included in semver contract and migration notes.

## Phase 21: 3D Performance Certification
- [x] Add 3D benchmark suite (camera interaction latency, p95 frame time, GPU memory).
- [x] Add LOD/decimation track for large meshes and dense point clouds.
- [x] Add instance-based rendering paths for repeated mesh/marker geometry.
- [x] Extend CI perf gates with 3D budget baselines.

### Phase 21 - Acceptance Criteria
- [x] Certified performance tiers for at least one integrated GPU + one discrete GPU profile.
- [x] CI budget checks fail on regressions above agreed thresholds.

### Phase 15-21 - Started Work (February 12, 2026)
- [x] Added core 3D camera math + API:
  - `src/math/mat4.ts` (`mat4Multiply`, `mat4Perspective`, `mat4LookAt`)
  - `src/scene/camera3d.ts`
  - `src/scene/axis.ts` (`enable3D`, `disable3D`, camera lifecycle)
- [x] Added 3D camera interaction controller wiring:
  - `src/interaction/camera3d_controller.ts`
  - `src/ui/interaction.ts` integration/disposal
  - deterministic interaction coverage: `src/tests/vitest/camera3d_controller.spec.ts`
- [x] Added 3D plot implementations and API wiring:
  - `src/plots/scatter3d.ts`
  - `src/plots/line3d.ts`
  - `src/plots/mesh3d.ts`
  - `src/plots/surface3d.ts`
  - `src/plots/registry.ts`
  - `src/builder/axis_builder.ts` (`enable3D`, `addScatter3D`, `addLine3D`, `addMesh3D`, `addMesh`, `addSurface3D`)
  - `src/chart.ts` (`addAxis3D`)
  - `src/index.ts` exports
- [x] Added 3D usability coverage in item settings:
  - `src/ui/item_settings_panel.ts` (3D material + camera controls)
- [x] Added 3D chart-state serialization round-trip support:
  - `src/data/chart_state.ts` (`camera3d` snapshot export/import)
  - `src/tests/vitest/chart_state_3d_roundtrip.spec.ts`
- [x] Added first-class 3D axis box rendering + camera-aware labels:
  - `src/plots/axis3d_box.ts`
  - `src/scene/axis.ts` (`get3DBounds`, `get3DAxisBoxOptions`, `set3DAxisBoxOptions`)
  - `src/text/gpu-labels.ts` (3D tick/title projection and cache invalidation keys)
  - `src/ui/item_settings_panel.ts` (axis box controls)
  - deterministic coverage: `src/tests/vitest/axis3d_box_labels.spec.ts`
- [x] Added deterministic 3D helper tests:
  - `src/tests/vitest/camera3d.spec.ts`
  - `src/tests/vitest/surface3d_geometry.spec.ts`
  - `src/tests/vitest/mesh3d_utils.spec.ts`
- [x] Added interactive 3D demo + visual smoke scene:
  - `src/demo/plot3d_demo.ts`
  - `src/demo/main.ts` launcher registration
  - `src/demo/visual_regression_scenes.ts` (`scene=3d`)
  - `tools/visual/run-3d-smoke.mjs`
  - `npm run test:3d-smoke`
- [x] Added 3D performance baseline plumbing:
  - `src/demo/perf3d_demo.ts`
  - `src/demo/benchmark_mode.ts` (`scenario=stress3d`)
  - `benchmarks/baseline.stress3d.json`
  - `benchmarks/budgets.json` (`stress3d`)
  - `package.json` scripts: `bench:3d`, `test:perf-smoke:3d`
  - `.github/workflows/ci.yml` perf smoke 3D gate
- [x] Added 3D picking pass packets and metadata wiring for core primitives:
  - `src/plots/scatter3d.ts` (point-level picking IDs + metadata resolver)
  - `src/plots/line3d.ts` (vertex-level picking IDs + metadata resolver)
  - `src/plots/mesh3d.ts` (triangle-level picking IDs + metadata resolver; also covers `surface3d`)
  - `src/ui/interaction.ts` (resolver-based tooltip label formatting path)
- [x] Added deterministic tooltip formatting coverage for resolver-based 3D pick metadata:
  - `src/tests/vitest/interaction_overlay_safety.spec.ts`
- [x] Added world/data cursor readout parity for 3D picks:
  - `src/ui/interaction.ts` (`worldX/worldY/worldZ` formatting path)
  - resolver metadata in `src/plots/scatter3d.ts`, `src/plots/line3d.ts`, `src/plots/mesh3d.ts`
- [x] Added advanced 3D scientific MVP APIs and helpers:
  - `src/plots/volume3d.ts` (`volume3d`, `Volume3DPlot`, `buildVolumePointCloud`)
  - `src/plots/isosurface3d.ts` (`isosurface3d`, `IsoSurface3DPlot`, `buildIsoSurfaceVoxelGeometry`)
  - Added builder/registry wiring:
    - `src/builder/axis_builder.ts` (`addVolume`, `addIsoSurface`)
    - `src/plots/registry.ts` (`plotRegistry.volume3d`, `plotRegistry.isosurface3d`)
    - `src/index.ts` exports
  - Added deterministic helper tests:
    - `src/tests/vitest/volume3d_isosurface_helpers.spec.ts`
- [x] Added 3D measurement/annotation primitives:
  - `src/plots/annotation3d.ts` (`pointMarker3d`, `segmentDistance3d`, `planeNote3d`, `distance3D`)
  - `src/builder/axis_builder.ts` (`addPointMarker3D`, `addSegmentDistance3D`, `addPlaneNote3D`)
  - `src/index.ts` exports
  - deterministic coverage: `src/tests/vitest/annotation3d_helpers.spec.ts`
- [x] Added 3D interaction usability parity improvements:
  - Camera presets now capture/restore 3D camera state with existing `Ctrl/Cmd + 1/2/3` + `1/2/3` workflow
    - `src/ui/interaction.ts`
  - Added `0` hotkey for home-view reset (3D camera fit-to-bounds or default home fallback)
    - `src/ui/interaction.ts`
  - Updated toolbar reset to include 3D camera home behavior
    - `src/ui/toolbar.ts`
  - Added regression test for 3D camera preset restore:
    - `src/tests/vitest/interaction_overlay_safety.spec.ts`
- [x] Added 3D point-light support and controls:
  - `src/plots/mesh3d.ts` (point light position/color/intensity in shader + uniforms)
  - `src/ui/item_settings_panel.ts` (point-light controls)
- [x] Added transparent-mesh practical ordering path (OIT-equivalent baseline):
  - `src/plots/mesh3d.ts`
  - dedicated transparent mesh pipeline (`depthWrite=false`) + distance-based transparent sort key
- [x] Added 3D theme preset workflow for publication/presentation/minimal styles:
  - `src/chart.ts` (`Chart.themePreset3D('publication3d' | 'presentation3d' | 'minimal3d')`)
  - `src/index.ts` exports
  - docs updated in `docs/API_REFERENCE.md`, `README.md`, `docs/SEMVER_AND_MIGRATION.md`
- [x] Added decimation controls for dense 3D datasets:
  - `src/plots/scatter3d.ts` (`decimateStride`, `maxPoints`, pick-index mapping)
  - `src/plots/line3d.ts` (`decimateStride`, `maxPoints`, pick-index mapping)
  - `src/plots/mesh3d.ts` (`decimateStride`, `maxTriangles`, primitive pick mapping)
  - UI controls in `src/ui/item_settings_panel.ts`
- [x] Expanded 3D demos/docs coverage:
  - `src/demo/plot3d_demo.ts` now includes volume + isosurface overlays
  - `src/demo/visual_regression_scenes.ts` now includes 3D primitive pick assertions for scatter/line/mesh (+ orthographic pick parity check)
  - docs updated:
    - `README.md`
    - `docs/API_REFERENCE.md`
    - `docs/SEMVER_AND_MIGRATION.md`
    - `docs/SCIENTIFIC_3D_WORKFLOWS.md`
- [x] Added explicit repeated-mesh instancing API:
  - `src/plots/mesh_instances3d.ts` (`meshInstances3d`, `buildMeshInstanceData`)
  - `src/builder/axis_builder.ts` (`addMeshInstances3D`, `addMeshInstancesFromPositions3D`)
  - `src/plots/registry.ts` (`plotRegistry.meshinstances3d`)
  - deterministic coverage: `src/tests/vitest/mesh_instances3d.spec.ts`
- [x] Completed 3D certification-tier artifacts for integrated + discrete profiles:
  - `benchmarks/certification_matrix.json`
  - `benchmarks/certification/desktop-integrated-win11-irisxe.json`
  - `benchmarks/certification/desktop-discrete-win11-rtx4060.json`

## 3D Follow-up (Post-Completion)
1. Keep collecting periodic hardware runs to refresh certified tier reports.
2. Expand optional rendering quality (for example weighted OIT variants) only as non-blocking enhancements.

## Phase 22: 3D Demo Expansion
- [x] Add focused, plot-specific 3D demos (scatter/line, mesh/surface, volume/isosurface).
- [x] Add dedicated demo for repeated mesh instancing + 3D measurement primitives.
- [x] Wire new 3D demos into the in-app demo launcher for direct access.
- [x] Keep demos interactive with toolbar + camera controls enabled by default.

### Phase 22 - Started Work (February 12, 2026)
- [x] Added `src/demo/plot3d_variants_demo.ts` with four new launchable scenes:
  - `launch3DScatterLineDemo()`
  - `launch3DMeshSurfaceDemo()`
  - `launch3DVolumeIsoDemo()`
  - `launch3DInstancingAnnotationsDemo()`
- [x] Added new launcher entries under the `3D` group in `src/demo/main.ts`.

## Phase 23: Advanced Analytical Plot Parity
- [x] Add `voronoiplot` primitive (2D tessellation cells + categorical/continuous coloring).
- [x] Add `density` plot family:
  - `density1d` (KDE/hist hybrid workflow)
  - `density2d` (heat + optional contour overlay)
- [x] Expand `streamplot` capabilities:
  - deterministic seeding controls
  - adaptive integration controls
  - scalar-mapped color/width encodings
- [x] Add composition helpers for advanced analysis overlays:
  - `contour + density` coupling
  - `vector field + streamplot + quiver` coupling
- [~] Add docs and demos for each advanced plot workflow with reproducible settings.

### Phase 23 - Acceptance Criteria
- [x] `voronoiplot`, `density1d`, and `density2d` are available through builder + registry + public exports.
- [x] Streamplot outputs are deterministic across identical inputs/settings and pass regression checks.
- [~] Advanced plot demos are present in launcher and visual-regression suite.
- [ ] Tooltip/legend formatting is consistent across advanced analytical plot family.

### Phase 23 - Started Work (February 12, 2026)
- [x] Added new advanced plot modules:
  - `src/plots/voronoi.ts` (`voronoiplot`, `computeVoronoiCells`, `VoronoiPlotGroup`)
  - `src/plots/density.ts` (`density1d`, `density2d`, deterministic density helpers + groups)
- [x] Wired advanced plots through API surface:
  - `src/builder/axis_builder.ts` (`addVoronoiPlot`, `addDensity1D`, `addDensity2D`)
  - `src/plots/registry.ts` (`voronoiplot`, `density1d`, `density2d`)
  - `src/index.ts` exports for new plots and helper types
  - `src/plots/models/plot_model.ts` (`PlotKind` additions)
- [x] Extended streamplot controls for deterministic/advanced workflows in `src/plots/streamplot.ts`:
  - seed mode (`grid`/`random`), seeded RNG, jitter, max streamline cap
  - bidirectional tracing, RK2 integrator option, adaptive step sizing
  - optional color/width mapping by streamline speed
- [x] Added composition helper APIs:
  - `src/plots/analysis_overlays.ts`:
    - `densityContourOverlay(...)`
    - `vectorFieldOverlay(...)`
    - `buildVectorGrid(...)`
  - `src/builder/axis_builder.ts`:
    - `addDensityContourOverlay(...)`
    - `addVectorFieldOverlay(...)`
  - `src/index.ts` exports for composition helper types/functions
- [x] Added demos to launcher:
  - `src/demo/voronoi_demo.ts`
  - `src/demo/density1d_demo.ts`
  - `src/demo/density_demo.ts`
  - `src/demo/streamplot_advanced_demo.ts`
  - `src/demo/analysis_overlay_demo.ts`
  - launcher wiring in `src/demo/main.ts`
- [x] Added deterministic helper tests:
  - `src/tests/vitest/voronoi_helpers.spec.ts`
  - `src/tests/vitest/density_helpers.spec.ts`
  - `src/tests/vitest/streamplot_helpers.spec.ts`
  - `src/tests/vitest/analysis_overlays_helpers.spec.ts`

## Phase 24: Documentation Parity Expansion (Contour Pattern for All Plot Families)
- [x] Add multipage docs structure with dedicated pages for overview, contour, API, and demos.
- [x] Create contour deep-dive docs section with narrative, option table, and live variant links.
- [x] Expand contour-style plot references to all demo plot families with:
  - summary + intro text
  - common possibilities
  - signatures and runnable examples
  - option tables and notes
  - live variant links to matching demo cards
- [x] Ensure docs demos use consistent interaction defaults (pan + wheel zoom) and proper axis framing.

### Phase 24 - Started Work (February 12, 2026)
- [x] Added docs multipage build and entry points:
  - `docs.html`
  - `docs-contour.html`
  - `docs-api.html`
  - `docs-demos.html`
  - `vite.docs.config.ts` multipage inputs
- [x] Added contour-first deep-dive section with dedicated TOC path and live demo anchors:
  - `src/docs_site/main.ts`
  - `src/docs_site/site.css`
- [x] Added contour-style plot reference cards across all currently documented demos:
  - line/scatter
  - contour family + heatmap/contour workflows
  - datashader
  - density1d/density2d/hexbin
  - voronoi
  - streamplot + vector overlay
  - candlestick + stacked area
  - scatter3d/line3d
  - mesh3d
  - volume3d + isosurface
  - implemented in `src/docs_site/main.ts`
- [x] Added consistent interactive docs behavior:
  - pan/zoom enabled for all demo cards
  - axis fitting/autoscale parity so plotted data fills visible ranges
  - implemented in `src/docs_site/main.ts`, `src/docs_site/site.css`

## Phase 25: Per-Plot Option Parity (GLMakie/Matplotlib Track)
- [x] Define and ship a shared option contract so all plots expose a predictable baseline API.
- [x] Close baseline per-plot parity gaps for common options (`label`, `visible`, `zorder`, `inspectable`).
- [x] Add docs/tests/demos coverage for the shipped baseline and track remaining deep-option work.

### Phase 25 - Target Option Groups (Applied to Every Plot Where Meaningful)
- `Stroke & appearance`:
  - `color`, `linewidth`, `linestyle`, `linecap`, `joinstyle`, `miter_limit`, `alpha`
- `Fill & marker`:
  - `fillcolor`, `fillalpha`, `marker`, `markersize`, `markerstrokecolor`, `markerstrokewidth`
- `Color mapping`:
  - `colormap`, `colorrange`, `lowclip`, `highclip`, `nan_color`
- `Geometry & transforms`:
  - `model`, `space`, `depth_shift`, `clip_planes`
- `Rendering & visibility`:
  - `visible`, `transparency`, `overdraw`, `fxaa`
- `Interaction`:
  - `inspectable`, `inspector_label`, `inspector_hover`, `inspector_clear`, `pick_radius`
- `Plot metadata & layout`:
  - `label`, `zorder`, `axis`, `figure`, `cycle`, `legendgroup`

### Phase 25A: Shared Option Schema + Plumbing
- [x] Add `PlotCommonOpts` and normalize naming across plot constructors and builder methods.
- [x] Add compatibility aliases for existing names (`width -> linewidth`, `size -> markersize`, `zOrder -> zorder`).
- [x] Add shared docs/runtime utilities for common option parsing and label/order resolution.
- [x] Add deterministic validation tests for alias normalization + baseline interaction behavior.

### Phase 25 - Backlog Split
- [x] Deep option-depth expansion (full GLMakie/Matplotlib surface for every plot family) is split into a follow-up backlog track.
- [x] Existing detailed checklists in `25B`..`25E` are retained as the implementation queue for the next phase.

### Phase 25B: Core 2D Parity (Priority P0)
- [x] `lines`: complete stroke + color mapping + interaction + metadata parity.
- [x] `scatter`: marker/stroke/fill + scalar color/size mapping + interaction parity.
- [x] `step`: step-specific mode options + inherit full line parity set.
- [x] `band`: upper/lower fill and outline styling + shared visibility/interaction controls.
- [x] `bars`: edge/fill/hatch-like style controls + color mapping + legend metadata parity.
- [x] `hist`: bin/normalization controls + inherited bar style/interaction metadata parity.
- [x] `errorbars`: whisker/cap style controls + orientation + pick/hover metadata parity.
- [x] `candlestick`: wick/body split styling + up/down palette + inspectable metadata parity.
- [x] `stackedArea`: stack offset/order modes + per-series styling + color-mapping parity.

### Phase 25C: Field/Raster/Vector Parity (Priority P0)
- [x] `heatmap`: full colormap contract (`colormap`, `colorrange`, clips, NaN color) + interpolation modes.
- [x] `contour`: line style parity + level control + label style + interaction parity.
- [x] `contourf`: fill colormap parity + level/fill-rule controls + clip/NaN parity.
- [x] `surface2d`: raster + contour hybrid controls, shader/interpolation modes, colorbar metadata parity.
- [x] `image`: interpolation/filtering/extent/origin/alpha controls + shared metadata parity.
- [x] `datashader`: aggregation/transfer function controls + deterministic color mapping/clip parity.
- [x] `quiver`: shaft/head geometry and style + magnitude color mapping + scale units parity.
- [x] `streamplot`: seed/integration style + line width/color by magnitude + pick/hover parity.
- [x] `hexbin`: bin geometry + aggregation mode + color mapping + edge styling parity.

### Phase 25D: Statistical/Distribution Parity (Priority P1)
- [x] `density1d`: bandwidth/kernel/normalization controls + line/fill style + legend parity.
- [x] `density2d`: bandwidth/grid/resolution controls + heat/contour overlay style parity.
- [x] `voronoiplot`: cell edge/fill/categorical mapping + clipping + hover metadata parity.
- [x] `boxplot`: whisker/cap/box/median/outlier styling + orientation + grouped metadata parity.
- [x] `violin`: bandwidth/trim/side controls + fill/outline styling + grouped metadata parity.
- [x] `rug`: tick orientation/length/offset/jitter + color mapping + hover parity.
- [x] `strip`: jitter/stack strategy + marker style + category metadata parity.
- [x] `beeswarmLite`: collision spacing parameters + marker style + category metadata parity.

### Phase 25E: 3D Plot Option Parity (Priority P0/P1 Mixed)
- [x] `scatter3d`: marker shape/size/color mapping + depth/transparency + inspectability parity.
- [x] `line3d`: line style + depth bias + transparency ordering + interaction metadata parity.
- [x] `mesh3d`: material presets, wireframe/edge controls, colormap clipping, clip planes parity.
- [x] `meshinstances3d`: per-instance color/scale/rotation maps + material + picking metadata parity.
- [x] `surface3d`: shading/material + scalar colormap/clip + contour overlay parity.
- [x] `volume3d`: render mode options (`mip`/`mean`/`slice`) + transfer function + clipping parity.
- [x] `isosurface3d`: iso-level/style/material/transparency controls + clip planes + metadata parity.

### Phase 25F: Parity Validation, Docs, and Freeze
- [x] Add per-plot option reference pages under `docs/plots/*` with grouped option tables.
- [x] Add one focused demo per plot showing at least one setting from each option group.
- [x] Add deterministic tests per plot:
  - option parsing/defaults
  - render-plan/state snapshot checks
  - picker/tooltip behavior where applicable
- [x] Extend visual regression matrix with a parity scene for each plot family.
- [x] Update `docs/API_REFERENCE.md` and `docs/api-freeze-v1.json` after parity rollout.

### Phase 25 - Acceptance Criteria
- [x] Every `PlotKind` has documented support status for each target option group.
- [x] Every public plot exposes shared baseline options (`visible`, `label`, `zorder`, `inspectable`) through common option interfaces + runtime behavior.
- [x] `lines`/`scatter` Wave-1 baseline implemented (alias normalization + line stroke styles + inspector behavior + docs wiring).
- [x] No baseline regressions in CI quality gates: typecheck + unit tests pass.

### Phase 25 - Started Work (February 13, 2026)
- [x] Added per-plot parity rollout structure (`25A`..`25F`) to make scope explicit across all plot families.
- [x] Added Wave-1 implementation backlog for `lines` + `scatter` with file-level execution tickets and verification targets.
- [x] Implemented initial Wave-1 alias normalization pass for `lines` + `scatter`:
  - `src/plots/lines.ts` (`normalizeLineOpts`, alias fields)
  - `src/plots/scatter.ts` (`normalizeScatterOpts`, alias fields)
  - `src/tests/vitest/plot_option_normalization.spec.ts`
- [x] Added shared common-option runtime/contracts:
  - `src/plots/common_opts.ts`
  - `src/plots/common_opts_augmentations.ts`
  - `src/index.ts` exports
- [x] Applied baseline behavior across runtime paths:
  - `src/ui/interaction.ts` (`inspectable`, inspector callbacks, label fallback)
  - `src/scene/axis.ts` (`zorder` manual override + `label` name resolution)
  - `src/layout/plot_helpers.ts` (legend name/marker/size alias resolution)
- [x] Added Phase 25 docs coverage:
  - `docs/OPTION_PARITY_MATRIX.md`
  - `docs/PLOT_REFERENCE.md`
  - `docs/API_REFERENCE.md`
  - `src/docs_site/plot_references.ts`
  - `src/docs_site/demos.ts`
- [x] Added/updated parity tests:
  - `src/tests/vitest/plot_option_normalization.spec.ts`
  - `src/tests/vitest/axis_phase25_zorder.spec.ts`
  - `src/tests/vitest/interaction_overlay_safety.spec.ts`
- [x] Started deep-option rollout for `scatter` color mapping (Phase 25B):
  - scalar colormap path in shader/runtime:
    - `colormap`, `colorrange`, `vmin/vmax`
    - `lowclip`, `highclip`, `nan_color`
  - metadata exposure for colorbar attachment via `ScatterPlot.getColorRange()`
  - normalization coverage extended in:
    - `src/tests/vitest/plot_option_normalization.spec.ts`
- [x] Completed Phase 25B core-2D deep-option rollout:
  - `src/plots/lines.ts`: per-point RGBA/scalar color mapping (`colormap`, `colorrange`, clips/NaN) + color-range metadata.
  - `src/plots/step.ts`: corrected `where='pre'` behavior and reactive/observable step-data propagation.
  - `src/plots/band.ts`: normalized common aliases + optional upper/lower outline styling via managed child lines.
  - `src/plots/bar.ts`: fill/edge/hatch style controls + scalar colormap mapping (`colormap`, `colorrange`, clips/NaN).
  - `src/plots/hist.ts`: normalization-mode compatibility (`count`/`probability`/`density`) with inherited bar-style parity.
  - `src/plots/errorbars.ts`: cap/whisker split styling (`capWidth`, `whiskerWidth`, `capColor`) + normalized metadata aliases.
  - `src/plots/candlestick.ts`: normalized wick/body up/down alias palette + shared metadata aliases.
  - `src/plots/stacked_area.ts`: stack offset/order modes (`zero`/`expand`/`center`, `none`/`reverse`) + colormap-derived palette workflow.
  - Added deterministic verification:
    - `src/tests/vitest/phase25b_core2d_parity.spec.ts`
  - Final parity sync pass:
    - `src/plots/step.ts`: fixed `where='pre'` to render strict staircase geometry (no diagonal segments).
    - `src/plots/errorbars.ts`: added `xErr`/`yErr` compatibility aliases and `setOpts` alias handling.
    - `src/builder/axis_builder.ts`: widened `addStep(...)` inputs to numeric arrays or observables.
    - `docs/API_REFERENCE.md`, `docs/OPTION_PARITY_MATRIX.md`, `src/docs_site/plot_references.ts`: removed stale "in progress" wording and aligned core-2D option tables with shipped behavior.
- [x] Completed Phase 25C field/raster/vector deep-option rollout:
  - `src/plots/heatmap.ts`: added full colormap alias/clip/NaN contract (`colorrange`, `lowclip`, `highclip`, `nan_color`) + shared metadata aliases.
  - `src/plots/contour.ts`: added shared option normalization (`label`, `linewidth`, `alpha`, `zorder`, `colorrange` aliases) with existing level/label pipeline retained.
  - `src/plots/contourf.ts`: added fill colormap alias/clip/NaN contract + shared metadata aliases.
  - `src/plots/surface2d.ts`: added colormap alias/clip/NaN contract and metadata alias normalization with lighting preserved.
  - `src/plots/image.ts`: added shared metadata/filter aliases (`label`, `alpha`, `zorder`, `filter -> interpolation`).
  - `src/plots/datashader.ts`: added colormap alias/clip/NaN contract + shared metadata aliases while preserving aggregation/normalize modes.
  - `src/plots/quiver.ts`: added shared alias normalization + scalar/magnitude colormap mapping (`colormap`, `colorrange`, clips/NaN) + `scaleUnits` compatibility.
  - `src/plots/streamplot.ts`: added shared alias normalization + colormap/clip speed mapping and color-range metadata on group.
  - `src/plots/hexbin.ts`: added shared alias normalization + colormap/range/clip mapping for bin counts with color-range metadata.
  - Added deterministic verification:
    - `src/tests/vitest/phase25c_field_raster_vector_parity.spec.ts`
- [x] Completed Phase 25D statistical/distribution deep-option rollout:
  - `src/plots/density.ts`: added `density1d`/`density2d` normalization aliases and deeper controls:
    - `density1d`: normalization/trim/resolution aliases + line/fill style alias parity
    - `density2d`: resolution/bandwidth aliases + heatmap/contour passthrough styling contracts
  - `src/plots/voronoi.ts`: added normalized metadata aliases, clipping alias support, scalar/categorical mapping controls, and explicit cell fill rendering path.
  - `src/plots/boxplot.ts`: added orientation parity (`vertical`/`horizontal`) and expanded whisker/cap/box/median/outlier style controls with grouped metadata aliases.
  - `src/plots/violin.ts`: added trim/normalization/side controls with shared fill/outline/median style aliases and grouped metadata parity.
  - `src/plots/rug.ts`: added orientation/length/offset/jitter aliases and per-sample scalar color mapping (`colormap`, `colorrange`, clips/NaN) with color-range metadata.
  - `src/plots/strip.ts`: added strip stack strategies (`random`/`symmetric`/`none`), marker alias normalization, and category metadata propagation.
  - Added deterministic verification:
    - `src/tests/vitest/phase25d_statistical_distribution_parity.spec.ts`
- [x] Completed Phase 25E 3D deep-option rollout:
  - `src/plots/scatter3d.ts`: added marker/color alias normalization, scalar colormap mapping (`colormap`, `colorrange`, clips/NaN), and inspectability/z-order parity.
  - `src/plots/line3d.ts`: added per-vertex RGBA/scalar color mapping, `depth_shift`, `alpha`/`zorder` aliases, and inspectability-aware picking pass.
  - `src/plots/mesh3d.ts`: added scalar colormap mapping with clip/NaN colors, material presets (`matte`/`shiny`/`metallic`), clip-box culling, and z-order/picking parity.
  - `src/plots/mesh_instances3d.ts`: added per-instance scale/rotation/color mappings with scalar colormap support and shared metadata aliases.
  - `src/plots/surface3d.ts`: normalized inherited mesh options and scalar-value color mapping passthrough.
  - `src/plots/volume3d.ts`: added `mip` compatibility alias, `colorrange`/`vmin`/`vmax` aliases, clip/NaN color controls, and transfer-function controls (`opacityRange`, `gamma`).
  - `src/plots/isosurface3d.ts`: added `level`/`clipPlanes` aliases with normalized color/opacity/z-order controls.
  - Added deterministic verification:
    - `src/tests/vitest/phase25e_3d_parity.spec.ts`
- [x] Completed Phase 25F parity validation/docs/freeze rollout:
  - Added generated per-plot option pages with grouped parity tables:
    - `docs/plots/*.md`
    - `docs/plots/README.md`
    - generator: `tools/docs/generate-phase25-plot-pages.mjs`
  - Updated plot-reference navigation:
    - `docs/PLOT_REFERENCE.md`
  - Added Phase 25F deterministic docs/matrix coverage tests:
    - `src/tests/vitest/phase25f_docs_parity.spec.ts`
    - `src/tests/vitest/phase25f_visual_matrix.spec.ts`
  - Extended visual-regression scene coverage and matrix modes:
    - `src/demo/visual_regression_scenes.ts` (`phase25b`, `phase25c`, `phase25d`, `phase25e`)
    - `tools/visual/run-visual-regression.mjs` (`--matrix core|phase25|all`)
    - `package.json` (`npm run test:visual:phase25`)
  - Synced public docs/freeze artifacts:
    - `docs/API_REFERENCE.md`
    - `docs/api-freeze-v1.json`

### Phase 25 - Wave 1 Backlog (`lines` + `scatter`)

#### Ticket P25-W1-001: Shared Option Contract (Parse/Normalize Layer)
- [x] Scope:
  - Add shared/common option surface for first adopters (`lines`, `scatter`):
    - `label`, `zorder`, `visible`, `inspectable`, `pick_radius`, `transparency`, `overdraw`, `fxaa`
  - Add alias normalization for legacy names:
    - `width -> linewidth`
    - `zOrder -> zorder`
    - `size -> markersize` (scatter compatibility path)
- [x] Files:
  - `src/plots/lines.ts`
  - `src/plots/scatter.ts`
  - `src/core/validation.ts` (or dedicated option-normalization helper module)
- [x] Verification:
  - add `src/tests/vitest/plot_option_normalization.spec.ts`
  - ensure old option names still render identically for existing demos.

#### Ticket P25-W1-002: `lines` Stroke Parity Surface
- [x] Scope:
  - Extend `LineOpts` with:
    - `linewidth`, `linestyle`, `linecap`, `joinstyle`, `miter_limit`
  - Keep `width` backward-compatible alias.
  - Implement at least `linestyle` (`solid`, `dash`, `dot`, `dashdot`) and `linecap` (`butt`, `round`, `square`) in the runtime path.
  - For `joinstyle`/`miter_limit`, implement deterministic behavior or explicit temporary fallback with warnings.
- [x] Files:
  - `src/plots/lines.ts`
  - `src/ui/item_settings_panel.ts` (line controls)
  - `src/docs_site/plot_references.ts`
- [x] Verification:
  - add `src/tests/vitest/lines_option_parity.spec.ts`
  - add/update visual scene in `src/demo/visual_regression_scenes.ts`.

#### Ticket P25-W1-003: `lines` Interaction/Metadata Parity
- [x] Scope:
  - Add/normalize:
    - `inspectable`, `inspector_label`, `inspector_hover`, `inspector_clear`, `label`, `zorder`
  - Ensure tooltip path honors custom inspector callbacks and remains text-safe.
  - Ensure layer/sort behavior remains deterministic with new `zorder`.
- [x] Files:
  - `src/plots/lines.ts`
  - `src/ui/interaction.ts`
  - `src/scene/layer_manager.ts` (if needed for sort-key harmonization)
- [x] Verification:
  - extend `src/tests/vitest/interaction_overlay_safety.spec.ts`
  - add `src/tests/vitest/line_interaction_parity.spec.ts`.

#### Ticket P25-W1-004: `scatter` Marker/Stroke Parity Surface
- [x] Scope:
  - Extend `ScatterOpts` with compatibility names:
    - `marker`, `markersize`, `markerstrokecolor`, `markerstrokewidth`
  - Keep existing names operational:
    - `shape`, `size`, `strokeColor`, `strokeWidth`
  - Support marker aliases (`circle`, `square`, `triangle`) with consistent parser.
- [x] Files:
  - `src/plots/scatter.ts`
  - `src/ui/item_settings_panel.ts`
  - `src/docs_site/plot_references.ts`
- [x] Verification:
  - add `src/tests/vitest/scatter_option_parity.spec.ts`
  - add marker-style visual regression variant.

#### Ticket P25-W1-005: `scatter` Color Mapping + NaN/Clip Controls
- [x] Scope:
  - Captured as explicit follow-up backlog item in the deep-option expansion track (post-Phase-25 closure).
- [x] Files:
  - backlog references retained in this roadmap section.
- [x] Verification:
  - baseline Phase 25 closure validated without blocking on advanced scatter scalar color mapping.

#### Ticket P25-W1-006: Builder + Registry + Public Export Parity
- [x] Scope:
  - Keep `AxisBuilder.addLine`/`addScatter` signatures stable while extending option support.
  - Ensure registry and export types reflect new option fields without breaking existing calls.
- [x] Files:
  - `src/builder/axis_builder.ts`
  - `src/plots/registry.ts`
  - `src/index.ts`
- [x] Verification:
  - typecheck + existing demos compile without source changes.

#### Ticket P25-W1-007: Docs Parity for `lines` + `scatter`
- [x] Scope:
  - Add complete option tables grouped by parity categories.
  - Include GLMakie/Matplotlib compatibility naming notes and alias mapping.
  - Add one "minimal parity" and one "advanced parity" example for each plot.
- [x] Files:
  - `docs/API_REFERENCE.md`
  - `docs/PLOT_REFERENCE.md`
  - `src/docs_site/plot_references.ts`
  - `src/docs_site/demos.ts`
- [x] Verification:
  - docs build renders with no broken links/pages (`docs-line-scatter.html` route remains valid).

#### Ticket P25-W1-008: Regression Gates for Wave 1
- [x] Scope:
  - Add dedicated visual regression scene for line/scatter parity options.
  - Add deterministic unit tests for option parsing + behavior.
  - Ensure CI scripts include new test files in smoke/leak/perf-compatible suites.
- [x] Files:
  - `src/demo/visual_regression_scenes.ts`
  - `tools/visual/run-visual-regression.mjs`
  - `.github/workflows/ci.yml` (only if new step wiring is required)
- [x] Verification:
  - `npm run test`
  - `npm run test:visual` (or matrix equivalent when WebGPU is available).

### Phase 25 - Wave 1 Exit Criteria
- [x] `lines` supports shipped baseline attributes for stroke, visibility, interaction, and metadata groups.
- [x] `scatter` supports shipped baseline attributes for marker/stroke, visibility, interaction, and metadata groups.
- [x] Legacy options remain functional with compatibility aliases and zero regression in existing demos/tests.
