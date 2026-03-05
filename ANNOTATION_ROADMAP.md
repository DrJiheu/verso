# Annotation Roadmap (Beyond Current State)

Date: February 5, 2026
Owner: Core rendering + interaction
Scope: `src/ui/annotations.ts`, interaction, scene integration, API surface

## Progress Snapshot (February 10, 2026)

- Completed foundation through Phase D editor workflows:
  - multi-select/group operations
  - keyboard edit commands
  - select/draw-rect/erase tools
  - snap settings and constraints
- Phase E completed:
  - spatial hash/grid index for annotation hit-testing is now implemented in `AnnotationManager`
  - hit-testing no longer depends on `elementFromPoint` fallback for line selection path
  - shape packet compilation is incremental for non-batched annotations (reuses unchanged packets and recompiles only touched shapes)
  - annotation LOD policy is formalized and configurable (`textThreshold`, `hideLineHandles`)
  - annotation-specific performance counters are exposed in the Perf HUD
- Phase C completion updates:
  - path/polyline annotation kind is fully integrated (`addPath`, `updatePath`, rendering, hit-testing, serialization, layer/settings UI)
  - path smoothing (`smooth`, `smoothTension`) and endpoint editing are supported
- Phase F completed:
  - versioned annotation schema (`annotationSchemaVersion: 2`) export/import is implemented
  - legacy payload migration layer is implemented (unversioned + v1 aliases mapped to current annotation options)
  - migration fixtures and compatibility tests are added

## 1) Objectives

1. Build a robust, typed annotation system that is not tied to one monolithic DOM manager.
2. Match and exceed practical capabilities from Matplotlib, Makie, and Plotly.
3. Eliminate current correctness and lifecycle bugs before adding advanced features.
4. Keep interaction fluid at high annotation counts and during pan/zoom.

## 2) External Baselines (Features to Parity+)

Reference docs:
- Matplotlib annotation guide: https://matplotlib.org/stable/users/explain/text/annotations.html
- Matplotlib `Axes.annotate` API: https://matplotlib.org/stable/api/_as_gen/matplotlib.axes.Axes.annotate.html
- Makie annotations reference: https://docs.makie.org/dev/reference/plots/annotation
- Plotly annotation reference: https://plotly.com/javascript/reference/layout/annotations/
- Plotly shapes reference: https://plotly.com/javascript/reference/layout/newshape/
- Plotly shape drawing/editing tutorial: https://plotly.com/python/shapes/

Capabilities to absorb:
- Matplotlib: coordinate systems (`xycoords`, `textcoords`), arrow/bbox styles, offset placement.
- Makie: label + target model, path-based annotation and explicit label spacing/limits.
- Plotly: axis/paper references (`xref`/`yref`), anchors, editable shape workflows, shape labels.

## 3) Current Gaps and Bugs (Code Audit)

High-priority technical issues:
- Unbounded subscription risk in `setLayerManager` (new subscribe each call, no stored unsubscribe): `src/ui/annotations.ts:196`, `src/ui/annotations.ts:202`.
- Interaction behavior bug: line handles always visible (`showHandles = true`): `src/ui/annotations.ts:1211`.
- Scale correctness gap: `pixelToData` assumes linear mapping; no log/symlog transform handling: `src/ui/annotations.ts:1692`.
- Architecture/type debt: axis annotation property is `any`: `src/scene/axis.ts:66`, `src/scene/axis.ts:69`, `src/scene/axis.ts:70`.
- Interaction feature incomplete: arrow drag logic marked TODO: `src/interaction/annotation_tool.ts:72`.
- Monolithic manager and O(n^2) lookup paths from repeated `find` over arrays while iterating order: `src/ui/annotations.ts:1286`, `src/ui/annotations.ts:1360`.
- Runtime timing hack (`setTimeout`) for text measure/update stability: `src/ui/annotations.ts:648`.
- Weakly typed update payloads (`partial: any`): `src/ui/annotations.ts:1101`.
- Hit testing for lines depends on `elementFromPoint`, which is fragile with overlap/stacking: `src/ui/annotations.ts:1531`, `src/ui/annotations.ts:1595`.

## 4) Target Architecture

Split current responsibilities into explicit modules:

1. `AnnotationStore` (data + lifecycle)
- Typed models (`TextAnnotation`, `LineAnnotation`, `BandAnnotation`, `BoxAnnotation`, `CalloutAnnotation`, `PathAnnotation`).
- Stable IDs, indexing maps (`byId`, `byLayer`, `zOrder`), validation.
- Undo/redo command log hooks.

2. `AnnotationTransformService`
- Data <-> screen conversion with axis scale awareness (linear/log/symlog, primary/secondary axis).
- Coordinate references:
  - `data`
  - `axes-fraction`
  - `figure-fraction`
  - `pixel`

3. `AnnotationRendererDom` and `AnnotationRendererGpu`
- DOM for editing affordances and accessibility.
- GPU for high-volume static rendering.
- Shared style translation layer; zero divergence in visual defaults.

4. `AnnotationInteractionController`
- Hit testing, selection model, drag/resize/rotate, snapping, constraints.
- State machine for tools and edit modes.
- Multi-select and keyboard modifiers.

5. `AnnotationSerialization`
- Versioned schema (`annotationSchemaVersion`).
- Save/load and forward migration.

## 5) Roadmap Phases

## Phase A: Stabilization and Type-Safety (Sprint 1-2)

