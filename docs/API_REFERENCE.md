# API Reference

This file documents the stable, supported public API exported from `src/index.ts`.
For per-plot deep dives (usage + complete option tables), see `docs/PLOT_REFERENCE.md`.

## Quick Start

```ts
import { Chart, Observable } from 'webgpu-chart';

const chart = await Chart.create('plot-container');
const x = new Observable(new Float32Array([0, 1, 2, 3]));
const y = new Observable(new Float32Array([1, 3, 2, 4]));

chart.addAxis((ax) => {
  ax.title('Demo')
    .xLabel('X')
    .yLabel('Y')
    .addLine(x, y, { width: 2 })
    .addScatter(x, y, { size: 5 });
});
```

## Core Classes

## `Chart`

- `Chart.create(containerId: string): Promise<Chart>`
- `addAxis(config?: (ax: AxisBuilder) => void): this`
- `addAxis3D(config?: (ax: AxisBuilder) => void, cameraOptions?: Camera3DOptions): this`
- `performance(opts: Partial<PerformanceConfig>): this`
- `animate(options: AnimationOptions): AnimationController`
- `linkX(...axes: AxisBuilder[]): this`
- `linkY(...axes: AxisBuilder[]): this`
- `linkAxes(opts: { x?: boolean; y?: boolean }, ...axes: AxisBuilder[]): this`
- `subplots(rows: number, cols: number, options?: SubplotCreateOptions): AxisBuilder[]`
- `superTitle(text: string, options?: SuperTitleOptions): this`
- `sharedAxisLabels(labels: { x?: string; y?: string }): this`
- `subplotTitles(titles: string[] | SubplotTitleFormatter): this`
- `setTheme(theme: Partial<AxisTheme>): this`
- `themePreset(name: ThemePresetName): this`
- `themePreset3D(name: Theme3DPresetName): this`
- `diagnostics(options?: DiagnosticsOverlayOptions): this`
- `applyGlobalTheme(): this`
- `dispose(): void`

## `AxisBuilder`

## Data range and labels

- `rangeX(min, max)`
- `rangeY(min, max)`
- `title(text)`
- `xLabel(text)`
- `yLabel(text)`
- `labels(opts, axis?)`
- `categories('x'|'y', labels, options?)`
- `ticks(opts)`
- `grid(opts)`
- `theme(opts)`

## Plot methods

- `addLine(x, y, opts?)`
- `addScatter(x, y, opts?)`
- `addBand(x, y1, y2, opts?)`
- `addBars(x, y, opts?)`
- `addHist(values, opts?)`
- `addStep(x, y, opts?)`
- `addErrorbars(x, y, opts?)`
- `addHeatmap(values, opts)`
- `addContour(values, opts)`
- `addContourf(values, opts)`
- `addSurface2D(values, opts)`
- `addDatashader(x, y, opts)`
- `addImage(values, opts)`
- `addQuiver(x, y, u, v, opts?)`
- `addStreamplot(u, v, opts)`
- `addCandlestick(x, open, high, low, close, opts?)`
- `addStackedArea(x, ys, opts?)`
- `addHexbin(x, y, opts?)`
- `addBoxPlot(x, samples, opts?)`
- `addViolin(x, samples, opts?)`
- `addRug(values, opts?)`
- `addStrip(centers, samples, opts?)`
- `addBeeswarmLite(centers, samples, opts?)`
- `enable3D(options?)`
- `axisBox3D(options)`
- `addScatter3D(x, y, z, opts?)`
- `addLine3D(x, y, z, opts?)`
- `addMesh3D(vertices, indices, opts?)`
- `addMesh(vertices, indices, opts?)` (alias)
- `addMeshInstances3D(vertices, indices, instances, opts?)`
- `addMeshInstancesFromPositions3D(vertices, indices, positions, scales?, opts?)`
- `addSurface3D(values, opts)`
- `addVolume(values, opts)`
- `addIsoSurface(values, opts)`
- `addPointMarker3D(point, opts?)`
- `addSegmentDistance3D(a, b, opts?)`
- `addPlaneNote3D(origin, u, v, opts?)`

## Common Plot Options (Phase 25 Baseline)

The following option names are now accepted across plot option interfaces (when meaningful):

- `label`
- `visible`
- `zorder` (compatibility alias) and `zOrder`
- `inspectable`
- `inspector_label`
- `inspector_hover`
- `inspector_clear`
- `pick_radius`
- `transparency`
- `overdraw`
- `fxaa`

Compatibility aliases:

