/**
 * Layer System Demo - Full GPU Pipeline Showcase
 * 
 * Demonstrates:
 * - Real WebGPU Rendering (Figure/Axis/SceneCompiler)
 * - LayerManager controlling render order
 * - GPU Annotations mixed with Plots
 * - LayerPanelV2 for UI control
 */

import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { applyDemoAxisStyle } from './demo_axis_style';
import { lines } from '../plots/lines';
import { createLayerManager, type LayerManager } from '../scene/layer_manager';
import { Toolbar } from '../ui/toolbar';
import { Interaction } from '../ui/interaction';
import { AnnotationManager } from '../ui/annotations';

export interface LayerDemoOptions {
    container: HTMLElement;
}

export class LayerDemo {
    private fig: Figure;
    private layerManager: LayerManager;
    private toolbar?: Toolbar;

    constructor(options: LayerDemoOptions) {
        // 1. Setup LayerManager
        this.layerManager = createLayerManager();

        // 2. Setup Figure & WebGPU
        // Create a sub-container for the plot to avoid overwriting controls?
        // Actually Figure expects a container ID or element.
        // We'll give it the container directly.
        // Ensure container has ID for Figure (legacy requirement? No, Figure supports ID but we can adapt)
        // Figure.ts constructor takes ID currently. We need to patch Figure to accept Element?
        // Figure.ts line 48: constructor(containerId: string)
        // I should stick to ID for now.
        if (!options.container.id) options.container.id = 'layer-demo-canvas-' + Math.random().toString(36).substr(2, 5);

        // Ensure canvas exists for Figure
        if (!options.container.querySelector('canvas') && !(options.container instanceof HTMLCanvasElement)) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            options.container.appendChild(canvas);
        }

        this.fig = new Figure(options.container.id);

        // 3. Initialize
        this.init(options.container);
    }

    private async init(container: HTMLElement) {
        await this.fig.ready();
        console.log('LayerDemo: WebGPU Ready');

        // Create Axis
        const ax = new Axis({ margins: { left: 60, right: 30, top: 40, bottom: 50 } });
        applyDemoAxisStyle(ax);
        ax.title = 'Layer Manager Demo';
        ax.xTitle = 'X';
        ax.yTitle = 'Y';
        this.fig.addAxis(ax);

        // Add Plots
        this.addPlots(ax);

        // Add Annotations
        const annotMgr = await this.setupAnnotations(ax, container);
        ax.annotations = annotMgr;

        // Setup Interaction & Toolbar
        const interaction = new Interaction(this.fig);
        annotMgr.setInteraction(interaction);

        // Toolbar needs explicit plot references? type signature:
        // Toolbar(figure, container, plots, interaction, layerManager)
        // We can pass empty plots object for now, or the created ones.
        this.toolbar = new Toolbar(
            this.fig,
            container,
            {}, // plots registry (optional for layer demo)
            interaction,
            this.layerManager
        );
        interaction.onLayerChange = () => this.toolbar?.refreshLayers();

        // Sync Plot Visibility from LayerManager
        this.layerManager.onChange.subscribe(() => {
            for (const layer of this.layerManager.getLayers()) {
                for (const item of layer.items) {
                    if (item.type === 'plot' && item.data) {
                        const node = item.data as any; // PlotNode
                        const isVis = this.layerManager.isVisible(item.id);

                        // 1. Observable<boolean> (Standard SceneNode)
                        if (node.visible && typeof node.visible.set === 'function') {
                            if (node.visible.get() !== isVis) {
                                node.visible.set(isVis);
                            }
                        }
                        // 2. setOpts (LinePlot / Legacy)
                        else if (typeof node.setOpts === 'function') {
                            const currentVis = node.opts?.visible ?? true;
                            if (currentVis !== isVis) {
                                node.setOpts({ visible: isVis });
                            }
                        }
                    }
                }
            }
        });
    }

    private addPlots(ax: Axis) {
        // Blue Wave (Layer: Data, sortKey: 100)
        const N = 1000;
        const x = new Float32Array(N);
        const y = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            x[i] = i / N * 10;
            y[i] = Math.sin(x[i]);
        }

        const wave = lines(ax, x, y, {
            name: 'Blue Wave',
            color: [0, 0.5, 1, 1],
            width: 5
        });

        // Register with LayerManager
        this.layerManager.addItem('data', {
            id: wave.id,
            type: 'plot',
            visible: true,
            metadata: { name: 'Blue Wave' },
            data: wave // Store reference for visibility sync
        });

        // Red Noise (Layer: Data, sortKey: 101)
        const y2 = new Float32Array(N);
        for (let i = 0; i < N; i++) {
            y2[i] = Math.cos(x[i]) * 0.5; // simple cos
        }
        const noise = lines(ax, x, y2, {
            name: 'Red Cosine',
            color: [1, 0, 0, 1],
            width: 3
        });

        this.layerManager.addItem('data', {
            id: noise.id,
            type: 'plot',
            visible: true,
            metadata: { name: 'Red Cosine' },
            data: noise
        });

        // Initial Limits
        ax.limits.xmin.set(0);
        ax.limits.xmax.set(10);
        ax.limits.ymin.set(-1.5);
        ax.limits.ymax.set(1.5);
    }

    private async setupAnnotations(ax: Axis, container: HTMLElement): Promise<AnnotationManager> {
        const mgr = new AnnotationManager(ax, container);
        mgr.setLayerManager(this.layerManager);

        // Add some GPU annotations
        // Band
        mgr.addBand({
            axis: 'x',
            min: 2,
            max: 4,
            color: '#00ff00',
            opacity: 0.2,
            id: 'green-zone'
        });

        // Text
        mgr.addText({
            x: 3,
            y: 0,
            text: 'GPU Text Label',
            color: '#ffffff',
            fontSize: '16px',
            id: 'text-label'
        });

        return mgr;
    }

    dispose() {
        this.layerManager.dispose();
        // Figure dispose?
    }
}

export function launchLayerDemo() {
    // Create full screen container
    const container = document.createElement('div');
    container.id = 'layer-demo-root';
    Object.assign(container.style, {
        position: 'fixed',
        top: '0', left: '0', width: '100vw', height: '100vh',
        background: '#fff', zIndex: 10000
    });
    document.body.appendChild(container);

    // Close button
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close Demo';
    Object.assign(closeBtn.style, {
        position: 'absolute', top: '10px', right: '10px', zIndex: 10001
    });
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
    container.appendChild(closeBtn);

    const demo = new LayerDemo({ container });
}
