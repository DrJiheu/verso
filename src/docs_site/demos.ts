import { Chart } from '../index';
import type { DemoSpec } from './types';
import { seededRng, gaussian, buildSpiralCloud, buildContourField, buildVectorField, buildCubeMesh } from './data_generators';
import { enablePanZoom, fitAxisToPlots, fitAxisToExtent } from './helpers';

export function demos(): DemoSpec[] {
    return [
        /* ── Core ── */
        {
            id: 'line-scatter',
            title: 'Line + Scatter',
            section: 'Core',
            summary: 'Reactive baseline with line and sampled points.',
            code: "ax.addLine(x, y, { color: '#0c4a6e' });\nax.addScatter(x, y, { size: 3.2, color: '#ea580c' });\nax.instance.autoscale(0.02);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 900;
                const x = new Float32Array(n);
                const y = new Float32Array(n);
                for (let i = 0; i < n; i++) {
                    const t = i / Math.max(1, n - 1);
                    x[i] = t * 12;
                    y[i] = Math.sin(t * Math.PI * 6) + 0.2 * Math.cos(t * Math.PI * 17);
                }
                chart.addAxis((ax) => {
                    ax.title('Signal Trace').xLabel('time').yLabel('value');
                    ax.addLine(x, y, { color: '#0c4a6e', width: 2.2 });
                    ax.addScatter(x, y, { size: 3.2, color: '#ea580c', opacity: 0.72 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'errorbars-demo',
            title: 'Error Bars',
            section: 'Core',
            summary: 'Scatter with symmetric error bars for measurement uncertainty.',
            code: "ax.addScatter(x, y, { size: 5 });\nax.addErrorbars(x, y, { yerr });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 24;
                const x = new Float32Array(n);
                const y = new Float32Array(n);
                const yerr = new Float32Array(n);
                const rng = seededRng(303);
                for (let i = 0; i < n; i++) {
                    x[i] = i * 0.5;
                    y[i] = Math.sin(i * 0.4) * 2 + gaussian(rng, 0, 0.15);
                    yerr[i] = 0.2 + rng() * 0.5;
                }
                chart.addAxis((ax) => {
                    ax.title('Measurement Uncertainty');
                    ax.addScatter(x, y, { size: 5, color: '#1d4ed8' });
                    ax.addErrorbars(x, y, { yerr, color: '#64748b', capSize: 4 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'step-demo',
            title: 'Step Plot',
            section: 'Core',
            summary: 'Staircase-style line for discrete transitions.',
            code: "ax.addStep(x, y, { where: 'mid', color: '#7c3aed' });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 40;
                const x = new Float32Array(n);
                const y = new Float32Array(n);
                const rng = seededRng(404);
                let level = 5;
                for (let i = 0; i < n; i++) {
                    x[i] = i;
                    level += rng() > 0.5 ? 1 : -1;
                    y[i] = level;
                }
                chart.addAxis((ax) => {
                    ax.title('Discrete Transitions');
                    ax.addStep(x, y, { where: 'mid', color: '#7c3aed', width: 2 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'bars-demo',
            title: 'Bar Chart',
            section: 'Core',
            summary: 'Vertical bars for categorical or binned data.',
            code: "ax.addBars(x, heights, { width: 0.7, color: '#0891b2' });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 12;
                const x = new Float32Array(n);
                const heights = new Float32Array(n);
                const rng = seededRng(505);
                for (let i = 0; i < n; i++) {
                    x[i] = i;
                    heights[i] = 2 + rng() * 8;
                }
                chart.addAxis((ax) => {
                    ax.title('Monthly Revenue');
                    ax.addBars(x, heights, { width: 0.7, color: '#0891b2', opacity: 0.88 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'hist-demo',
            title: 'Histogram',
            section: 'Core',
            summary: 'Binned frequency distribution.',
            code: "ax.addHist(values, { bins: 36, density: true, color: '#16a34a' });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const rng = seededRng(606);
                const n = 3000;
                const values = new Float32Array(n);
                for (let i = 0; i < n; i++) values[i] = gaussian(rng, 0, 1);
                chart.addAxis((ax) => {
                    ax.title('Normal Distribution');
                    ax.addHist(values, { bins: 36, density: true, color: [0.08, 0.64, 0.26, 0.7] });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'band-demo',
            title: 'Band / Fill Between',
            section: 'Core',
            summary: 'Filled region between two curves for confidence intervals.',
            code: "ax.addLine(x, y, { color: '#1d4ed8' });\nax.addBand(x, yLow, yHigh, { color: '#93c5fd', opacity: 0.4 });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 200;
                const x = new Float32Array(n);
                const y = new Float32Array(n);
                const yLow = new Float32Array(n);
                const yHigh = new Float32Array(n);
                for (let i = 0; i < n; i++) {
                    const t = i / Math.max(1, n - 1);
                    x[i] = t * 10;
                    y[i] = Math.sin(t * Math.PI * 3);
                    const env = 0.3 + 0.2 * t;
                    yLow[i] = y[i] - env;
                    yHigh[i] = y[i] + env;
                }
                chart.addAxis((ax) => {
                    ax.title('Confidence Band');
                    ax.addBand(x, yLow, yHigh, { color: [0.58, 0.77, 0.99, 0.4] });
                    ax.addLine(x, y, { color: '#1d4ed8', width: 2 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'image-demo',
            title: 'Image',
            section: 'Core',
            summary: 'RGBA image display on data-coordinate viewport.',
            code: "ax.addImage(rgba, { width, height, extent });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const w = 128;
                const h = 96;
                const rgba = new Uint8Array(w * h * 4);
                for (let j = 0; j < h; j++) {
                    for (let i = 0; i < w; i++) {
                        const idx = (j * w + i) * 4;
                        rgba[idx] = Math.floor((i / w) * 255);
                        rgba[idx + 1] = Math.floor((j / h) * 255);
                        rgba[idx + 2] = 128;
                        rgba[idx + 3] = 255;
                    }
                }
                chart.addAxis((ax) => {
                    ax.title('RGBA Image');
                    ax.addImage(rgba, { width: w, height: h, extent: { xmin: 0, xmax: 10, ymin: 0, ymax: 7.5 } });
                    ax.rangeX(0, 10).rangeY(0, 7.5);
                });
                return () => chart.dispose();
            }
        },

        /* ── Contour ── */
        {
            id: 'contour-basic',
            title: 'Contour: Auto Levels',
            section: 'Contour',
            summary: 'Default contour workflow with evenly spaced automatic levels.',
            code: "ax.addContour(values, { width, height, extent, levels: 10, colormap: 'viridis' });\nax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 128;
                const height = 100;
                const extent = { xmin: -2.4, xmax: 2.4, ymin: -2.2, ymax: 2.2 };
                const values = buildContourField(width, height, 'swirl');
                chart.addAxis((ax) => {
                    ax.title('Auto Levels');
                    ax.addContour(values, {
                        width, height, extent,
                        levels: 10, colormap: 'viridis',
                        lineWidth: 1.4, softAA: 'analytic'
                    });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'contour-explicit-levels',
            title: 'Contour: Explicit Levels + Styling',
            section: 'Contour',
            summary: 'Manual level selection with per-level color/width/opacity control.',
            code: "ax.addContour(values, { width, height, extent, levels: [-1.2,-0.9,-0.6,-0.3,0,0.3,0.6,0.9,1.2], levelColors, levelWidths, levelOpacities });\nax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 128;
                const height = 100;
                const extent = { xmin: -2.4, xmax: 2.4, ymin: -2.2, ymax: 2.2 };
                const values = buildContourField(width, height, 'ridge');
                chart.addAxis((ax) => {
                    ax.title('Explicit Level Styling');
                    ax.addContour(values, {
                        width, height, extent,
                        levels: [-1.2, -0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9, 1.2],
                        color: '#0f172a',
                        levelColors: ['#1e3a8a', '#2563eb', '#38bdf8', '#93c5fd', '#0f172a', '#fca5a5', '#f87171', '#ef4444', '#b91c1c'],
                        levelWidths: [1.0, 1.0, 1.15, 1.3, 2.4, 1.3, 1.15, 1.0, 1.0],
                        levelOpacities: [0.65, 0.72, 0.78, 0.86, 1, 0.86, 0.78, 0.72, 0.65],
                        lineWidth: 1.2, softAA: true
                    });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'contour-labeled',
            title: 'Contour: Labeled',
            section: 'Contour',
            summary: 'Contour labels following curve tangent with optional line cutout.',
            code: "ax.addContour(values, { width, height, extent, labels: true, labelRotation: 'follow', labelCut: true, labelBoxOpacity: 0.85 });\nax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 128;
                const height = 100;
                const extent = { xmin: -2.4, xmax: 2.4, ymin: -2.2, ymax: 2.2 };
                const values = buildContourField(width, height, 'saddle');
                chart.addAxis((ax) => {
                    ax.title('Labeled Contours');
                    ax.addContour(values, {
                        width, height, extent,
                        levels: 11, color: '#0f172a', lineWidth: 1.2,
                        labels: true, labelRotation: 'follow', labelCut: true,
                        labelFontSize: 11, labelColor: '#111827',
                        labelBoxColor: '#ffffff', labelBoxOpacity: 0.85,
                        labelBorderColor: '#d1d5db', labelBorderWidth: 1
                    });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'contour-overlay-heatmap',
            title: 'Contour + Heatmap Overlay',
            section: 'Contour',
            summary: 'Classic scalar workflow: filled field + isolines for structure.',
            code: "ax.addHeatmap(values, { width, height, extent, colormap: 'magma', opacity: 0.9 });\nax.addContour(values, { width, height, extent, levels: 12, color: '#f8fafc' });\nax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 128;
                const height = 100;
                const extent = { xmin: -2.4, xmax: 2.4, ymin: -2.2, ymax: 2.2 };
                const values = buildContourField(width, height, 'swirl');
                chart.addAxis((ax) => {
                    ax.title('Overlay Workflow');
                    ax.addHeatmap(values, { width, height, extent, colormap: 'magma', opacity: 0.9 });
                    ax.addContour(values, { width, height, extent, levels: 12, color: '#f8fafc', lineWidth: 1.1, opacity: 0.92 });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'contourf-contour-combo',
            title: 'Contourf + Contour Combo',
            section: 'Contour',
            summary: 'Filled contours with isoline emphasis for publication-style plots.',
            code: "ax.addContourf(values, { width, height, extent, shading: 'smooth', interpolation: 'linear' });\nax.addContour(values, { width, height, extent, color: '#0f172a', lineWidth: 1.1 });\nax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 128;
                const height = 100;
                const extent = { xmin: -2.4, xmax: 2.4, ymin: -2.2, ymax: 2.2 };
                const values = buildContourField(width, height, 'ridge');
                chart.addAxis((ax) => {
                    ax.title('Filled + Lines');
                    ax.addContourf(values, {
                        width, height, extent,
                        colormap: 'plasma', shading: 'smooth', interpolation: 'linear', opacity: 0.88
                    });
                    ax.addContour(values, { width, height, extent, levels: 12, color: '#0f172a', lineWidth: 1.15 });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'contourf-demo',
            title: 'Contourf Only',
            section: 'Contour',
            summary: 'Filled contour bands with colormap and smooth shading.',
            code: "ax.addContourf(values, { width, height, extent, colormap: 'viridis', levels: 14 });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 128;
                const height = 100;
                const extent = { xmin: -2.4, xmax: 2.4, ymin: -2.2, ymax: 2.2 };
                const values = buildContourField(width, height, 'saddle');
                chart.addAxis((ax) => {
                    ax.title('Filled Contour Bands');
                    ax.addContourf(values, {
                        width, height, extent,
                        colormap: 'viridis', levels: 14, shading: 'smooth', opacity: 0.9
                    });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },

        /* ── Raster ── */
        {
            id: 'heat-contour',
            title: 'Heatmap + Contour',
            section: 'Raster',
            summary: 'Scalar field and contour overlays.',
            code: "ax.addHeatmap(values, { width, height, extent, colormap: 'magma' });\nax.addContour(values, { width, height, extent, levels: 11 });\nax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 110;
                const height = 90;
                const extent = { xmin: -2, xmax: 2, ymin: -2, ymax: 2 };
                const values = new Float32Array(width * height);
                for (let j = 0; j < height; j++) {
                    const y = -2 + (j / Math.max(1, height - 1)) * 4;
                    for (let i = 0; i < width; i++) {
                        const x = -2 + (i / Math.max(1, width - 1)) * 4;
                        const r = Math.sqrt(x * x + y * y);
                        values[j * width + i] = Math.sin(r * 4) * Math.cos(x * 1.5);
                    }
                }
                chart.addAxis((ax) => {
                    ax.title('Scalar Field');
                    ax.addHeatmap(values, { width, height, extent, colormap: 'magma', opacity: 0.9 });
                    ax.addContour(values, { width, height, extent, levels: 11, color: '#0f172a' });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'datashader',
            title: 'Datashader',
            section: 'Raster',
            summary: 'Large cloud raster aggregation.',
            code: "ax.addDatashader(x, y, { width: 180, height: 130, normalize: 'log', aggregation: 'count' });\nax.instance.autoscale(0.02);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 120000;
                const rng = seededRng(2027);
                const x = new Float32Array(n);
                const y = new Float32Array(n);
                for (let i = 0; i < n; i++) {
                    if (i % 2 === 0) {
                        x[i] = gaussian(rng, -1.2, 0.9);
                        y[i] = gaussian(rng, 0.9, 0.65);
                    } else {
                        x[i] = gaussian(rng, 1.1, 0.7);
                        y[i] = gaussian(rng, -0.8, 0.75);
                    }
                }
                chart.addAxis((ax) => {
                    ax.title('Datashader');
                    ax.addDatashader(x, y, { width: 180, height: 130, colormap: 'plasma', normalize: 'log', aggregation: 'count', interpolation: 'linear' });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },

        /* ── Statistical ── */
        {
            id: 'density1d',
            title: 'Density1D + Histogram',
            section: 'Statistical',
            summary: 'KDE-style curve with histogram and rug marks.',
            code: "ax.addHist(values, { density: true });\nax.addDensity1D(values, { points: 260 });\nax.addRug(values, { axis: 'x' });\nax.instance.autoscale(0.02);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const rng = seededRng(2026);
                const n = 4200;
                const values = new Float32Array(n);
                for (let i = 0; i < n; i++) values[i] = i < n * 0.62 ? gaussian(rng, -0.85, 0.52) : gaussian(rng, 1.2, 0.37);
                chart.addAxis((ax) => {
                    ax.title('1D Distribution');
                    ax.addHist(values, { bins: 48, density: true, color: [0.58, 0.66, 0.92, 0.35] });
                    ax.addDensity1D(values, { color: '#1d4ed8', lineWidth: 2.1, points: 260 });
                    ax.addRug(values, { axis: 'x', side: 'min', lengthFraction: 0.06, color: [0.1, 0.16, 0.24, 0.22] });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'density2d',
            title: 'Density2D + Hexbin',
            section: 'Statistical',
            summary: 'Smoothed density plus hexagonal binning.',
            code: "ax.addDensity2D(x, y, { width: 140, height: 110, contour: true });\nax.addHexbin(x, y, { gridSize: 46, minCount: 2 });\nax.instance.autoscale(0.02);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const cloud = buildSpiralCloud(5200);
                chart.addAxis((ax) => {
                    ax.title('2D Distribution');
                    ax.addDensity2D(cloud.x, cloud.y, { width: 140, height: 110, contour: true, contourLevels: 10, colormap: 'magma', opacity: 0.76 });
                    ax.addHexbin(cloud.x, cloud.y, { gridSize: 46, minCount: 2, opacity: 0.64, lowColor: '#bbf7d0', highColor: '#166534' });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'voronoi',
            title: 'Voronoi Plot',
            section: 'Statistical',
            summary: 'Nearest-site tessellation with value coloring.',
            code: "ax.addVoronoiPlot(x, y, { values, lowColor: '#dbeafe', highColor: '#1d4ed8' });\nax.instance.autoscale(0.02);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 44;
                const x = new Float32Array(n);
                const y = new Float32Array(n);
                const values = new Float32Array(n);
                const rng = seededRng(88);
                for (let i = 0; i < n; i++) {
                    const t = i / Math.max(1, n - 1);
                    const a = t * Math.PI * 2;
                    const r = 2.5 + Math.sin(a * 3.1) * 0.75 + (rng() - 0.5) * 0.4;
                    x[i] = Math.cos(a) * r + (rng() - 0.5) * 0.8;
                    y[i] = Math.sin(a) * r + (rng() - 0.5) * 0.8;
                    values[i] = Math.sin(a * 2.2) + Math.cos(r);
                }
                chart.addAxis((ax) => {
                    ax.title('Voronoi Cells');
                    ax.addVoronoiPlot(x, y, { values, showSites: true, lineWidth: 1.5, siteSize: 4.8, lowColor: '#dbeafe', highColor: '#1d4ed8' });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'boxplot-demo',
            title: 'Box Plot',
            section: 'Statistical',
            summary: 'Box-and-whisker summary for distribution comparison.',
            code: "ax.addBoxPlot(centers, groups, { width: 0.5, whiskerK: 1.5 });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const rng = seededRng(707);
                const groups: Float32Array[] = [];
                const centers = new Float32Array(5);
                for (let g = 0; g < 5; g++) {
                    const n = 200;
                    const vals = new Float32Array(n);
                    const mu = g * 0.8 - 1.6;
                    for (let i = 0; i < n; i++) vals[i] = gaussian(rng, mu, 0.5 + g * 0.1);
                    groups.push(vals);
                    centers[g] = g;
                }
                chart.addAxis((ax) => {
                    ax.title('Distribution Comparison');
                    ax.addBoxPlot(centers, groups, { width: 0.5, whiskerK: 1.5, boxColor: '#7c3aed' });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'violin-demo',
            title: 'Violin Plot',
            section: 'Statistical',
            summary: 'Symmetric density profile for distribution shape.',
            code: "ax.addViolin(centers, groups, { bandwidth: 0.3, colors: ['#e11d48'] });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const rng = seededRng(808);
                const groups: Float32Array[] = [];
                const centers = new Float32Array(4);
                for (let g = 0; g < 4; g++) {
                    const n = 300;
                    const vals = new Float32Array(n);
                    for (let i = 0; i < n; i++) vals[i] = gaussian(rng, g * 1.2 - 1.8, 0.6);
                    groups.push(vals);
                    centers[g] = g;
                }
                chart.addAxis((ax) => {
                    ax.title('Violin Shapes');
                    ax.addViolin(centers, groups, { colors: ['#e11d48'], opacity: 0.75 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'rug-demo',
            title: 'Rug Marks',
            section: 'Statistical',
            summary: 'One-dimensional sample presence with axis-edge ticks.',
            code: "ax.addRug(values, { axis: 'x', side: 'min', lengthFraction: 0.08 });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const rng = seededRng(909);
                const n = 150;
                const values = new Float32Array(n);
                for (let i = 0; i < n; i++) values[i] = gaussian(rng, 0, 1.5);
                chart.addAxis((ax) => {
                    ax.title('Sample Presence');
                    ax.addRug(values, { axis: 'x', side: 'min', lengthFraction: 0.08, color: '#0f172a', opacity: 0.35 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'strip-demo',
            title: 'Strip / Jitter',
            section: 'Statistical',
            summary: 'Jittered one-dimensional scatter for small sample inspection.',
            code: "ax.addStrip(centers, samples, { jitter: 0.25, size: 3 });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const rng = seededRng(1010);
                const n = 120;
                const values = new Float32Array(n);
                for (let i = 0; i < n; i++) values[i] = gaussian(rng, 2, 0.8);
                const centers = new Float32Array([0]);
                const samples = [values];
                chart.addAxis((ax) => {
                    ax.title('Jittered Strip');
                    ax.addStrip(centers, samples, { jitter: 0.25, size: 3, color: '#0891b2', opacity: 0.65 });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },

        /* ── Vector ── */
        {
            id: 'streamplot-adv',
            title: 'Streamplot Advanced',
            section: 'Vector',
            summary: 'Adaptive RK2 streamlines with speed styling.',
            code: "ax.addStreamplot(u, v, { integrator: 'rk2', adaptiveStep: true, colorBySpeed: true, widthBySpeed: true });\nax.instance.autoscale(0.02);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 52;
                const height = 52;
                const extent = { xmin: -2.6, xmax: 2.6, ymin: -2.6, ymax: 2.6 };
                const field = buildVectorField(width, height, extent);
                chart.addAxis((ax) => {
                    ax.title('Adaptive Streamlines');
                    ax.addStreamplot(field.u, field.v, {
                        width, height, extent,
                        density: 19, seedMode: 'random', randomSeed: 2408,
                        maxSteps: 220, maxStreamlines: 340,
                        integrator: 'rk2', adaptiveStep: true, bidirectional: true,
                        colorBySpeed: true, widthBySpeed: true,
                        lowColor: '#38bdf8', highColor: '#ef4444',
                        widthRange: [0.9, 2.9], lineOpts: { opacity: 0.9 }
                    });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'overlay',
            title: 'Vector Overlay',
            section: 'Vector',
            summary: 'One-call quiver + stream overlay helper.',
            code: "ax.addVectorFieldOverlay(u, v, { width, height, extent, quiverStride: 4 });\nax.rangeX(extent.xmin, extent.xmax).rangeY(extent.ymin, extent.ymax);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const width = 48;
                const height = 48;
                const extent = { xmin: -2.4, xmax: 2.4, ymin: -2.4, ymax: 2.4 };
                const field = buildVectorField(width, height, extent);
                chart.addAxis((ax) => {
                    ax.title('Vector Overlay');
                    ax.addVectorFieldOverlay(field.u, field.v, {
                        width, height, extent,
                        quiverStride: 4,
                        streamOpts: { density: 16, seedMode: 'grid', adaptiveStep: true, colorBySpeed: true, widthBySpeed: true }
                    });
                    fitAxisToExtent(ax, extent);
                });
                return () => chart.dispose();
            }
        },

        /* ── Time Series ── */
        {
            id: 'candlestick',
            title: 'Candlestick + Stacked',
            section: 'Time Series',
            summary: 'OHLC plus stacked components.',
            code: "ax.addCandlestick(x, open, high, low, close, { width: 0.66 });\nax.addStackedArea(x, [a, b, c], { outlines: true });\nax.instance.autoscale(0.02);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const n = 60;
                const x = new Float32Array(n);
                const open = new Float32Array(n);
                const high = new Float32Array(n);
                const low = new Float32Array(n);
                const close = new Float32Array(n);
                const a = new Float32Array(n);
                const b = new Float32Array(n);
                const c = new Float32Array(n);
                const rng = seededRng(45);
                let price = 100;
                for (let i = 0; i < n; i++) {
                    x[i] = i;
                    const d = (rng() - 0.48) * 2.4;
                    const o = price;
                    const cl = o + d;
                    open[i] = o; close[i] = cl;
                    high[i] = Math.max(o, cl) + rng() * 1.2;
                    low[i] = Math.min(o, cl) - rng() * 1.2;
                    price = cl;
                    a[i] = 12 + Math.sin(i * 0.2) * 2;
                    b[i] = 9 + Math.cos(i * 0.22) * 1.7;
                    c[i] = 6 + Math.sin(i * 0.17 + 1.4) * 1.5;
                }
                chart.addAxis((ax) => {
                    ax.title('OHLC + Components');
                    ax.addCandlestick(x, open, high, low, close, { width: 0.66, opacity: 0.88 });
                    ax.addStackedArea(x, [a, b, c], { opacity: 0.22, outlines: true });
                    fitAxisToPlots(ax);
                });
                return () => chart.dispose();
            }
        },

        /* ── 3D ── */
        {
            id: 'scatter3d',
            title: 'Scatter3D + Line3D',
            section: '3D',
            summary: '3D axis box, scatter cloud, and trajectory line.',
            code: "ax.axisBox3D({ showLabels: true }).addScatter3D(x, y, z).addLine3D(lx, ly, lz);",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                chart.addAxis3D((ax) => {
                    const n = 4200;
                    const x = new Float32Array(n);
                    const y = new Float32Array(n);
                    const z = new Float32Array(n);
                    for (let i = 0; i < n; i++) {
                        const t = (i / Math.max(1, n - 1)) * Math.PI * 18;
                        x[i] = Math.cos(t) * (3.4 + 0.7 * Math.sin(t * 0.35));
                        y[i] = Math.sin(t * 0.93) * (3.2 + 0.4 * Math.cos(t * 0.4));
                        z[i] = -5 + 10 * (i / Math.max(1, n - 1));
                    }
                    const ln = 1100;
                    const lx = new Float32Array(ln);
                    const ly = new Float32Array(ln);
                    const lz = new Float32Array(ln);
                    for (let i = 0; i < ln; i++) {
                        const t = (i / Math.max(1, ln - 1)) * Math.PI * 10;
                        lx[i] = 4.4 * Math.cos(1.3 * t);
                        ly[i] = 2.8 * Math.sin(0.8 * t);
                        lz[i] = 3.6 * Math.sin(t);
                    }
                    ax.axisBox3D({ showLabels: true, showTicks: true, zTitle: 'Z' })
                        .addScatter3D(x, y, z, { size: 2.2, color: [0.08, 0.55, 0.93, 0.8] })
                        .addLine3D(lx, ly, lz, { color: [0.95, 0.24, 0.24, 0.96] });
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'mesh3d',
            title: 'Mesh3D',
            section: '3D',
            summary: 'Triangle mesh with shading and optional wireframe.',
            code: "ax.axisBox3D({ showLabels: true }).addMesh3D(vertices, indices, { shading: 'lambert', wireframe: true });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const mesh = buildCubeMesh();
                chart.addAxis3D((ax) => {
                    ax.axisBox3D({ showLabels: true, showTicks: true })
                        .addMesh3D(mesh.vertices, mesh.indices, {
                            color: [0.98, 0.58, 0.12, 0.92],
                            shading: 'lambert', wireframe: true,
                            wireColor: [0.05, 0.09, 0.16, 0.48], shininess: 22
                        });
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'surface3d-demo',
            title: 'Surface3D',
            section: '3D',
            summary: 'Parametric 3D surface with colormap shading.',
            code: "ax.addSurface3D(zValues, { width, height, color: [0.25,0.56,0.94,0.9] });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                const w = 40;
                const h = 40;
                const zValues = new Float32Array(w * h);
                for (let j = 0; j < h; j++) {
                    const y = (j / Math.max(1, h - 1)) * 6 - 3;
                    for (let i = 0; i < w; i++) {
                        const x = (i / Math.max(1, w - 1)) * 6 - 3;
                        const r = Math.sqrt(x * x + y * y) + 1e-6;
                        zValues[j * w + i] = Math.sin(r * 2) / r;
                    }
                }
                chart.addAxis3D((ax) => {
                    ax.axisBox3D({ showLabels: true, showTicks: true, zTitle: 'z' });
                    ax.addSurface3D(zValues, {
                        width: w, height: h,
                        xRange: [-3, 3], yRange: [-3, 3],
                        color: [0.25, 0.56, 0.94, 0.9], shading: 'lambert'
                    });
                });
                return () => chart.dispose();
            }
        },
        {
            id: 'volume3d',
            title: 'Volume3D + IsoSurface',
            section: '3D',
            summary: 'Volumetric projection with extracted isosurface.',
            code: "ax.addVolume(voxels, { mode: 'maxip' });\nax.addIsoSurface(voxels, { isoLevel: 0.34 });",
            mount: async (id) => {
                const chart = await Chart.create(id);
                enablePanZoom(chart);
                chart.addAxis3D((ax) => {
                    const vw = 22;
                    const vh = 18;
                    const vd = 16;
                    const voxels = new Float32Array(vw * vh * vd);
                    for (let z = 0; z < vd; z++) {
                        const zz = (z / Math.max(1, vd - 1)) * 2 - 1;
                        for (let y = 0; y < vh; y++) {
                            const yy = (y / Math.max(1, vh - 1)) * 2 - 1;
                            for (let x = 0; x < vw; x++) {
                                const xx = (x / Math.max(1, vw - 1)) * 2 - 1;
                                const r2 = xx * xx + yy * yy + zz * zz;
                                voxels[z * vw * vh + y * vw + x] = Math.exp(-r2 * 3.2) + Math.sin((xx + yy + zz) * 6.5) * 0.11;
                            }
                        }
                    }
                    ax.axisBox3D({ showLabels: true, zTitle: 'z' });
                    ax.addVolume(voxels, {
                        width: vw, height: vh, depth: vd,
                        xRange: [-5.8, 5.8], yRange: [-4.8, 4.8], zRange: [-4.2, 4.2],
                        mode: 'maxip', pointSize: 4.2, threshold: -1, opacityScale: 1, colormap: 'plasma'
                    });
                    ax.addIsoSurface(voxels, {
                        width: vw, height: vh, depth: vd,
                        xRange: [-5.8, 5.8], yRange: [-4.8, 4.8], zRange: [-4.2, 4.2],
                        isoLevel: 0.34, color: [0.1, 0.9, 0.72, 0.95], shading: 'unlit', wireframe: true
                    });
                });
                return () => chart.dispose();
            }
        }
    ];
}
