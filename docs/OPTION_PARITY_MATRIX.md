# Option Parity Matrix (Phase 25)

Status key:
- `done`: implemented in runtime + docs + tests
- `partial`: implemented in runtime, but not fully documented/tested for all edge cases
- `planned`: tracked in Phase 25 backlog, not yet implemented

This matrix is tracked against `PlotKind` in `src/plots/models/plot_model.ts`.

| PlotKind | Stroke & appearance | Fill & marker | Color mapping | Geometry & transforms | Rendering & visibility | Interaction | Metadata & layout |
|---|---|---|---|---|---|---|---|
| `lines` | done | n/a | done | planned | done | done | done |
| `scatter` | done | done | done | planned | done | done | done |
| `bars` | done | done | done | planned | done | done | done |
| `hist` | done | done | done | planned | done | done | done |
| `band` | done | done | n/a | planned | done | done | done |
| `heatmap` | n/a | n/a | done | done | done | done | done |
| `contour` | done | n/a | done | done | done | done | done |
| `contourf` | n/a | done | done | done | done | done | done |
| `surface2d` | n/a | done | done | done | done | done | done |
| `quiver` | done | done | done | done | done | done | done |
| `streamplot` | done | n/a | done | done | done | done | done |
| `errorbars` | done | n/a | n/a | planned | done | done | done |
| `step` | done | n/a | done | planned | done | done | done |
| `datashader` | n/a | n/a | done | done | done | done | done |
| `image` | n/a | n/a | done | done | done | done | done |
| `hexbin` | done | done | done | done | done | done | done |
| `voronoiplot` | done | done | done | done | done | done | done |
| `density1d` | done | done | done | done | done | done | done |
| `density2d` | done | done | done | done | done | done | done |
| `boxplot` | done | done | n/a | done | done | done | done |
| `violin` | done | done | n/a | done | done | done | done |
| `rug` | done | done | done | done | done | done | done |
| `strip` | done | done | done | done | done | done | done |
| `beeswarmLite` | done | done | done | done | done | done | done |
| `candlestick` | done | done | n/a | planned | done | done | done |
| `stackedArea` | done | done | done | planned | done | done | done |
| `scatter3d` | done | done | done | partial | partial | done | done |
| `line3d` | done | n/a | done | done | partial | done | done |
| `mesh3d` | done | done | done | done | partial | done | done |
| `meshinstances3d` | done | done | done | done | partial | partial | done |
| `surface3d` | partial | done | done | partial | partial | partial | done |
| `volume3d` | partial | n/a | done | done | partial | partial | done |
| `isosurface3d` | partial | done | done | done | partial | partial | done |

## Common Baseline (Phase 25A)

Common fields now exposed for all plot option interfaces via type augmentation:
- `label`
- `visible`
- `zorder` and `zOrder` (compatibility)
- `inspectable`
- `inspector_label`
- `inspector_hover`
- `inspector_clear`
- `pick_radius`
- `transparency`
- `overdraw`
- `fxaa`

Runtime baseline currently enforced globally:
- tooltip/inspector honors `inspectable`
- plot naming resolves `label` before `name`
- axis ordering honors explicit `zorder` manual override

Latest deep-option increment:
- Phase 25B core-2D rollout is complete for `lines`, `scatter`, `step`, `band`, `bars`, `hist`, `errorbars`, `candlestick`, and `stackedArea`.
- New core additions include scalar colormap/clip support, step-mode parity, bar/hist hatch+edge controls, band outlines, errorbar cap/whisker split styling, and stacked area stack-mode controls.
- Phase 25C field/raster/vector rollout is complete for `heatmap`, `contour`, `contourf`, `surface2d`, `image`, `datashader`, `quiver`, `streamplot`, and `hexbin`.
- Added colormap contracts (`colorrange`, clip colors, NaN colors), shared metadata aliases (`label`, `alpha`, `zorder`), and deterministic option-normalization tests for the 25C family.
- Phase 25D statistical/distribution rollout is complete for `density1d`, `density2d`, `voronoiplot`, `boxplot`, `violin`, `rug`, `strip`, and `beeswarmLite`.
- Added orientation/side/trim controls, grouped metadata aliases, strip stack strategies, rug scalar color mapping, and deterministic 25D normalization tests.
- Phase 25E 3D rollout is complete for `scatter3d`, `line3d`, `mesh3d`, `meshinstances3d`, `surface3d`, `volume3d`, and `isosurface3d`.
- Added 3D colormap/range aliases, clip/NaN color controls, 3D metadata aliases, material presets, per-instance transform/color mappings, and deterministic 25E normalization tests.
- Phase 25F validation/docs/freeze rollout is complete:
  - per-plot grouped reference pages in `docs/plots/*`
  - visual matrix scene-family expansion (`phase25b`..`phase25e`)
  - deterministic coverage tests for docs + visual matrix wiring
