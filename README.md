# WebGPU Plotting Library

A minimal, high-performance WebGPU plotting library for the browser.

## Features

- **WebGPU Only**: Built from scratch using modern WebGPU API.
- **Reactive Model**: Makie-inspired `Observable<T>` system for high-performance reactive updates.
- **Canonical Runtime Architecture**: `Compilable` draw-packet render path (legacy model/compiler path disabled for new runtime features).
- **Performance**: LOD for lines and point caps for scatter to keep interactivity smooth.
- **Interactive**: Pan and Zoom (wheel zoom around cursor).
- **Primitives**: Scatter, Line, Band (fill_between), Bars, Errorbars, Step.
- **Financial/Stacked Plots**: Candlestick (OHLC) and stacked area helpers.
- **Statistical Density Plots**: Hexbin, box plot, and violin plot helpers.
- **Distribution Overlays**: Rug, strip, and beeswarm-lite helpers for marginal/category distributions.
- **Tooltip Templates**: Reusable `xy/compact/scientific/range/ohlc` hover formatting.
- **Rasters**: Heatmap, Contour, Contourf (banded or smooth), Surface2D (heightmap shading).
- **Vector Fields**: Quiver and Streamplot helpers.
- **3D Primitives (MVP)**: Scatter3D, Line3D, Mesh3D, Surface3D, Volume3D, and IsoSurface3D with orbit/pan/dolly camera controls.
- **3D Axis Box**: Configurable cube spines/ticks/labels with viewport-aware readability under camera movement.
- **3D Measurement Primitives**: Point marker, segment-distance, and plane-note helpers for scientific overlays.
- **Images**: RGBA image rendering with extent/origin plus gamma/contrast/colormap and alpha masks.
- **Axis Labels**: Precision + formatting (auto/sci/si/eng), locale-aware numerals, GPU/MSDF text.
- **Theme Presets**: Built-in `publication`, `presentation`, `minimal` presets.
- **3D Theme Presets**: `themePreset3D('publication3d' | 'presentation3d' | 'minimal3d')` for depth-cue/grid/label defaults.
- **Subplots**: Grid helpers for quick multi-axis workflows.
- **Diagnostics Presets**: Publication/explore overlay defaults (crosshair, tooltips, slices, reference bands).
- **Categorical Axes**: Label categories for bars/heatmaps.
- **Data Utilities**: Lightweight CSV loader + streaming ring-buffer helpers.

Roadmap: `ROADMAP.md`.
Execution roadmap: `QUALITY_PARITY_ROADMAP.md`.
API reference: `docs/API_REFERENCE.md`.
Plot reference (per-plot pages): `docs/PLOT_REFERENCE.md`.
Semver + migration notes: `docs/SEMVER_AND_MIGRATION.md`.
3D scientific workflows: `docs/SCIENTIFIC_3D_WORKFLOWS.md`.
v1 stabilization: `docs/V1_STABILIZATION.md`.
performance certification matrix: `docs/PERFORMANCE_CERTIFICATION_MATRIX.md`.
LTS policy: `docs/LTS_POLICY.md`.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Run development server:
   ```bash
   npm run dev
   ```

3. Open browser (Chrome/Edge with WebGPU support) at `http://localhost:5173`.

## Documentation Website

- Start docs-focused dev server (auto-opens docs page):
  ```bash
  npm run docs:dev
  ```
- Docs entry URL:
  - `http://localhost:5173/docs.html`
- Production build also includes `docs.html`:
  ```bash
  npm run docs:build
  ```

## Validation Commands

- Run automated tests:
  ```bash
  npm test
  ```
- Run architecture conformance gate (Phase 14):
  ```bash
  npm run architecture:check
  ```
- Run smoke tests for interaction correctness/lifecycle:
  ```bash
  npm run test:smoke
  ```
- Run focused leak regression test:
  ```bash
  npm run test:leaks
  ```
