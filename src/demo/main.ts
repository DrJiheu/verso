import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { scatter } from '../plots/scatter';
import { lines } from '../plots/lines';
import { Observable } from '../reactive/observable';
import { Toolbar } from '../ui/toolbar';
import { Interaction } from '../ui/interaction';
import { createLayerManager } from '../scene/layer_manager';
import { attachLegendToAxis } from '../layout/plot_helpers';
import { AnnotationManager } from '../ui/annotations';
import type { AnnotationShape } from '../ui/annotation_shape_compiler';

type CenterPositionTestRow = {
    id: string;
    entryX: number;
    entryY: number;
    boxX: number | null;
    boxY: number | null;
    dx: number | null;
    dy: number | null;
    distPx: number | null;
    ok: boolean;
    note?: string;
};

function installCenterPositionConsoleTest(fig: Figure, ax: Axis) {
    const runCenterPositionTest = () => {
        const annotations = ax.annotations;
        if (!annotations) {
            console.warn('[CenterTest] Axis annotations are not initialized.');
            return {
                thresholdPx: 0.75,
                total: 0,
                passed: 0,
                failed: 0,
                missingBox: 0,
                unsupportedRef: 0,
                rows: [] as CenterPositionTestRow[]
            };
        }

        const canvas = fig.canvas;
        const cssWidth = canvas.clientWidth || canvas.width || 0;
        const dpr = cssWidth > 0 ? (canvas.width / cssWidth) : (window.devicePixelRatio || 1);
        const entries = annotations.toGpuTextEntries(canvas.width, canvas.height, dpr);
        const shapes = annotations.toGpuShapes(dpr);

        const boxById = new Map<string, AnnotationShape & { type: 'pixel-box' }>();
        for (const shape of shapes) {
            if (shape.type !== 'pixel-box') continue;
            const baseId = shape.id.endsWith('-bg') ? shape.id.slice(0, -3) : shape.id;
            boxById.set(baseId, shape);
        }

        const thresholdPx = 0.75;
        let passed = 0;
        let failed = 0;
        let missingBox = 0;
        let unsupportedRef = 0;
        const rows: CenterPositionTestRow[] = [];

        for (const entry of entries) {
            if (entry.pickable !== true) continue;

            const box = boxById.get(entry.id);
            if (!box) {
                missingBox += 1;
                failed += 1;
                rows.push({
                    id: entry.id,
                    entryX: entry.x,
                    entryY: entry.y,
                    boxX: null,
                    boxY: null,
                    dx: null,
                    dy: null,
                    distPx: null,
                    ok: false,
                    note: 'Missing matching text background box'
                });
                continue;
            }

            if (box.ref && box.ref !== 'pixel') {
                unsupportedRef += 1;
                rows.push({
                    id: entry.id,
                    entryX: entry.x,
                    entryY: entry.y,
                    boxX: box.x,
                    boxY: box.y,
                    dx: null,
                    dy: null,
                    distPx: null,
                    ok: false,
                    note: `Unsupported box ref "${box.ref}" (expected "pixel")`
                });
                failed += 1;
                continue;
            }

            const dx = box.x - entry.x;
            const dy = box.y - entry.y;
            const distPx = Math.hypot(dx, dy);
            const ok = distPx <= thresholdPx;
            if (ok) passed += 1;
            else failed += 1;

            rows.push({
                id: entry.id,
                entryX: entry.x,
                entryY: entry.y,
                boxX: box.x,
                boxY: box.y,
                dx,
                dy,
                distPx,
                ok
            });
        }

        const summary = {
            thresholdPx,
            total: rows.length,
            passed,
            failed,
            missingBox,
            unsupportedRef,
            rows
        };

        console.groupCollapsed(`[CenterTest] ${passed}/${rows.length} passed (threshold ${thresholdPx}px)`);
        console.table(rows);
        console.log(summary);
        console.groupEnd();
        return summary;
    };

    (window as any).centerPositionTest = runCenterPositionTest;
    (window as any).__centerPositionTest = runCenterPositionTest;
    console.log('[CenterTest] Run window.centerPositionTest() in DevTools to validate text/box center alignment.');
}