- line-like: `linewidth` -> `width`
- scatter-like: `markersize` -> `size`, `marker` -> `shape`
- scatter-like: `markerstrokecolor` -> `strokeColor`, `markerstrokewidth` -> `strokeWidth`
- scatter-like: `colorrange` -> `vmin`/`vmax`, `nanColor` -> `nan_color`
- errorbar-like: `xErr`/`yErr` -> `xerr`/`yerr`
- raster-like: `filter` -> `interpolation`
- vector-like: `linewidth` -> `width`, `scaleUnits: 'normalized'` -> `normalize: true`
- global alpha compatibility: `alpha` -> `opacity`

Deep scatter color-mapping options (Phase 25B shipped):
- `colormap`
- `colorrange` (or explicit `vmin`/`vmax`)
- `lowclip`
- `highclip`
- `nan_color`

Phase 25B core-2D additions:
- line-like color mapping: per-point RGBA/scalar `color` arrays with `colormap` + `colorrange` + clip/NaN controls
- step: corrected `where` mode behavior (`pre`, `post`, `mid`) with reactive updates
- band: `fillcolor`/`fillalpha` aliases and optional `outlines` + `linecolor`/`linewidth`
- bars/hist: edge+hatch controls (`edgecolor`, `edgewidth`, `hatch`, `hatchcolor`, `hatchspacing`) and scalar colormap mapping
- hist normalization: `normalization: 'count' | 'probability' | 'density'` (`density` compatibility kept)
- errorbars: `whiskerWidth`, `capWidth`, `capColor`, and `xErr`/`yErr` compatibility aliases
- candlestick aliases: `upcolor`, `downcolor`, `wickcolor`, `alpha`, `zorder`
- stacked area: `stackOffset` (`zero`/`expand`/`center`), `stackOrder` (`none`/`reverse`), `colormap`, `seriesStyles`

Phase 25C field/raster/vector additions:
- heatmap/contourf/surface2d/datashader: colormap-range aliases (`colorrange`, `vmin/vmax`) and clip/NaN controls (`lowclip`, `highclip`, `nan_color`)
- contour: shared metadata/stroke aliases (`label`, `linewidth`, `alpha`, `zorder`) and `colorrange` alias normalization
- image: shared metadata aliases and filtering compatibility (`filter` -> `interpolation`)
- quiver: scalar + magnitude color mapping (`colormap`, `colorrange`, clips/NaN), `scaleUnits` compatibility, and shared metadata aliases
- streamplot: speed colormap/range mapping with clip/NaN controls and shared metadata aliases
- hexbin: bin-count colormap/range mapping with clip/NaN controls and shared metadata aliases

Phase 25D statistical/distribution additions:
- density1d/density2d: normalization + resolution/bandwidth alias controls with shared metadata/styling parity
- voronoiplot: cell-fill rendering path, scalar/categorical color mapping, clipping aliases, and shared metadata aliases
- boxplot: vertical/horizontal orientation parity and expanded whisker/cap/median/outlier style controls
- violin: trim/side/normalization controls with grouped fill/outline/median style aliases
- rug: orientation/length/offset/jitter aliases plus scalar color mapping (`colormap`, `colorrange`, clips/NaN)
- strip/beeswarmLite: marker alias normalization, stack/collision controls, and category metadata propagation

Phase 25E 3D additions:
- scatter3d/line3d: shared aliases (`label`, `alpha`, `zorder`) plus scalar colormap mapping (`colormap`, `colorrange`/`vmin`/`vmax`, `lowclip`, `highclip`, `nan_color`)
- line3d: per-point RGBA/scalar color arrays and depth bias control (`depth_shift`)
- mesh3d/surface3d/isosurface3d: mesh material presets (`material: 'matte'|'shiny'|'metallic'`), scalar colormap clipping controls, and clip-box aliases (`clip`, `clipPlanes`)
- meshinstances3d: per-instance transform/style maps (`instanceScales`, `instanceRotations`, `instanceColors`) with scalar colormap support
- volume3d: mode alias (`mip` -> `maxip`), transfer-function controls (`opacityRange`, `gamma`), and clip/NaN color controls

Phase 25F validation/docs additions:
- per-plot option pages now live under `docs/plots/*` with grouped option tables and focused parity demos
- extended visual-regression matrix modes in `tools/visual/run-visual-regression.mjs`:
  - default `core` matrix
  - `phase25` matrix (`npm run test:visual:phase25`)
  - `all` matrix (core + phase25)

## Public Functions