- Run visual regression checks (skips automatically when WebGPU is unavailable in browser runtime):
  ```bash
  npm run test:visual
  ```
  Optional flags:
  ```bash
  npm run test:visual -- --browser chromium --retries 1 --fail-on-flaky 1
  ```
- Run export regression checks (PNG/SVG/PDF report; skips automatically without WebGPU):
  ```bash
  npm run test:export-regression
  ```
  Optional flags:
  ```bash
  npm run test:export-regression -- --browser chromium --retries 1 --fail-on-flaky 1
  ```
- Run perf smoke budget gate:
  ```bash
  npm run test:perf-smoke
  ```
- Run 3D perf smoke budget gate:
  ```bash
  npm run test:perf-smoke:3d
  ```
- Run mixed-alpha picking regression gate:
  ```bash
  npm run test:picking-regression
  ```
- Run 3D smoke scene gate:
  ```bash
  npm run test:3d-smoke
  ```
- First-time setup for visual checks:
  ```bash
  npx playwright install chromium
  ```
- Update visual baselines:
  ```bash
  npm run test:visual:update
  ```
- Update export regression baseline (run on a WebGPU-capable machine):
  ```bash
  npm run test:export-regression:update
  ```
- Build application bundle:
  ```bash
  npm run build
  ```
- Build library bundle + type declarations:
  ```bash
  npm run build:lib
  ```
- Validate performance budgets against benchmark report:
  ```bash
  npm run bench:check
  ```
- Validate API freeze contract:
  ```bash
  npm run release:api-freeze
  ```
- Validate v1 readiness checklist:
  ```bash
  npm run release:check
  ```

## Benchmark Mode

- Start benchmark mode in the browser:
  ```bash
  npm run dev
  ```
  Then open `http://localhost:5173/?bench=1`.
- Start 3D benchmark mode in the browser:
  ```bash
  npm run bench:3d
  ```
- Query parameters:
  - `scenario` (`stress` default, `stress3d` for 3D scene)
  - `warmupFrames` (default `90`)
  - `sampleFrames` (default `240`)
  - `latencyOps` (default `24`)
  - `timeoutMs` (default `120000`)
  - `download=1` to auto-download JSON report.
- Benchmark report is exposed on `window.__WEBGPU_BENCHMARK__`.
- Budget checks read `benchmarks/budgets.json` and baseline reports:
  - `benchmarks/baseline.stress.json`
  - `benchmarks/baseline.stress3d.json`
- These baselines are seed values and should be replaced with measured output from your target hardware.

## Architecture

- `src/core`: GPU device management and Renderer using Dirty/RequestAnimationFrame loop.
- `src/reactive`: `Observable`, `Computed`, `Autorun`.
- `src/scene`: `Figure` and `Axis` scene graph.
- `src/plots`: `Scatter` and `Line` implementations.

## Usage

```typescript
import { Chart, Observable } from './src';

const chart = await Chart.create('chart');
const x = new Observable(new Float32Array([0, 1, 2, 3, 4]));
const y = new Observable(new Float32Array([0, 2, 1, 3, 2]));

chart.addAxis(ax => {
  ax.title('Demo')
    .xLabel('Time (s)')
    .yLabel('Value')
    .labels({ format: 'si', precision: 2 }, 'both')
    .addLine(x, y, { color: '#1f77b4' })
    .addScatter(x, y, { size: 6 });
});

// Update
y.set(new Float32Array([1, 2, 1.5, 2.8, 2.2]));
```

## Theme Presets + Subplots

```typescript
import { Chart } from './src';

const chart = await Chart.create('chart');
chart.themePreset('publication');

const axes = chart.subplots(2, 2, {
  gapX: 0.03,
  gapY: 0.04,
  linkX: true,
  configure: (ax, row, col) => {
    ax.title(`Panel ${row + 1},${col + 1}`);
  }
});

chart.superTitle('Quarterly Overview');
chart.sharedAxisLabels({ x: 'Time', y: 'Value' });
chart.subplotTitles((row, col) => `Panel ${row + 1}-${col + 1}`);
```