async function main() {
    console.log('Initializing WebGPU Chart with GPU Layer System...');

    const fig = new Figure('plot-container');
    await fig.ready();

    // Create Axis
    const ax = new Axis();
    applyDemoAxisStyle(ax);
    ax.setOpts({
        theme: {
            xLabels: { format: 'auto' },
            yLabels: { format: 'auto' }
        }
    });
    ax.xTitle = 'X';
    ax.yTitle = 'Y';
    fig.addAxis(ax);

    // === Initialize GPU Layer Manager ===
    const layerManager = createLayerManager();
    console.log('LayerManager initialized with default layers:',
        layerManager.getLayers().map(l => l.id).join(', '));

    // 1. Line Plot (Sine wave) - 2M points from 0 to 100
    const N = 2_000_000;
    const xLine = new Float32Array(N);
    const yLine = new Float32Array(N);
    for (let i = 0; i < N; i++) {
        xLine[i] = (i / N) * 100;  // 0 to 100
        yLine[i] = Math.sin(xLine[i] * 0.5);  // Multiple sine cycles
    }

    // Configurable Line
    const linePlot = lines(ax, xLine, yLine, {
        name: 'Signal Trace',
        color: [0, 0.4, 1, 1],
        width: 3.0,
        lod: false // Start disabled as requested, user can toggle
    });
    (window as any).linePlot = linePlot; // Expose for debugging

    // Register line plot with LayerManager
    layerManager.addItem('data', {
        id: linePlot.id,
        type: 'plot',
        visible: true,
        metadata: { name: 'Signal Trace' },
        data: linePlot
    });

    // 2. Scatter Plot (Random data)
    const scatterPoints = 200000;
    const xScatter = new Float32Array(scatterPoints);
    const yScatter = new Float32Array(scatterPoints);

    const sizes = new Float32Array(scatterPoints);
    const colors = new Float32Array(scatterPoints * 4); // RGBA

    for (let i = 0; i < scatterPoints; i++) {
        xScatter[i] = Math.random() * 100;
        yScatter[i] = Math.random() * 2 - 1 + Math.sin(xScatter[i]) * 0.5;

        // 1. Random Size
        sizes[i] = Math.random() * 15 + 2; // 2px to 17px

        // 2. Color mapped to Position (X -> R, Y -> G)
        colors[i * 4 + 0] = xScatter[i] / 100.0;                 // Red varies with X
        colors[i * 4 + 1] = (yScatter[i] + 2.0) / 4.0;           // Green varies with Y (approx)
        colors[i * 4 + 2] = 1.0 - (xScatter[i] / 100.0);         // Blue inverse of X
        colors[i * 4 + 3] = 0.6;                                 // Semi-transparent alpha
    }

    const xObs = new Observable(xScatter);
    const yObs = new Observable(yScatter);

    // Configurable Scatter (4D)
    const scatterPlot = scatter(ax, xObs, yObs, {
        name: '4D Noise (Size/Color)',
        color: colors,      // Per-point color array
        size: sizes,        // Per-point size array
        shape: 'circle',
        zOrder: 0.1         // Push behind lines (Lines default 0.001, Markers default 0.0)
    });

    // Register scatter plot with LayerManager
    layerManager.addItem('data', {
        id: scatterPlot.id,
        type: 'plot',
        visible: true,
        metadata: { name: '4D Noise (Size/Color)' },
        data: scatterPlot
    });

    const container = document.getElementById('plot-container');
    if (container) {
        // Note: AxisLabels are now rendered via GPU (SceneCompiler -> GPUAxisLabels)
        // new AxisLabels(ax, container); // Removed legacy DOM/Canvas2D labels

        // Scatter for Line Markers (Hidden by default)
        const lineMarkers = scatter(ax, xLine, yLine, {
            name: 'Signal Markers',
            color: [1, 0, 0, 1],
            visible: false,
            size: 0,
            shape: 'circle'
        });
        lineMarkers.parentId = linePlot.id;

        // Initialize Interaction
        const interaction = new Interaction(fig);

        // Initialize Toolbar after all plots are ready (with LayerManager)
        const toolbar = new Toolbar(fig, container, { line: linePlot, scatter: scatterPlot, lineMarkers }, interaction, layerManager);
        interaction.onLayerChange = () => toolbar.refreshLayers();

        // Initialize AnnotationManager with LayerManager integration
        const annotations = new AnnotationManager(ax, container);
        annotations.setInteraction(interaction);
        annotations.setLayerManager(layerManager);  // Connect to GPU layer system
        ax.annotations = annotations;
        installCenterPositionConsoleTest(fig, ax);

        attachLegendToAxis(ax, container, { position: 'top-right' });

        buildDemoLauncher(container);

        // Log layer info to console
        console.log('Plots registered with LayerManager:');
        const items = layerManager.getOrderedItems();
        for (const item of items) {
            console.log(`  ${item.id} (${item.type}) - sortKey: ${item.sortKey}`);
        }

        // Expose for debugging
        (window as any).layerManager = layerManager;
    }

    // Initial Fit
    ax.limits.xmin.set(0);
    ax.limits.xmax.set(100);
    ax.limits.ymin.set(-2);
    ax.limits.ymax.set(2);

    console.log('WebGPU Chart ready with GPU Layer System!');

}

