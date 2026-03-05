import type { PlotRefSpec } from './types';

export function plotReferences(): PlotRefSpec[] {
    return [
        {
            id: 'contour',
            title: 'Contour',
            summary: 'Renders isolines from a 2D scalar grid (`width × height`).',
            intro: [
                'Contour plots are level-set views of scalar fields. They reveal ridges, basins, and saddle structure without relying on fill color alone.',
                'This implementation supports automatic or explicit levels, per-level styling, labeling with tangent-following text, and overlay workflows with heatmap/contourf.'
            ],
            possibilities: [
                'Automatic levels for quick inspection.',
                'Explicit level arrays for controlled scientific thresholds.',
                'Per-level color/width/opacity for emphasis.',
                'Inline labels (`labelRotation: "follow"`, `labelCut: true`) for publication figures.',
                'Overlay with `heatmap` or `contourf` for context + structure.'
            ],
            signatures: ['ax.addContour(values, opts)', 'contour(axis, values, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addContour(values, {
    width: 120, height: 90,
    extent: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
    levels: 12, colormap: 'viridis',
    lineWidth: 1.6, opacity: 0.9,
    labels: true, labelRotation: 'follow', labelCut: true
  });
});`,
            options: [
                { name: 'width', type: 'number', notes: 'Grid width in samples.' },
                { name: 'height', type: 'number', notes: 'Grid height in samples.' },
                { name: 'extent', type: '{ xmin; xmax; ymin; ymax }', defaultValue: 'grid index space', notes: 'Maps grid to data-space bounds.' },
                { name: 'origin', type: "'lower' | 'upper'", defaultValue: "'lower'", notes: 'Controls row-origin convention.' },
                { name: 'levels', type: 'number | number[]', defaultValue: '10', notes: 'Count or explicit contour levels.' },
                { name: 'vmin / vmax', type: 'number', defaultValue: 'data min/max', notes: 'Range for level generation and colormap mapping.' },
                { name: 'colormap', type: 'ColormapName', defaultValue: "'viridis'", notes: 'Base per-level color map.' },
                { name: 'color', type: 'number[] | string | Color', notes: 'Global contour color override.' },
                { name: 'levelColors', type: 'Color[]', notes: 'Per-level color overrides by index.' },
                { name: 'lineWidth', type: 'number', defaultValue: '1.5', notes: 'Base stroke width in pixels.' },
                { name: 'levelWidths', type: 'number[]', notes: 'Per-level width overrides by index.' },
                { name: 'opacity', type: 'number', defaultValue: '1', notes: 'Global opacity multiplier.' },
                { name: 'levelOpacities', type: 'number[]', notes: 'Per-level opacity overrides by index.' },
                { name: 'softAA', type: "boolean | 'analytic'", defaultValue: 'true', notes: 'Edge smoothing mode.' },
                { name: 'visible', type: 'boolean', defaultValue: 'true', notes: 'Visibility toggle.' },
                { name: 'xAxis / yAxis', type: "'primary' | 'secondary'", defaultValue: "'primary'", notes: 'Bind to primary or secondary axis transforms.' },
                { name: 'labels', type: 'boolean', defaultValue: 'false', notes: 'Enable contour value labels.' },
                { name: 'labelRotation', type: "'follow' | 'none' | number", defaultValue: "'none'", notes: 'Text orientation strategy.' },
                { name: 'labelCut', type: 'boolean', defaultValue: 'false', notes: 'Cuts lines around labels for readability.' },
                { name: 'labelFormat', type: '(value: number) => string', notes: 'Custom label formatter.' },
                { name: 'labelFontSize', type: 'number', defaultValue: '11', notes: 'Label font size in px.' },
                { name: 'labelColor', type: 'number[] | string | Color', notes: 'Label text color override.' },
                { name: 'labelTextOpacity', type: 'number', defaultValue: '1', notes: 'Label text alpha.' },
                { name: 'labelBoxColor', type: 'number[] | string | Color', notes: 'Label background color override.' },
                { name: 'labelBoxOpacity', type: 'number', defaultValue: '0.7', notes: 'Label background alpha.' },
                { name: 'labelBorderColor', type: 'number[] | string | Color', notes: 'Label border color override.' },
                { name: 'labelBorderWidth', type: 'number', defaultValue: '1', notes: 'Label border width in px.' },
                { name: 'labelLayer', type: "'text' | 'annotations' | 'data' | 'background' | 'overlay'", defaultValue: "'text'", notes: 'Target annotation layer for labels.' },
                { name: 'name', type: 'string', defaultValue: "'Contour'", notes: 'Display name for legend/UI.' }
            ],
            notes: [
                '`values.length` should match `width * height`.',
                'For exact contours, pass `levels` as an explicit number array.'
            ],
            liveDemoIds: [
                { id: 'contour-basic', label: 'Auto Levels' },
                { id: 'contour-explicit-levels', label: 'Explicit Level Styling' },
                { id: 'contour-labeled', label: 'Labeled Contours' },
                { id: 'contour-overlay-heatmap', label: 'Contour + Heatmap Overlay' },
                { id: 'contourf-contour-combo', label: 'Contourf + Contour Combo' }
            ]
        },
        {
            id: 'contourf',
            title: 'Contourf',
            summary: 'Filled contour bands from a 2D scalar grid.',
            intro: [
                'Filled contours show scalar-field magnitude as smoothly shaded bands between level thresholds.',
                'Combine with unfilled contour overlays for publication-quality figures showing both magnitude and structure.'
            ],
            possibilities: [
                'Smooth or flat shading per band.',
                'Linear interpolation for smoother gradients.',
                'Overlay with line contour for structural emphasis.'
            ],
            signatures: ['ax.addContourf(values, opts)', 'contourf(axis, values, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addContourf(values, {
    width: 128, height: 100,
    extent: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
    colormap: 'plasma', levels: 14,
    shading: 'smooth', interpolation: 'linear'
  });
});`,
            options: [
                { name: 'width', type: 'number', notes: 'Grid width in samples.' },
                { name: 'height', type: 'number', notes: 'Grid height in samples.' },
                { name: 'extent', type: '{ xmin; xmax; ymin; ymax }', defaultValue: 'grid index space', notes: 'Maps grid to data-space bounds.' },
                { name: 'levels', type: 'number | number[]', defaultValue: '10', notes: 'Band-boundary count or explicit levels.' },
                { name: 'colormap', type: 'ColormapName', defaultValue: "'viridis'", notes: 'Fill color mapping.' },
                { name: 'shading', type: "'flat' | 'smooth'", defaultValue: "'flat'", notes: 'Band interpolation style.' },
                { name: 'interpolation', type: "'nearest' | 'linear'", defaultValue: "'nearest'", notes: 'Pixel interpolation.' },
                { name: 'opacity', type: 'number', defaultValue: '1', notes: 'Global alpha multiplier.' }
            ],
            notes: ['Use `smooth` shading + `linear` interpolation for best visual quality.'],
            liveDemoIds: [
                { id: 'contourf-demo', label: 'Filled Contour Bands' },
                { id: 'contourf-contour-combo', label: 'Contourf + Contour Combo' }
            ]
        },
        {
            id: 'line-scatter',
            title: 'Line + Scatter',
            summary: 'Baseline continuous-series workflow with optional point overlays.',
            intro: [
                'Use line plots for trends and scatter overlays to expose local samples or outliers.',
                'This combined pattern is a practical default for diagnostics, telemetry, and signal analysis.'
            ],
            possibilities: [
                'Use line-only for clean trend reading.',
                'Overlay scatter with reduced opacity for dense series.',
                'Apply explicit axis ranges for stable dashboard framing.'
            ],
            signatures: ['ax.addLine(x, y, opts)', 'ax.addScatter(x, y, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addLine(x, y, { color: '#0c4a6e', width: 2 });
  ax.addScatter(x, y, { color: '#ea580c', size: 3, opacity: 0.7 });
  ax.instance.autoscale(0.02);
});`,
            options: [
                { name: 'x / y', type: 'Float32Array | number[]', notes: 'Series coordinates.' },
                { name: 'color', type: 'Color', defaultValue: 'theme default', notes: 'Primary stroke/marker color.' },
                { name: 'linewidth / width', type: 'number', defaultValue: '1.5', notes: 'Line width in pixels (`linewidth` alias supported).' },
                { name: 'linestyle', type: "'solid' | 'dash' | 'dot' | 'dashdot'", defaultValue: "'solid'", notes: 'Line stroke pattern.' },
                { name: 'linecap', type: "'butt' | 'round' | 'square'", defaultValue: "'butt'", notes: 'Line cap style.' },
                { name: 'joinstyle / miter_limit', type: "'miter' | 'bevel' | 'round' / number", defaultValue: "'miter' / 4", notes: 'Join rendering controls for thick strokes.' },
                { name: 'line colormap', type: '`colormap` + `colorrange`/`vmin`/`vmax`', notes: 'Per-point scalar line colors with `lowclip`/`highclip`/`nan_color` overrides.' },
                { name: 'marker / shape', type: "'circle' | 'square' | 'triangle' | 'o' | 's' | '^'", defaultValue: "'circle'", notes: 'Scatter marker shape (`marker` alias supported).' },
                { name: 'markersize / size', type: 'number', defaultValue: '4', notes: 'Scatter marker size in pixels (`markersize` alias supported).' },
                { name: 'markerstrokecolor / strokeColor', type: 'Color', notes: 'Scatter marker edge color alias pair.' },
                { name: 'markerstrokewidth / strokeWidth', type: 'number', notes: 'Scatter marker edge width alias pair.' },
                { name: 'colormap', type: 'ColormapName', defaultValue: "'viridis'", notes: 'Scatter scalar color mapping when per-point color is scalar-valued.' },
                { name: 'colorrange / vmin / vmax', type: '[number, number] | number', notes: 'Scalar-to-colormap normalization range.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar color overrides.' },
                { name: 'opacity', type: 'number', defaultValue: '1', notes: 'Global alpha multiplier.' },
                { name: 'alpha', type: 'number', notes: 'Alias for `opacity`.' },
                { name: 'label / name', type: 'string', notes: 'Legend/UI label (`label` takes precedence).' },
                { name: 'zorder / zOrder', type: 'number', notes: 'Manual draw-order override.' },
                { name: 'inspectable', type: 'boolean', defaultValue: 'true', notes: 'Enable/disable tooltip inspection.' }
            ],
            notes: ['Use scatter opacity below `1` for large point counts.', 'Autoscale with small padding keeps the series visually full.'],
            liveDemoIds: [{ id: 'line-scatter', label: 'Signal Trace' }]
        },
        {
            id: 'errorbars',
            title: 'Error Bars',
            summary: 'Symmetric or asymmetric measurement uncertainty markers.',
            intro: [
                'Error bars display experimental uncertainty around data points.',
                'Combine with scatter for classic scientific data presentation.'
            ],
            signatures: ['ax.addErrorbars(x, y, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addScatter(x, y, { size: 5 });
  ax.addErrorbars(x, y, { yerr, capSize: 4, capWidth: 2, whiskerWidth: 1.2 });
});`,
            options: [
                { name: 'x / y', type: 'Float32Array | number[]', notes: 'Center coordinates.' },
                { name: 'yerr / xerr', type: 'number | Float32Array', notes: 'Symmetric error extents (primary names).' },
                { name: 'yErr / xErr', type: 'number | Float32Array', notes: 'Compatibility aliases for camel-case input.' },
                { name: 'capSize', type: 'number', defaultValue: '3', notes: 'Cap length in data-axis direction.' },
                { name: 'capWidth / whiskerWidth', type: 'number', defaultValue: 'inherits `width`', notes: 'Independent thickness controls for caps vs whiskers.' },
                { name: 'linewidth / width', type: 'number', defaultValue: '1', notes: 'Base segment width.' },
                { name: 'capColor / color', type: 'Color', defaultValue: 'theme default', notes: 'Cap and whisker color controls.' },
                { name: 'orientation', type: "'x' | 'y' | 'both'", defaultValue: "'both'", notes: 'Which axes receive error extents.' },
                { name: 'label / zorder / alpha', type: 'string / number / number', notes: 'Shared metadata and opacity aliases.' }
            ],
            notes: ['Use with scatter overlay for standard scientific plots.'],
            liveDemoIds: [{ id: 'errorbars-demo', label: 'Measurement Uncertainty' }]
        },
        {
            id: 'step',
            title: 'Step',
            summary: 'Staircase-style line plot for discrete or quantized transitions.',
            intro: ['Step plots avoid interpolation between samples, making them ideal for discrete data, histograms previews, and digital signals.'],
            signatures: ['ax.addStep(x, y, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addStep(x, y, { where: 'mid', color: '#7c3aed', width: 2 });
});`,
            options: [
                { name: 'x / y', type: 'Float32Array | number[]', notes: 'Series coordinates.' },
                { name: 'where', type: "'pre' | 'mid' | 'post'", defaultValue: "'post'", notes: 'Step alignment relative to each data point.' },
                { name: 'linewidth / width', type: 'number', defaultValue: '1.5', notes: 'Inherited line-width controls.' },
                { name: 'linestyle / linecap', type: 'line style enums', notes: 'Inherited stroke pattern and cap controls.' },
                { name: 'color / colormap / colorrange', type: 'Color | scalar map', notes: 'Inherited per-point RGBA/scalar color mapping support.' },
                { name: 'label / zorder / inspectable', type: 'string / number / boolean', notes: 'Inherited common metadata and interaction controls.' }
            ],
            liveDemoIds: [{ id: 'step-demo', label: 'Discrete Transitions' }]
        },
        {
            id: 'bars',
            title: 'Bar Chart',
            summary: 'Vertical or horizontal bars for categorical and binned visualization.',
            intro: ['Bar charts map categories to lengths. Use for frequency tables, comparisons, and binned aggregations.'],
            signatures: ['ax.addBars(x, heights, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addBars(x, heights, {
    width: 0.7, fillcolor: '#0891b2', edgecolor: '#0f172a', edgewidth: 1,
    hatch: 'diag', hatchcolor: '#e2e8f0', hatchspacing: 0.1
  });
});`,
            options: [
                { name: 'x', type: 'Float32Array | number[]', notes: 'Bar center positions.' },
                { name: 'heights', type: 'Float32Array | number[]', notes: 'Bar heights.' },
                { name: 'width', type: 'number', defaultValue: '0.8', notes: 'Bar width fraction.' },
                { name: 'color / fillcolor', type: 'Color | Float32Array', notes: 'Global, per-bar RGBA, or per-bar scalar input.' },
                { name: 'colormap / colorrange / vmin / vmax', type: 'scalar map options', notes: 'Scalar-to-color mapping controls.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar overrides.' },
                { name: 'edgecolor / edgewidth', type: 'Color / number', notes: 'Bar border style controls.' },
                { name: 'hatch / hatchcolor / hatchspacing', type: 'style options', notes: 'Hatch-like overlay styling.' },
                { name: 'opacity / alpha', type: 'number', defaultValue: '1', notes: 'Layer alpha and compatibility alias.' },
                { name: 'label / zorder / orientation', type: 'string / number / enum', notes: 'Metadata and orientation controls.' }
            ],
            liveDemoIds: [{ id: 'bars-demo', label: 'Monthly Revenue' }]
        },
        {
            id: 'hist',
            title: 'Histogram',
            summary: 'Binned frequency or density histogram from raw samples.',
            intro: ['Histograms bin continuous data into discrete intervals, showing distribution shape at a glance.'],
            signatures: ['ax.addHist(values, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addHist(values, {
    bins: 36, normalization: 'density',
    color: '#16a34a', edgecolor: '#14532d', edgewidth: 1
  });
});`,
            options: [
                { name: 'values', type: 'Float32Array | number[]', notes: 'Raw samples to bin.' },
                { name: 'bins', type: 'number', defaultValue: 'auto', notes: 'Number of bins.' },
                { name: "normalization", type: "'count' | 'probability' | 'density'", defaultValue: "'count'", notes: 'Histogram normalization mode.' },
                { name: 'density', type: 'boolean', defaultValue: 'false', notes: 'Compatibility alias for `normalization: \"density\"`.' },
                { name: 'bar styling', type: 'BarOpts', notes: 'Inherits bars styling: fill/edge/hatch/colormap + metadata options.' }
            ],
            liveDemoIds: [{ id: 'hist-demo', label: 'Normal Distribution' }]
        },
        {
            id: 'image',
            title: 'Image',
            summary: 'Display RGBA pixel data on a data-coordinate viewport.',
            intro: ['Image plots render rasterized data (photographs, microscopy, computed textures) positioned in data space.'],
            signatures: ['ax.addImage(rgba, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addImage(rgba, { width: 128, height: 96, extent: { xmin: 0, xmax: 10, ymin: 0, ymax: 7.5 } });
});`,
            options: [
                { name: 'rgba', type: 'Uint8Array | Uint8ClampedArray', notes: 'RGBA pixel data (4 bytes/pixel, row-major).' },
                { name: 'width / height', type: 'number', notes: 'Image resolution in pixels.' },
                { name: 'extent', type: '{ xmin; xmax; ymin; ymax }', notes: 'Data-space placement.' },
                { name: 'origin', type: "'lower' | 'upper'", defaultValue: "'lower'", notes: 'Row-origin convention for image placement.' },
                { name: 'interpolation / filter', type: "'nearest' | 'linear'", defaultValue: "'nearest'", notes: 'Sampling filter with compatibility alias.' },
                { name: 'opacity / alpha', type: 'number', defaultValue: '1', notes: 'Image alpha with alias support.' },
                { name: 'label / zorder', type: 'string / number', notes: 'Shared metadata aliases.' }
            ],
            liveDemoIds: [{ id: 'image-demo', label: 'RGBA Image' }]
        },
        {
            id: 'band',
            title: 'Band / Fill Between',
            summary: 'Filled region between two curves for confidence intervals and envelopes.',
            intro: ['Band plots shade the area between two y-series, ideal for error envelopes, prediction intervals, and min/max ranges.'],
            signatures: ['ax.addBand(x, yLow, yHigh, opts)', 'ax.addFillBetween(x, y1, y2, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addBand(x, yLow, yHigh, {
    fillcolor: '#93c5fd', fillalpha: 0.4, outlines: true, linecolor: '#1d4ed8', linewidth: 2
  });
  ax.addLine(x, y, { color: '#1d4ed8', width: 2 });
});`,
            options: [
                { name: 'x', type: 'Float32Array | number[]', notes: 'Shared x coordinates.' },
                { name: 'yLow / yHigh', type: 'Float32Array | number[]', notes: 'Lower and upper boundary series.' },
                { name: 'color / fillcolor', type: 'Color', notes: 'Band fill color with alias support.' },
                { name: 'opacity / alpha / fillalpha', type: 'number', defaultValue: '0.3', notes: 'Fill alpha controls and aliases.' },
                { name: 'outlines', type: 'boolean', defaultValue: 'false', notes: 'Enable upper/lower outline strokes.' },
                { name: 'linecolor / linewidth', type: 'Color / number', notes: 'Outline stroke style when `outlines=true`.' },
                { name: 'label / zorder / visible', type: 'string / number / boolean', notes: 'Shared metadata and visibility controls.' }
            ],
            liveDemoIds: [{ id: 'band-demo', label: 'Confidence Band' }]
        },
        {
            id: 'heatmap-contour',
            title: 'Heatmap + Contour',
            summary: 'Scalar field view combining value magnitude (heatmap) and structure (isolines).',
            intro: [
                'Heatmap communicates absolute magnitude while contour lines emphasize shape transitions.',
                'This pairing is commonly used for simulation output, potential fields, and interpolation diagnostics.'
            ],
            possibilities: ['Heatmap only for dense scalar overview.', 'Contour only for clean level-set structure.', 'Overlay both for publication-style scalar analysis.'],
            signatures: ['ax.addHeatmap(values, opts)', 'ax.addContour(values, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addHeatmap(values, { width, height, extent, colormap: 'magma', opacity: 0.9 });
  ax.addContour(values, { width, height, extent, levels: 11, color: '#0f172a' });
  ax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);
});`,
            options: [
                { name: 'values', type: 'Float32Array', notes: 'Scalar samples in row-major order.' },
                { name: 'width / height', type: 'number', notes: 'Grid resolution.' },
                { name: 'extent', type: '{ xmin; xmax; ymin; ymax }', defaultValue: 'grid index space', notes: 'Maps grid coordinates to data space.' },
                { name: 'colormap', type: 'ColormapName', defaultValue: "'viridis'", notes: 'Scalar-to-color mapping.' },
                { name: 'colorrange / vmin / vmax', type: '[number, number] | number', notes: 'Scalar normalization range controls.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar color overrides.' },
                { name: 'levels', type: 'number | number[]', defaultValue: '10', notes: 'Contour count or explicit thresholds.' },
                { name: 'opacity', type: 'number', defaultValue: '1', notes: 'Layer alpha for compositing.' }
            ],
            notes: ['`values.length` must equal `width * height`.', 'Use explicit contour levels for fixed scientific thresholds.'],
            liveDemoIds: [{ id: 'heat-contour', label: 'Scalar Field' }, { id: 'contour-overlay-heatmap', label: 'Contour + Heatmap Overlay' }]
        },
        {
            id: 'datashader',
            title: 'Datashader',
            summary: 'Large-point cloud raster aggregation for dense scatter workloads.',
            intro: ['Datashader aggregates huge point sets into a fixed raster, avoiding overdraw and preserving structure.', 'Use this for hundred-thousand to million-point exploratory analysis.'],
            possibilities: ['Count aggregation for density maps.', 'Log normalization for highly skewed distributions.', 'Linear interpolation for smoother output.'],
            signatures: ['ax.addDatashader(x, y, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addDatashader(x, y, { width: 180, height: 130, colormap: 'plasma', normalize: 'log', aggregation: 'count' });
  ax.instance.autoscale(0.02);
});`,
            options: [
                { name: 'x / y', type: 'Float32Array | number[]', notes: 'Point coordinates.' },
                { name: 'width / height', type: 'number', notes: 'Aggregation grid resolution.' },
                { name: 'aggregation', type: "'count' | ...", defaultValue: "'count'", notes: 'Cell reducer strategy.' },
                { name: 'normalize', type: "'linear' | 'log'", defaultValue: "'linear'", notes: 'Intensity normalization mode.' },
                { name: 'colormap', type: 'ColormapName', defaultValue: "'viridis'", notes: 'Raster color mapping.' },
                { name: 'colorrange / vmin / vmax', type: '[number, number] | number', notes: 'Scalar normalization range controls.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar color overrides.' },
                { name: 'interpolation', type: "'nearest' | 'linear'", defaultValue: "'nearest'", notes: 'Post-aggregation display interpolation.' }
            ],
            notes: ['Increase grid resolution for sharper local structure.', 'Use log normalization for heavy-tailed clouds.'],
            liveDemoIds: [{ id: 'datashader', label: 'Large Cloud Raster Aggregation' }]
        },
        {
            id: 'density1d',
            title: 'Density1D + Histogram + Rug',
            summary: 'Univariate distribution workflow combining binned, smooth, and event-mark views.',
            intro: ['This composition helps compare discrete bin structure against smooth density and raw sample positions.', 'It is useful for distribution QA, segmentation checks, and publication summaries.'],
            possibilities: ['Histogram-only for direct counts/density.', 'Add KDE curve for smooth trend.', 'Add rug marks for sample presence and multimodality cues.'],
            signatures: ['ax.addHist(values, opts)', 'ax.addDensity1D(values, opts)', 'ax.addRug(values, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addHist(values, { bins: 48, density: true });
  ax.addDensity1D(values, { points: 260, color: '#1d4ed8' });
  ax.addRug(values, { axis: 'x', side: 'min' });
  ax.instance.autoscale(0.02);
});`,
            options: [
                { name: 'values', type: 'Float32Array | number[]', notes: 'Univariate samples.' },
                { name: 'bins', type: 'number', defaultValue: 'auto', notes: 'Histogram bin count.' },
                { name: 'density', type: 'boolean', defaultValue: 'false', notes: 'Normalize histogram to probability density.' },
                { name: 'points / resolution', type: 'number', defaultValue: '256', notes: 'KDE sampling resolution (alias pair).' },
                { name: 'bandwidth / kernel', type: "number / 'gaussian'", notes: 'Density smoothing controls.' },
                { name: "normalization", type: "'density'|'max'|'sum'|'probability'|'none'", defaultValue: "'density'", notes: 'Density normalization mode.' },
                { name: 'lineWidth / linewidth / linestyle', type: 'style options', notes: 'Density line styling aliases.' },
                { name: 'fill / fillColor / fillalpha', type: 'style options', notes: 'Density fill toggles and alias controls.' },
                { name: 'axis / orientation', type: "'x' | 'y'", defaultValue: "'x'", notes: 'Rug orientation aliases.' },
                { name: 'tickLength / offset / jitter', type: 'number', notes: 'Rug segment length/offset/jitter controls.' },
                { name: 'rug colormap / colorrange', type: 'Colormap + range options', notes: 'Per-sample scalar rug color mapping.' }
            ],
            notes: ['Rug marks are most useful with moderate opacity.', 'Use density normalization when comparing sample sets.'],
            liveDemoIds: [{ id: 'density1d', label: '1D Distribution' }]
        },
        {
            id: 'density2d-hexbin',
            title: 'Density2D + Hexbin',
            summary: 'Bivariate density workflow using smooth density and hexagonal bin overlays.',
            intro: ['Density2D highlights continuous structure, while hexbin emphasizes local bin statistics.', 'Combining both gives robust intuition for clustered or anisotropic clouds.'],
            possibilities: ['Density2D with contours for smooth gradient perception.', 'Hexbin for binned intensity with minimal aliasing.', 'Overlay both for multi-scale structure reading.'],
            signatures: ['ax.addDensity2D(x, y, opts)', 'ax.addHexbin(x, y, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addDensity2D(x, y, { width: 140, height: 110, contour: true, contourLevels: 10 });
  ax.addHexbin(x, y, { gridSize: 46, minCount: 2, opacity: 0.64 });
  ax.instance.autoscale(0.02);
});`,
            options: [
                { name: 'x / y', type: 'Float32Array | number[]', notes: '2D sample coordinates.' },
                { name: 'width / height / resolution', type: 'number', notes: 'Density raster resolution controls.' },
                { name: 'bandwidth / bandwidthX / bandwidthY', type: 'number', notes: 'Isotropic or per-axis smoothing widths.' },
                { name: "normalize / normalization", type: "'max'|'sum'|'none' (+ density/probability aliases)", notes: 'Grid normalization controls.' },
                { name: 'contour', type: 'boolean', defaultValue: 'false', notes: 'Enable contour overlay on density raster.' },
                { name: 'contourLevels', type: 'number', defaultValue: '8', notes: 'Density contour count.' },
                { name: 'contourOpts / heatmapOpts', type: 'Partial opts objects', notes: 'Forward deep style controls to contour/heatmap layers.' },
                { name: 'gridSize', type: 'number', defaultValue: '40', notes: 'Hexbin grid density.' },
                { name: 'minCount', type: 'number', defaultValue: '1', notes: 'Hide bins below threshold.' },
                { name: 'hexbin colormap / colorrange', type: 'Colormap + range options', notes: 'Bin-count color mapping with optional explicit range.' },
                { name: 'hexbin lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN color overrides for bin mapping.' }
            ],
            notes: ['Tune density resolution and hexbin grid together for balanced visual detail.', 'Use opacity to keep both layers legible.'],
            liveDemoIds: [{ id: 'density2d', label: '2D Distribution' }]
        },
        {
            id: 'voronoiplot',
            title: 'Voronoi Plot',
            summary: 'Nearest-site tessellation with optional scalar coloring and site markers.',
            intro: ['Voronoi partitions space by nearest seed and is useful for proximity analysis and domain partitioning.', 'Coloring by values adds a scalar channel over geometric regions.'],
            possibilities: ['Show/hide seed sites.', 'Continuous low/high color mapping from values.', 'Use line width for region boundary emphasis.'],
            signatures: ['ax.addVoronoiPlot(x, y, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addVoronoiPlot(x, y, { values, showSites: true, lineWidth: 1.5, lowColor: '#dbeafe', highColor: '#1d4ed8' });
  ax.instance.autoscale(0.02);
});`,
            options: [
                { name: 'x / y', type: 'Float32Array | number[]', notes: 'Site positions.' },
                { name: 'values', type: 'Float32Array | number[]', notes: 'Per-site scalar values for fill mapping.' },
                { name: 'categories / categoryColors', type: 'category arrays/maps', notes: 'Categorical color mapping workflow.' },
                { name: 'colormap / colorrange / vmin / vmax', type: 'Colormap + range options', notes: 'Scalar color mapping range controls.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN color overrides.' },
                { name: 'fill / fillOpacity', type: 'boolean / number', defaultValue: 'true / 0.82', notes: 'Cell fill rendering controls.' },
                { name: 'showSites', type: 'boolean', defaultValue: 'true', notes: 'Toggle site marker rendering.' },
                { name: 'siteSize', type: 'number', defaultValue: '4', notes: 'Seed marker size.' },
                { name: 'lineWidth / linewidth / edgeColor', type: 'style options', notes: 'Cell boundary style controls.' },
                { name: 'clipExtent / extent', type: '{ xmin; xmax; ymin; ymax }', notes: 'Voronoi clipping extent aliases.' }
            ],
            notes: ['Well-spaced seeds improve cell readability.', 'Pair with labels/annotations for categorical regions.'],
            liveDemoIds: [{ id: 'voronoi', label: 'Voronoi Cells' }]
        },
        {
            id: 'boxplot',
            title: 'Box Plot',
            summary: 'Box-and-whisker summary for quick distribution comparison.',
            intro: ['Box plots show median, quartiles, and outliers — ideal for comparing multiple groups at a glance.'],
            signatures: ['ax.addBoxPlot(centers, groups, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addBoxPlot(centers, groups, { width: 0.5, boxColor: '#7c3aed' });
});`,
            options: [
                { name: 'groups', type: 'Float32Array[]', notes: 'Array of sample arrays, one per group.' },
                { name: 'width', type: 'number', defaultValue: '0.5', notes: 'Box width.' },
                { name: 'orientation', type: "'vertical' | 'horizontal'", defaultValue: "'vertical'", notes: 'Orientation parity control.' },
                { name: 'boxColor / boxLineColor / boxLineWidth', type: 'style options', notes: 'Box fill and outline controls.' },
                { name: 'whiskerColor / whiskerWidth', type: 'style options', notes: 'Whisker style controls.' },
                { name: 'capColor / capWidth / capLineWidth', type: 'style options', notes: 'Cap size and stroke controls.' },
                { name: 'medianColor / medianWidth', type: 'style options', notes: 'Median marker controls.' },
                { name: 'outlierColor / outlierSize / outlierShape', type: 'style options', notes: 'Outlier marker controls.' }
            ],
            liveDemoIds: [{ id: 'boxplot-demo', label: 'Distribution Comparison' }]
        },
        {
            id: 'violin',
            title: 'Violin Plot',
            summary: 'Symmetric KDE density profile for full distribution shape.',
            intro: ['Violin plots extend box plots by showing the complete density profile, revealing multimodality and skew.'],
            signatures: ['ax.addViolin(centers, groups, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addViolin(centers, groups, { bandwidth: 0.3, color: '#e11d48' });
});`,
            options: [
                { name: 'groups', type: 'Float32Array[]', notes: 'Array of sample arrays, one per group.' },
                { name: 'bandwidth', type: 'number', defaultValue: 'auto', notes: 'KDE bandwidth.' },
                { name: 'trim / trimQuantile', type: 'boolean / number', notes: 'Trim tails when estimating profile extent.' },
                { name: 'side', type: "'both' | 'left' | 'right'", defaultValue: "'both'", notes: 'Half/dual violin rendering.' },
                { name: 'color / colors / fillColor', type: 'Color options', notes: 'Fill palette and alias controls.' },
                { name: 'outlines / outlineColor / lineWidth', type: 'style options', notes: 'Outline controls.' },
                { name: 'showMedian / medianColor / medianWidth', type: 'style options', notes: 'Median marker controls.' }
            ],
            liveDemoIds: [{ id: 'violin-demo', label: 'Violin Shapes' }]
        },
        {
            id: 'rug',
            title: 'Rug Marks',
            summary: 'One-dimensional tick marks along an axis edge showing sample presence.',
            intro: ['Rug marks are minimal indicators of where individual data points fall, useful as marginal annotation layers.'],
            signatures: ['ax.addRug(values, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addRug(values, { axis: 'x', side: 'min', lengthFraction: 0.08 });
});`,
            options: [
                { name: 'values', type: 'Float32Array | number[]', notes: 'Sample positions.' },
                { name: 'axis / orientation', type: "'x' | 'y'", defaultValue: "'x'", notes: 'Which axis to place marks on.' },
                { name: 'side', type: "'min' | 'max'", defaultValue: "'min'", notes: 'Edge side within axis.' },
                { name: 'lengthFraction / tickLength', type: 'number', defaultValue: '0.05', notes: 'Tick length aliases.' },
                { name: 'offset / offsetFraction / jitter', type: 'number', notes: 'Segment offset and jitter controls.' },
                { name: 'color / colorValues', type: 'Color or per-sample values', notes: 'Global or per-sample color input.' },
                { name: 'colormap / colorrange / vmin / vmax', type: 'Colormap + range options', notes: 'Scalar-to-color mapping controls.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar overrides.' }
            ],
            liveDemoIds: [{ id: 'rug-demo', label: 'Sample Presence' }]
        },
        {
            id: 'strip',
            title: 'Strip / Jitter',
            summary: 'Jittered one-dimensional scatter for small-to-medium sample inspection.',
            intro: ['Strip plots show individual points along a single dimension with random jitter to avoid overlap.'],
            signatures: ['ax.addStrip(centers, groups, opts)', 'ax.addBeeswarmLite(centers, groups, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addStrip(values, { jitter: 0.25, size: 3, color: '#0891b2' });
});`,
            options: [
                { name: 'values', type: 'Float32Array | number[]', notes: 'Sample values.' },
                { name: 'jitter', type: 'number', defaultValue: '0.2', notes: 'Random displacement width.' },
                { name: "stackStrategy", type: "'random' | 'symmetric' | 'none'", defaultValue: "'random'", notes: 'Jitter/stack placement strategy.' },
                { name: 'marker / markersize / markerstroke*', type: 'alias options', notes: 'Marker style compatibility aliases.' },
                { name: 'categories', type: 'string[]', notes: 'Category labels applied to the category axis.' },
                { name: 'spread / binSize / collisionSpacing', type: 'beeswarm-lite options', notes: 'Collision-aware spacing controls.' }
            ],
            liveDemoIds: [{ id: 'strip-demo', label: 'Jittered Strip' }]
        },
        {
            id: 'streamplot',
            title: 'Streamplot',
            summary: 'Vector-field streamline integration with deterministic seeding and speed styling.',
            intro: ['Streamplots trace flow from vector fields and expose topology such as vortices and separatrices.', 'This implementation supports seeded determinism, adaptive integration, and speed-driven style mapping.'],
            possibilities: ['Deterministic grid or seeded random starts.', 'RK2 integrator with adaptive stepping for robust paths.', 'Color and width mapped to local speed.'],
            signatures: ['ax.addStreamplot(u, v, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addStreamplot(u, v, {
    width, height, extent, density: 19,
    seedMode: 'random', randomSeed: 2408,
    adaptiveStep: true, colorBySpeed: true, widthBySpeed: true
  });
  ax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);
});`,
            options: [
                { name: 'u / v', type: 'Float32Array', notes: 'Vector field components on regular grid.' },
                { name: 'width / height', type: 'number', notes: 'Field grid dimensions.' },
                { name: 'extent', type: '{ xmin; xmax; ymin; ymax }', notes: 'Field bounds in data space.' },
                { name: 'density', type: 'number', defaultValue: '12', notes: 'Seed density target.' },
                { name: 'seedMode', type: "'grid' | 'random'", defaultValue: "'grid'", notes: 'Streamline seed generation strategy.' },
                { name: 'integrator', type: "'euler' | 'rk2'", defaultValue: "'euler'", notes: 'Path integration method.' },
                { name: 'adaptiveStep', type: 'boolean', defaultValue: 'false', notes: 'Enable adaptive step control.' },
                { name: 'colorBySpeed / widthBySpeed', type: 'boolean', defaultValue: 'false', notes: 'Map style to local speed.' },
                { name: 'colormap / colorrange / vmin / vmax', type: 'speed colormap options', notes: 'Optional scalar speed colormap workflow.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN speed color overrides.' }
            ],
            notes: ['Use explicit extent fitting for accurate flow framing.', 'Deterministic seeds are recommended for reproducible docs/export.'],
            liveDemoIds: [{ id: 'streamplot-adv', label: 'Adaptive Streamlines' }]
        },
        {
            id: 'vector-overlay',
            title: 'Vector Field Overlay',
            summary: 'One-call helper that layers quiver and streamplot views for vector diagnostics.',
            intro: ['Overlay combines local arrow direction with integrated flow context.', 'Use this for fast exploratory diagnostics before fine-tuning individual layers.'],
            possibilities: ['Adjust quiver stride for readability.', 'Pass stream options for seeded/adaptive flows.', 'Use one shared extent for consistent alignment.'],
            signatures: ['ax.addVectorFieldOverlay(u, v, opts)'],
            example: `chart.addAxis((ax) => {
  ax.addVectorFieldOverlay(u, v, {
    width, height, extent, quiverStride: 4,
    streamOpts: { density: 16, adaptiveStep: true, colorBySpeed: true }
  });
  ax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);
});`,
            options: [
                { name: 'u / v', type: 'Float32Array', notes: 'Vector field components.' },
                { name: 'width / height', type: 'number', notes: 'Field grid dimensions.' },
                { name: 'extent', type: '{ xmin; xmax; ymin; ymax }', notes: 'Shared data-space extent.' },
                { name: 'quiverStride', type: 'number', defaultValue: '3', notes: 'Arrow downsampling stride.' },
                { name: 'streamOpts', type: 'StreamplotOpts', notes: 'Forwarded streamplot configuration.' }
            ],
            notes: ['This helper is optimized for quick vector diagnostics.', 'For full control, add quiver/stream layers manually.'],
            liveDemoIds: [{ id: 'overlay', label: 'Vector Overlay' }]
        },
        {
            id: 'candlestick-stacked',
            title: 'Candlestick + Stacked Area',
            summary: 'Financial/temporal workflow combining OHLC candles with component stacks.',
            intro: ['Candlesticks communicate price action while stacked areas show additive components over time.', 'The combination is useful for market context and decomposition overlays.'],
            possibilities: ['Candlestick-only for pure OHLC view.', 'Overlay translucent stacked components for drivers/context.', 'Autoscale with padding for readable wick extremes.'],
            signatures: ['ax.addCandlestick(x, open, high, low, close, opts)', "ax.addStackedArea(x, series[], opts)"],
            example: `chart.addAxis((ax) => {
  ax.addCandlestick(x, open, high, low, close, {
    width: 0.66, opacity: 0.88, upcolor: '#16a34a', downcolor: '#dc2626', wickcolor: '#0f172a'
  });
  ax.addStackedArea(x, [a, b, c], {
    opacity: 0.22, outlines: true, stackOffset: 'zero', stackOrder: 'none', colormap: 'viridis'
  });
  ax.instance.autoscale(0.02);
});`,
            options: [
                { name: 'x', type: 'Float32Array | number[]', notes: 'Time/index coordinates.' },
                { name: 'open/high/low/close', type: 'Float32Array | number[]', notes: 'OHLC arrays.' },
                { name: 'width / wickWidth', type: 'number', defaultValue: '0.6 / 0.12', notes: 'Body and wick width controls.' },
                { name: 'upcolor / downcolor / wickcolor', type: 'Color', notes: 'Candlestick palette aliases.' },
                { name: 'opacity / alpha', type: 'number', defaultValue: '1', notes: 'Candlestick layer alpha and alias.' },
                { name: 'series[]', type: 'Array<Float32Array | number[]>', notes: 'Stacked component arrays.' },
                { name: 'stackOffset / stackOrder', type: "'zero'|'expand'|'center' / 'none'|'reverse'", defaultValue: "'zero' / 'none'", notes: 'Stacking baseline and ordering modes.' },
                { name: 'colors / colormap / seriesStyles', type: 'palette options', notes: 'Per-series color and style controls for stacked area.' },
                { name: 'outlines / lineWidth', type: 'boolean / number', defaultValue: 'false / 1.5', notes: 'Draw and style stacked-area outlines.' }
            ],
            notes: ['Ensure all series share the same x-domain and length.', 'Lower stacked opacity keeps candles readable.'],
            liveDemoIds: [{ id: 'candlestick', label: 'OHLC + Components' }]
        },
        {
            id: 'scatter-line-3d',
            title: 'Scatter3D + Line3D',
            summary: 'Core 3D primitives for cloud + trajectory workflows.',
            intro: ['Scatter3D is suited for dense point clouds while Line3D conveys paths or parametric trajectories.', 'Use both together for exploratory 3D phase-space and motion plots.'],
            possibilities: ['Point cloud density with alpha blending.', 'Trajectory overlays with high-contrast line colors.', 'Camera presets for repeatable scientific viewpoints.'],
            signatures: ['ax.addScatter3D(x, y, z, opts)', 'ax.addLine3D(x, y, z, opts)'],
            example: `chart.addAxis3D((ax) => {
  ax.axisBox3D({ showLabels: true, showTicks: true, zTitle: 'Z' })
    .addScatter3D(x, y, z, { size: 2.2, color: [0.08, 0.55, 0.93, 0.8] })
    .addLine3D(lx, ly, lz, { color: [0.95, 0.24, 0.24, 0.96] });
});`,
            options: [
                { name: 'x / y / z', type: 'Float32Array | number[]', notes: '3D coordinates.' },
                { name: 'marker / shape', type: "'circle' | 'square' | 'triangle'", defaultValue: "'circle'", notes: 'Scatter marker alias pair.' },
                { name: 'markersize / size', type: 'number', defaultValue: '2', notes: 'Scatter marker-size alias pair.' },
                { name: 'color / colors', type: 'Color | Float32Array', notes: 'Global color or per-point RGBA/scalar values.' },
                { name: 'colormap / colorrange / vmin / vmax', type: 'Colormap + range options', notes: 'Scalar-to-color mapping controls for scatter/line.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar color overrides.' },
                { name: 'linewidth', type: 'number', defaultValue: '1.5', notes: 'Line3D stroke width.' },
                { name: 'depth_shift', type: 'number', defaultValue: '0', notes: 'Depth-bias offset for ordering overlays.' },
                { name: 'opacity / alpha', type: 'number', defaultValue: '1', notes: 'Alpha multiplier and compatibility alias.' },
                { name: 'label / name / zorder / inspectable', type: 'metadata options', notes: 'Shared 3D metadata and inspector controls.' }
            ],
            notes: ['3D demos support drag pan/orbit and wheel zoom.', 'Use axis box labels for orientation in dense scenes.'],
            liveDemoIds: [{ id: 'scatter3d', label: 'Scatter3D + Line3D' }]
        },
        {
            id: 'mesh3d',
            title: 'Mesh3D',
            summary: 'Indexed triangle mesh rendering with shading and wireframe options.',
            intro: ['Mesh3D is the core primitive for geometric surfaces, CAD-like solids, and extracted isosurfaces.', 'Material and wireframe controls support both analysis and presentation views.'],
            possibilities: ['Lambert/phong shading for form readability.', 'Wireframe overlay for topology inspection.', 'Adjust shininess and opacity for mixed scenes.'],
            signatures: ['ax.addMesh3D(vertices, indices, opts)'],
            example: `chart.addAxis3D((ax) => {
  ax.axisBox3D({ showLabels: true, showTicks: true })
    .addMesh3D(vertices, indices, {
      color: [0.98, 0.58, 0.12, 0.92],
      shading: 'lambert', wireframe: true
    });
});`,
            options: [
                { name: 'vertices', type: 'Float32Array', notes: 'Packed xyz vertex positions.' },
                { name: 'indices', type: 'Uint32Array | Uint16Array', notes: 'Triangle index buffer.' },
                { name: 'color / colors', type: 'Color | Float32Array', notes: 'Global color or per-vertex RGBA/scalar values.' },
                { name: 'colormap / colorrange / vmin / vmax', type: 'Colormap + range options', notes: 'Scalar-to-color mapping controls.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar color overrides.' },
                { name: 'material / shading', type: "'matte'|'shiny'|'metallic' / 'unlit'|'lambert'|'phong'", defaultValue: "'lambert'", notes: 'Material preset and shading controls.' },
                { name: 'wireframe', type: 'boolean', defaultValue: 'false', notes: 'Enable wireframe overlay.' },
                { name: 'wireColor', type: 'Color', notes: 'Wireframe color override.' },
                { name: 'shininess', type: 'number', defaultValue: '16', notes: 'Specular highlight intensity.' },
                { name: 'clip', type: '{ xmin; xmax; ymin; ymax; zmin; zmax }', notes: 'Axis-aligned clip-box culling.' }
            ],
            notes: ['Normals are generated/fallback when not provided.', 'Use decimation controls for very large meshes.'],
            liveDemoIds: [{ id: 'mesh3d', label: 'Mesh3D' }]
        },
        {
            id: 'surface3d',
            title: 'Surface3D',
            summary: 'Parametric 3D surface from a regular z-value grid.',
            intro: ['Surface3D renders height-field data as shaded geometry, supporting colormaps and lighting.'],
            signatures: ['ax.addSurface3D(zValues, opts)'],
            example: `chart.addAxis3D((ax) => {
  ax.axisBox3D({ showLabels: true, zTitle: 'z' });
  ax.addSurface3D(zValues, {
    width: 40, height: 40,
    xRange: [-3, 3], yRange: [-3, 3],
    colormap: 'viridis', shading: 'lambert'
  });
});`,
            options: [
                { name: 'zValues', type: 'Float32Array', notes: 'Height field (row-major, w×h).' },
                { name: 'width / height', type: 'number', notes: 'Grid resolution.' },
                { name: 'xRange / yRange', type: '[number, number]', notes: 'Data-space extents.' },
                { name: 'color / colormap / colorrange', type: 'Color + scalar map options', notes: 'Surface color controls with scalar passthrough mapping.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Out-of-range and NaN scalar color overrides.' },
                { name: 'material / shading', type: "'matte'|'shiny'|'metallic' / 'unlit'|'lambert'|'phong'", defaultValue: "'lambert'", notes: 'Surface material controls.' },
                { name: 'contourOverlay / contourLevels', type: 'boolean / number', notes: 'Overlay controls for contour-coupled workflows.' }
            ],
            liveDemoIds: [{ id: 'surface3d-demo', label: 'Parametric Surface' }]
        },
        {
            id: 'volume-isosurface',
            title: 'Volume3D + IsoSurface',
            summary: '3D scalar-field workflow using volumetric projection and extracted isosurfaces.',
            intro: ['Volume rendering gives global scalar context; isosurfaces isolate threshold structures.', 'Combine both for scientific fields where interior and boundary information matter.'],
            possibilities: ['Volume `maxip` mode for high-value emphasis.', 'Iso-level sweeps for structural threshold exploration.', 'Wireframe isosurface overlays for surface topology cues.'],
            signatures: ['ax.addVolume(voxels, opts)', 'ax.addIsoSurface(voxels, opts)'],
            example: `chart.addAxis3D((ax) => {
  ax.addVolume(voxels, { width, height, depth, mode: 'maxip', colormap: 'plasma' });
  ax.addIsoSurface(voxels, { width, height, depth, isoLevel: 0.34, wireframe: true });
});`,
            options: [
                { name: 'voxels', type: 'Float32Array', notes: '3D scalar field in z-major grid layout.' },
                { name: 'width / height / depth', type: 'number', notes: 'Voxel volume dimensions.' },
                { name: 'mode', type: "'maxip' | 'mean' | 'slice' | 'mip'", defaultValue: "'maxip'", notes: 'Volume projection mode (`mip` compatibility alias supported).' },
                { name: 'threshold', type: 'number', defaultValue: 'auto', notes: 'Volume inclusion threshold.' },
                { name: 'colormap / colorrange / vmin / vmax', type: 'Colormap + range options', notes: 'Volume and isosurface scalar range controls.' },
                { name: 'lowclip / highclip / nan_color', type: 'Color', notes: 'Volume scalar clip/NaN colors.' },
                { name: 'opacityRange / opacityScale / gamma', type: 'transfer-function options', notes: 'Volume transfer shaping controls.' },
                { name: 'isoLevel / level', type: 'number', defaultValue: '0.5', notes: 'Isosurface extraction level aliases.' },
                { name: 'clip / clipPlanes', type: '{ xmin; xmax; ymin; ymax; zmin; zmax }', notes: 'Volume and isosurface clipping aliases.' },
                { name: 'xRange / yRange / zRange', type: '[number, number]', notes: 'Data-space ranges.' }
            ],
            notes: ['Use smaller grids for interactive tuning, then increase for final export.', 'Isosurface + volume overlay works best with controlled opacity.'],
            liveDemoIds: [{ id: 'volume3d', label: 'Volume3D + IsoSurface' }]
        }
    ];
}