## Candlestick + Stacked Area

```typescript
import { Chart } from './src';

const chart = await Chart.create('chart');
chart.addAxis((ax) => {
  ax.addCandlestick(x, open, high, low, close, { width: 0.6 });
  ax.addStackedArea(x, [seriesA, seriesB, seriesC], { outlines: true });
});
```

## Hexbin + Box/Violin

```typescript
chart.addAxis((ax) => {
  ax.addHexbin(x, y, { gridSize: 48, minCount: 2 });
});

chart.addAxis((ax) => {
  ax.addBoxPlot(new Float32Array([1, 2, 3]), [a, b, c]);
  ax.addViolin(new Float32Array([1, 2, 3]), [a, b, c], { showMedian: true });
});
```

## Rug Plot (Marginal Distribution Marks)

```typescript
chart.addAxis((ax) => {
  ax.addLine(x, y, { color: '#2a6fdb' });
  ax.addRug(x, {
    axis: 'x',
    side: 'min',
    lengthFraction: 0.03,
    color: '#1a1a1a'
  });
});
```

## Strip + Beeswarm-Lite

```typescript
chart.addAxis((ax) => {
  const centers = new Float32Array([1, 2, 3]);
  ax.addStrip(centers, [a, b, c], { jitter: 0.2, color: '#2563eb' });
  ax.addBeeswarmLite(centers, [a, b, c], { spread: 0.35, color: '#dc2626' });
});
```

## Diagnostics Overlay Presets

```typescript
chart.diagnostics({
  preset: 'publication',
  referenceBands: [
    { axisIndex: 0, axis: 'y', min: -0.5, max: 0.5, label: 'Target band' }
  ]
});
```

## 3D Axis Box + Measurements

```typescript
chart.addAxis3D((ax) => {
  ax.enable3D({ projection: 'perspective' })
    .axisBox3D({ showLabels: true, showTicks: true, zTitle: 'Depth' })
    .addScatter3D(x, y, z, { size: 3.2 });

  const marker = ax.addPointMarker3D([1, 2, 3], { name: 'probe' });
  const segment = ax.addSegmentDistance3D([0, 0, 0], [2, 3, 4], { name: 'baseline' });
  ax.addPlaneNote3D([0, 0, 0], [3, 0, 0], [0, 3, 0], { name: 'slice plane' });

  console.log(segment.distance());
  marker.setPoint([1.5, 2.4, 3.2]);
});
```

## Image Plot (Shaders)

```typescript
import { Chart } from './src';

const chart = await Chart.create('chart');
const width = 256;
const height = 192;
const data = new Uint8ClampedArray(width * height * 4);
for (let i = 0; i < data.length; i += 4) {
  data[i + 0] = 30;
  data[i + 1] = 120;
  data[i + 2] = 220;
  data[i + 3] = 255;
}

chart.addAxis(ax => {
  ax.addImage(data, {
    width,
    height,
    extent: { xmin: 0, xmax: 10, ymin: 0, ymax: 7.5 },
    origin: 'lower',
    interpolation: 'linear',
    gamma: 1.2,
    contrast: 1.1
  });
});
```

## Vector Field (Quiver)

```typescript
import { Chart } from './src';

const chart = await Chart.create('chart');
const n = 20;
const x = new Float32Array(n * n);
const y = new Float32Array(n * n);
const u = new Float32Array(n * n);
const v = new Float32Array(n * n);
for (let j = 0; j < n; j++) {
  for (let i = 0; i < n; i++) {
    const idx = j * n + i;
    x[idx] = i;
    y[idx] = j;
    u[idx] = Math.cos(i * 0.2);
    v[idx] = Math.sin(j * 0.2);
  }
}

chart.addAxis(ax => {
  ax.addQuiver(x, y, u, v, { width: 2, headLength: 8, headWidth: 6, scale: 0.6 });
});
```