## Plot constructors

- `heatmap`, `contour`, `contourf`, `surface2d`
- `quiver`, `streamplot`
- `bars`, `hist`, `step`, `errorbars`, `band`, `fillBetween`, `fillBetweenX`
- `candlestick`, `stackedArea`
- `hexbin`, `boxplot`, `violin`, `rug`, `strip`, `beeswarmLite`
- `datashader`, `image`
- `scatter3d`, `line3d`, `mesh3d`, `surface3d`, `volume3d`, `isosurface3d`
- `meshInstances3d`, `buildMeshInstanceData`
- 3D annotation primitives:
  - `pointMarker3d`, `segmentDistance3d`, `planeNote3d`
  - `distance3D(a, b)`

Tooltip helpers:
- `formatTooltipTemplate(template, ctx, options?)`
- `createTooltipFormatter(template, options?)`
  - `TooltipTemplateOptions.locale` supports locale-aware numeric formatting (`'auto'` or explicit locale code)

## Layout helpers

- `attachLegendToAxis`, `attachGpuLegendToAxis`
- `attachColorbarToPlot`, `attachGpuColorbarToPlot`
- `buildLegendEntriesFromAxis`

Plot option helpers:
- `getPlotOpts`
- `normalizeCommonPlotOpts`
- `resolvePlotLabel`
- `resolvePlotZOrder`
- `isPlotInspectable`

## Config APIs

- Anti-aliasing:
  - `getAaMode`, `setAaMode`
  - `setMsaaCount`, `getRequestedMsaaCount`
- Performance:
  - `getPerformanceConfig`, `setPerformanceConfig`
- Debug/render:
  - `getDebugConfig`, `setDebugConfig`
  - `getRenderConfig`, `setRenderConfig`
- Helpers:
  - `resolveDevicePixelRatio`, `snapDevicePixel`

Architecture constants:
- `CANONICAL_RENDER_ARCHITECTURE`
- `LEGACY_MODEL_COMPILER_ENABLED`

## Theme APIs

- `setGlobalTheme(theme)`
- `getGlobalTheme()`
- `onGlobalThemeChange(listener)`
- `listThemePresets()`
- `getThemePreset(name)`
- `setGlobalThemePreset(name)`
- `resolveTypography(...)`

Built-in preset names:
- `publication`
- `presentation`
- `minimal`

## Dataflow Helpers

- CSV:
  - `loadCsv(url, options?)`
  - `parseCsv(text, options?)`
- `StreamingSeries(capacity)`
  - `append(x, y)`
  - `appendBatch(xs, ys)`
  - `toArrays()`
  - `syncToObservables(xObs, yObs)`
- `seriesFromCsv(table, xColumn, yColumn)`
- Resampling:
  - `windowedAggregateSeries(x, y, options)`
  - `resampleSeriesStride(x, y, options)`
- Table adapter:
  - `mapTableColumns(input, options?)`
  - `validateTableSchema(input, schema, mapping?)`
  - `tableToSeries(input, options)`
- Chart state:
  - `CHART_STATE_SCHEMA_VERSION`
  - `exportAxisState(axis, options?)`
  - `exportChartState(axes, options?)`
  - `importAxisState(axis, snapshot, options?)`
  - `importChartState(axes, payload, options?)`

## Subplot Helpers

- `computeSubplotViewports(rows, cols, options?)`

## Annotation Serialization

- `ANNOTATION_SCHEMA_VERSION`
- `exportAnnotationSnapshot(...)`
- `importAnnotationSnapshot(...)`
- `migrateAnnotationSnapshot(...)`

## Task-Focused Examples

## 1. Log axes with line + points

```ts
chart.addAxis((ax) => {
  ax.rangeX(1, 1000)
    .rangeY(1, 100)
    .addLine(x, y, { width: 2 })
    .addScatter(x, y, { size: 4 });
  ax.instance.xScale = 'log';
  ax.instance.yScale = 'log';
});
```

## 2. Large-data tuning

```ts
import { setPerformanceConfig } from 'webgpu-chart';

setPerformanceConfig({
  lodMode: 'auto',
  lodStrategy: 'minmax',
  lodMinPoints: 5000,
  scatterMaxPoints: 200000
});
```

## 3. Export/import annotations

```ts
import { exportAnnotationSnapshot, importAnnotationSnapshot } from 'webgpu-chart';

const snapshot = exportAnnotationSnapshot(manager);
const result = importAnnotationSnapshot(manager, snapshot);
console.log(result.ok);
```