async function boot() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('export_regression') === '1') {
        const { runExportRegressionScene } = await import('./export_regression_scene');
        await runExportRegressionScene();
        return;
    }
    if (params.get('visual') === '1') {
        const { runVisualRegressionScene } = await import('./visual_regression_scenes');
        await runVisualRegressionScene(params.get('scene'));
        return;
    }
    if (params.get('bench') === '1') {
        const { runBenchmarkMode } = await import('./benchmark_mode');
        await runBenchmarkMode();
        return;
    }
    await main();
}

boot().catch(console.error);

type DemoEntry = {
    id: string;
    label: string;
    group: string;
    launch: () => void | Promise<void>;
};

function buildDemoLauncher(container: HTMLElement) {
    const toggleEventName = 'webgpu-chart:toggle-demo-launcher';
    const panel = document.createElement('div');
    Object.assign(panel.style, {
        position: 'absolute',
        left: '12px',
        bottom: '12px',
        background: 'rgba(255,255,255,0.95)',
        border: '1px solid #ccc',
        borderRadius: '8px',
        padding: '10px',
        fontSize: '12px',
        zIndex: '1006',
        minWidth: '220px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.12)',
        display: 'none'
    });

    const title = document.createElement('div');
    title.textContent = 'Demo Launcher';
    title.style.fontWeight = 'bold';
    title.style.marginBottom = '6px';
    panel.appendChild(title);

    const select = document.createElement('select');
    select.style.width = '100%';
    select.style.marginBottom = '6px';

    const entries: DemoEntry[] = [
        // Core plots
        { id: 'line', label: 'Line', group: 'Core Plots', launch: () => import('./line_demo').then(m => m.launchLineDemo()) },
        { id: 'scatter', label: 'Scatter', group: 'Core Plots', launch: () => import('./scatter_demo').then(m => m.launchScatterDemo()) },
        { id: 'bars', label: 'Bars', group: 'Core Plots', launch: () => import('./bar_demo').then(m => m.launchBarDemo()) },
        { id: 'hist', label: 'Histogram', group: 'Core Plots', launch: () => import('./hist_demo').then(m => m.launchHistDemo()) },
        { id: 'step', label: 'Step', group: 'Core Plots', launch: () => import('./step_demo').then(m => m.launchStepDemo()) },
        { id: 'errorbars', label: 'Error Bars', group: 'Core Plots', launch: () => import('./errorbars_demo').then(m => m.launchErrorbarsDemo()) },
        { id: 'band', label: 'Band / Fill Between', group: 'Core Plots', launch: () => import('./band_demo').then(m => m.launchBandDemo()) },
        { id: 'hexbin', label: 'Hexbin', group: 'Core Plots', launch: () => import('./hexbin_demo').then(m => m.launchHexbinDemo()) },
        { id: 'box_violin', label: 'Box + Violin', group: 'Core Plots', launch: () => import('./box_violin_demo').then(m => m.launchBoxViolinDemo()) },
        { id: 'categorical', label: 'Categorical Bars', group: 'Core Plots', launch: () => import('./categorical_demo').then(m => m.launchCategoricalDemo()) },
        { id: 'voronoi', label: 'Voronoi Plot', group: 'Core Plots', launch: () => import('./voronoi_demo').then(m => m.launchVoronoiDemo()) },
        { id: 'density1d', label: 'Density 1D', group: 'Core Plots', launch: () => import('./density1d_demo').then(m => m.launchDensity1DDemo()) },
        { id: 'density', label: 'Density 2D', group: 'Core Plots', launch: () => import('./density_demo').then(m => m.launchDensityDemo()) },

        // Rasters
        { id: 'heatmap', label: 'Heatmap', group: 'Rasters', launch: () => import('./heatmap_demo').then(m => m.launchHeatmapDemo()) },
        { id: 'contour', label: 'Contour', group: 'Rasters', launch: () => import('./contour_demo').then(m => m.launchContourDemo()) },
        { id: 'contourf', label: 'Contourf', group: 'Rasters', launch: () => import('./contourf_demo').then(m => m.launchContourfDemo()) },
        { id: 'datashader', label: 'Datashader', group: 'Rasters', launch: () => import('./datashader_demo').then(m => m.launchDatashaderDemo()) },
        { id: 'contour_labels', label: 'Contour Labels', group: 'Rasters', launch: () => import('./contour_label_demo').then(m => m.launchContourLabelDemo()) },

        // Images
        { id: 'image', label: 'Image', group: 'Images', launch: () => import('./image_demo').then(m => m.launchImageDemo()) },

        // Vector fields
        { id: 'quiver', label: 'Quiver', group: 'Vector Fields', launch: () => import('./quiver_demo').then(m => m.launchQuiverDemo()) },
        { id: 'streamplot', label: 'Streamplot', group: 'Vector Fields', launch: () => import('./streamplot_demo').then(m => m.launchStreamplotDemo()) },
        { id: 'streamplot_adv', label: 'Streamplot Advanced', group: 'Vector Fields', launch: () => import('./streamplot_advanced_demo').then(m => m.launchStreamplotAdvancedDemo()) },

        // 3D
        { id: 'plot3d', label: '3D Plot Demo', group: '3D', launch: () => import('./plot3d_demo').then(m => m.launch3DDemo()) },
        { id: 'plot3d_scatter_line', label: '3D Scatter + Line', group: '3D', launch: () => import('./plot3d_variants_demo').then(m => m.launch3DScatterLineDemo()) },
        { id: 'plot3d_mesh_surface', label: '3D Mesh + Surface', group: '3D', launch: () => import('./plot3d_variants_demo').then(m => m.launch3DMeshSurfaceDemo()) },
        { id: 'plot3d_volume_iso', label: '3D Volume + IsoSurface', group: '3D', launch: () => import('./plot3d_variants_demo').then(m => m.launch3DVolumeIsoDemo()) },
        { id: 'plot3d_instancing_annotations', label: '3D Instancing + Annotations', group: '3D', launch: () => import('./plot3d_variants_demo').then(m => m.launch3DInstancingAnnotationsDemo()) },

        // Interaction
        { id: 'interaction', label: 'Interaction Tools', group: 'Interaction', launch: () => import('./interaction_demo').then(m => m.launchInteractionDemo()) },

        // Text + UI
        { id: 'text', label: 'Text Annotations', group: 'Text + UI', launch: () => import('./text_demo').then(m => m.launchTextDemo()) },
        { id: 'legend', label: 'Legend (DOM vs GPU)', group: 'Text + UI', launch: () => import('./legend_demo').then(m => m.launchLegendDemo()) },
        { id: 'colorbar', label: 'Colorbar (DOM vs GPU)', group: 'Text + UI', launch: () => import('./colorbar_demo').then(m => m.launchColorbarDemo()) },
        { id: 'visual_demos', label: 'Visual UI Overlays', group: 'Text + UI', launch: () => import('./visual-demos').then(m => m.runAllVisualDemos()) },
        { id: 'features', label: 'Console Feature Demos', group: 'Text + UI', launch: () => import('./features').then(m => m.runFeatureDemo()) },

        // Export + interop
        { id: 'export', label: 'Export Panel', group: 'Export + Interop', launch: () => import('./export_demo').then(m => m.launchExportDemo()) },
        { id: 'interop', label: 'CSV Interop', group: 'Export + Interop', launch: () => import('./interop_demo').then(m => m.launchInteropDemo()) },

        // Composite scenes
        { id: 'feature_gallery', label: 'Feature Gallery', group: 'Composite', launch: () => import('./feature_gallery').then(m => m.launchFeatureGalleryDemo()) },
        { id: 'layer_demo', label: 'Layer Manager', group: 'Composite', launch: () => import('./layer_demo').then(m => m.launchLayerDemo()) },
        { id: 'overlay_demo', label: 'Overlay Demo', group: 'Composite', launch: () => import('./overlay_demo').then(m => m.launchOverlayDemo()) },
        { id: 'analysis_overlay_demo', label: 'Analysis Overlay', group: 'Composite', launch: () => import('./analysis_overlay_demo').then(m => m.launchAnalysisOverlayDemo()) },
        { id: 'raster_demo', label: 'Raster Grid', group: 'Composite', launch: () => import('./raster_demo').then(m => m.launchRasterDemo()) },
        { id: 'stream_demo', label: 'Streaming', group: 'Composite', launch: () => import('./stream_demo').then(m => m.launchStreamDemo()) },
        { id: 'perf_demo', label: 'Performance Scene', group: 'Composite', launch: () => import('./perf_demo').then(m => m.launchPerfDemo()) },
        { id: 'fluent_demo', label: 'Fluent API', group: 'Composite', launch: () => import('./fluent_demo').then(m => m.launchFluentDemo()) },
        { id: 'log_demo', label: 'Log Axis', group: 'Composite', launch: () => import('./log_demo').then(m => m.launchLogDemo()) }
    ];

    const groups = new Map<string, DemoEntry[]>();
    for (const entry of entries) {
        const list = groups.get(entry.group) ?? [];
        list.push(entry);
        groups.set(entry.group, list);
    }

    for (const [group, list] of groups) {
        const optGroup = document.createElement('optgroup');
        optGroup.label = group;
        for (const entry of list) {
            const opt = document.createElement('option');
            opt.value = entry.id;
            opt.textContent = entry.label;
            optGroup.appendChild(opt);
        }
        select.appendChild(optGroup);
    }

    panel.appendChild(select);

    const launchBtn = document.createElement('button');
    launchBtn.textContent = 'Launch Demo';
    launchBtn.style.width = '100%';
    launchBtn.style.padding = '6px 8px';
    launchBtn.style.cursor = 'pointer';
    panel.appendChild(launchBtn);

    const hint = document.createElement('div');
    hint.textContent = 'Demos open in an overlay window.';
    hint.style.marginTop = '6px';
    hint.style.color = '#555';
    hint.style.fontSize = '11px';
    panel.appendChild(hint);

    launchBtn.onclick = () => {
        const id = select.value;
        const entry = entries.find(e => e.id === id);
        if (!entry) return;
        entry.launch();
    };

    window.addEventListener(toggleEventName, () => {
        panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    });

    container.appendChild(panel);
}