## Data Loading + Streaming

```typescript
import { loadCsv, Observable, StreamingSeries, seriesFromCsv } from './src';

const table = await loadCsv('/data/stream.csv', { columns: ['t', 'value'] });
const base = seriesFromCsv(table, 't', 'value');
const x = new Observable(base.x);
const y = new Observable(base.y);
const stream = new StreamingSeries(2000);

chart.addAxis(ax => {
  ax.addLine(x, y, { color: '#2a9d8f', width: 2 });
});

stream.append(100.1, 0.82);
stream.append(100.2, 0.76);
stream.syncToObservables(x, y);
```

The streaming demo shows a live-updating line plot with a fixed-size buffer and adjustable update rate.

## Demo Gallery (Feature-First)

**Core Plots (one feature per demo)**
- `src/demo/line_demo.ts` - Line plot only.
- `src/demo/scatter_demo.ts` - Scatter plot only.
- `src/demo/bar_demo.ts` - Bars only.
- `src/demo/hist_demo.ts` - Histogram only.
- `src/demo/step_demo.ts` - Step plot only.
- `src/demo/errorbars_demo.ts` - Error bars only.
- `src/demo/band_demo.ts` - Band / fill-between only.
- `src/demo/hexbin_demo.ts` - Hexbin density only.
- `src/demo/box_violin_demo.ts` - Box + violin statistical plots.
- `src/demo/categorical_demo.ts` - Categorical bars only.

**Rasters (one feature per demo)**
- `src/demo/heatmap_demo.ts` - Heatmap only.
- `src/demo/contour_demo.ts` - Contour lines only.
- `src/demo/contourf_demo.ts` - Contour fills only.
- `src/demo/datashader_demo.ts` - Datashader aggregation only.
- `src/demo/contour_label_demo.ts` - Contour labels and per-level styling.

**Images**
- `src/demo/image_demo.ts` - RGBA image only.

**Vector Fields**
- `src/demo/quiver_demo.ts` - Quiver only.
- `src/demo/streamplot_demo.ts` - Streamplot only.

**3D**
- `src/demo/plot3d_demo.ts` - Scatter3D + Line3D + Surface3D + Volume3D + IsoSurface3D with interactive camera controls.

**Interaction**
- `src/demo/interaction_demo.ts` - Pan/zoom/brush/lasso/slice/crosshair/tooltip + annotation editor tools.

## Annotation Editor Controls

- Tool keys: `S` select, `R` draw rectangle, `E` erase, `P` pan, `Z` zoom, `B` brush, `L` lasso, `X/Y` slice modes.
- View presets: `Ctrl/Cmd + 1/2/3` save view, `1/2/3` restore, `0` reset home view (includes 3D camera home-fit).
- Multi-select: `Shift/Ctrl/Cmd + click` on annotations.
- Edit commands: `Ctrl/Cmd + D` duplicate, `Delete/Backspace` delete, `Ctrl/Cmd + L` lock, `Ctrl/Cmd + H` hide/show, `[` and `]` reorder.
- Snap modifiers: hold `Alt` to snap to nearby data points, hold `Shift` to snap to grid, and for lines hold `Shift` to snap angle.
- Constraints: hold `Shift` while corner-resizing a box to preserve aspect ratio; hold `Ctrl/Cmd` while dragging a line endpoint to preserve length.
- Path/polyline annotations support `data/axes/figure/pixel` refs, optional smoothing, schema import/export, and endpoint drag editing.
- Annotation panel includes `LOD Settings` (`Text threshold`, `Hide line handles in LOD`) for interaction-scale simplification.
- Perf HUD now shows annotation metrics (cache hit rates, hit-test candidate average, hit-index rebuild cost).
- Annotation shape rendering now reuses unchanged packets and only recompiles modified non-batched shapes.
- Annotation states now support schema-versioned import/export (`annotationSchemaVersion: 2`) with legacy migration helpers.