Deliverables:
- Introduce `Axis.annotations` typed interface (remove `any`).
- Store and dispose all manager subscriptions deterministically.
- Remove timer-based measure hacks; replace with deterministic measurement queue.
- Fix line-handle visibility logic and edit-state gating.
- Add scale-aware transform path for annotation coordinate conversion.

Exit criteria:
- No leaked listeners when toggling layer managers.
- No unconditional edit handles.
- Annotation placement is correct on linear/log/symlog axes.
- All new code paths covered by tests.

## Phase B: Data Model and Rendering Split (Sprint 3-4)

Deliverables:
- Extract `AnnotationStore` from `AnnotationManager`.
- Add maps for O(1) id lookup; eliminate repeated per-frame array scans.
- Move DOM-only concerns out of GPU entry generation.
- Define render contracts:
  - `toGpuTextEntries()`
  - `toGpuShapes()`
  - `toDomEditNodes()`

Exit criteria:
- `src/ui/annotations.ts` split into focused modules.
- Per-frame annotation compilation avoids O(n^2) lookup pattern.
- Behavior parity with current demos.

## Phase C: Feature Parity+ (Sprint 5-7)

Deliverables:
- Coordinate reference API similar to matplotlib/plotly:
  - target ref + text ref can differ.
- Callouts:
  - text box + leader line + arrowhead + anchor modes.
- Shape labels:
  - line/band/box labels with alignment and auto-placement.
- Rich text options:
  - wrap width, align, baseline, padding presets, theme inheritance.
- Path/polyline annotations with optional smoothing.

Exit criteria:
- Can express common Matplotlib `annotate` and Plotly annotation/shape cases directly.
- Callouts and labeled shapes render correctly in both DOM edit mode and GPU mode.

## Phase D: Editor and UX (Sprint 8-9)

Deliverables:
- Multi-select, group move, duplicate, lock, hide, z-order commands.
- Snap-to-grid/snap-to-data-point/snap-to-angle.
- Constraint editing:
  - axis-locked movement, preserve aspect, fixed-length arrows.
- Tool overlays similar to Plotly draw workflows:
  - drawline, drawrect, erase, select.

Exit criteria:
- Annotation editing feels predictable and discoverable.
- Keyboard and toolbar workflows are documented and test-covered.

## Phase E: Performance and Scale (Sprint 10)

Deliverables:
- Spatial index for hit tests (R-tree or grid hash in screen space). [Done: grid hash]
- Incremental GPU buffer updates by dirty regions/categories. [Done: per-shape incremental packet rebuild for non-batched shapes]
- Interaction LOD policy formalized (text/handles/shape simplification). [Done]
- Performance counters specific to annotations. [Done]

Exit criteria:
- Smooth interaction with 5k+ annotations on target hardware.
- No frame spikes from full rebuild on small edits.

## Phase F: Compatibility and Migration (Sprint 11)

Deliverables:
- Migration layer from legacy annotation options. [Done]
- JSON schema + migration functions with fixtures. [Done]
- Backward compatibility tests for existing demos and saved states. [Done]

Exit criteria:
- Existing demos run without behavior regressions.
- Serialized annotations are forward-compatible.

## 6) Immediate Bug-Fix Backlog (Do First)

1. Layer manager subscribe lifecycle
- Add private unsubscribe slot and clean replacement/dispose.

2. Line handle visibility
- Show handles only when selected/editing.

3. Scale-aware mapping
- Replace linear-only `pixelToData` with axis-scale transform/inverse transform integration.

4. Remove timer race
- Replace `setTimeout(() => scheduleUpdate(), 100)` with layout/measure queue tied to next frame and explicit dirty states.

5. Remove `any` in hot paths
- `Axis.annotations` typed contract.
- `updateBox(id, partial)` typed partial.

6. Hit-test precision
- Replace `elementFromPoint` fallback for lines with geometric distance checks in screen space.

## 7) Quality Gates

Required tests to add:
- Unit:
  - scale-aware data/screen transform roundtrip per scale type.
  - annotation hit-test geometry (line, band edge, rotated box, callout).
  - serialization migration tests.
- Integration:
  - interaction flows (create, select, move, resize, rotate, delete, undo/redo).
  - layer visibility/order and render interleave.
- Regression:
  - post-dispose update safety.
  - subscription leak checks.
  - no stale handles when switching tool/edit target.
- Performance:
  - benchmark scenario with 1k/5k annotations and interaction metrics.

## 8) API Direction (Proposed)

```ts
type CoordRef = 'data' | 'axes' | 'figure' | 'pixel';

interface AnnotationBase {
  id?: string;
  layer?: string;
  visible?: boolean;
  editable?: boolean;
  zIndex?: number;
}

interface CalloutAnnotation extends AnnotationBase {
  kind: 'callout';
  target: { x: number; y: number; ref: CoordRef };
  textPos: { x: number; y: number; ref: CoordRef };
  text: string;
  arrow?: { style?: '->' | '-|>' | '<->'; width?: number };
  box?: { style?: 'round' | 'square'; padding?: number };
}
```

## 9) Execution Order (Recommended)

1. Phase A (stability + typing) before any major feature work.
2. Phase B (split architecture) before introducing new annotation kinds.
3. Phase C + D (feature/editor) in parallel once store/renderer contracts are stable.
4. Phase E + F as hardening before calling annotation system production-ready.