**Text + UI**
- `src/demo/text_demo.ts` - Text annotations and label styling.
- `src/demo/legend_demo.ts` - Legend DOM vs GPU.
- `src/demo/colorbar_demo.ts` - Colorbar DOM vs GPU.
- `src/demo/visual-demos.ts` - Layout/legend/colorbar overlays (UI-only).
- `src/demo/features.ts` - Console-based observables, layout, legend, colorbar, and text atlas.

**Export + Interop**
- `src/demo/export_demo.ts` - PNG/JPEG/SVG/PDF export panel.
- `src/demo/interop_demo.ts` - CSV load and plot example.

**Composite Scenes (multi-feature)**
- `src/demo/main.ts` - Line + scatter + legend + layers in one scene.
- `src/demo/feature_gallery.ts` - Multi-axis gallery for labels, log/symlog, and annotations.
- `src/demo/layer_demo.ts` - Layer manager + GPU annotations.
- `src/demo/overlay_demo.ts` - Heatmap + datashader + GPU overlays.
- `src/demo/raster_demo.ts` - Heatmap/contour/contourf/datashader in one view.
- `src/demo/stream_demo.ts` - Live streaming time series.
- `src/demo/perf_demo.ts` - Stress test scene.
- `src/demo/fluent_demo.ts` - Fluent API example (line + scatter).
- `src/demo/log_demo.ts` - Log axis example (line + scatter).

## Learning Path (Start Here)
1. Run `src/demo/line_demo.ts` and `src/demo/scatter_demo.ts` to learn the core plot API.
2. Add `src/demo/bar_demo.ts`, `src/demo/hist_demo.ts`, `src/demo/step_demo.ts`, `src/demo/errorbars_demo.ts`, and `src/demo/band_demo.ts`.
3. Try `src/demo/categorical_demo.ts` to see category axes.
4. Move to rasters: `src/demo/heatmap_demo.ts`, `src/demo/contour_demo.ts`, `src/demo/contourf_demo.ts`, and `src/demo/datashader_demo.ts`.
5. Add `src/demo/image_demo.ts` and vector fields (`src/demo/quiver_demo.ts`, `src/demo/streamplot_demo.ts`).
6. Explore UI and text: `src/demo/text_demo.ts`, `src/demo/legend_demo.ts`, `src/demo/colorbar_demo.ts`.
7. Interaction and interop: `src/demo/interaction_demo.ts`, `src/demo/export_demo.ts`, `src/demo/interop_demo.ts`.
8. Finish with composite scenes for real-world usage (`src/demo/main.ts`, `src/demo/feature_gallery.ts`, `src/demo/overlay_demo.ts`).

## Performance Configuration

Global performance settings:

```typescript
import { setPerformanceConfig } from './src';

setPerformanceConfig({
  lodMode: 'auto',          // 'off' | 'auto' | 'force'
  lodStrategy: 'minmax',    // 'minmax' | 'stride'
  lodResolution: 2,         // pixels per bucket
  lodMinPoints: 5000,
  scatterMaxPoints: 200000, // 0 disables downsampling
  scatterSampling: 'stride'
});
```

Per-plot overrides:

```typescript
ax.addLine(x, y, { lodMode: 'force', lodStrategy: 'minmax', lodResolution: 2 });
ax.addScatter(x, y, { maxPoints: 50000, sampling: 'stride' });
```

## Performance Notes

- Use LOD for large line datasets and set `lodResolution` to 1–3 pixels for smooth interaction.
- Prefer downsampling (`scatterMaxPoints`) for large scatter plots to keep hover and pan responsive.
- Keep overlays lightweight during interaction (GPU legends/colorbars and crosshair can be toggled in Global Settings).

## Debugging WebGPU

- Enable validation scopes and labels:
  ```typescript
  import { setDebugConfig } from './src';
  setDebugConfig({ validation: true, labels: true, logLevel: 'info' });
  ```
- You can also toggle these in the Global Settings panel during development.
