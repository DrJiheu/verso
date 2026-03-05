/**
 * SceneCompiler - Traverses the scene graph and produces DrawPackets
 * 
 * The SceneCompiler is the bridge between the model layer (SceneNode tree)
 * and the render layer (DrawPacket submission). It:
 * 
 * 1. Traverses visible nodes in z-order
 * 2. Computes effective clip rects
 * 3. Calls PlotCompilers to produce DrawPackets
 * 4. Organizes packets into a RenderPlan
 */

import { SceneNode, type Rect, intersectRects } from './scene_node';
import { AxisModel } from './axis_model';
import { AnnotationShapeCompiler } from '../ui/annotation_shape_compiler';
import {
    type DrawPacket,
    type CompileContext,
    type RenderPlan,
    createRenderPlan,
    addPacketToPlan,
    sortRenderPlan
} from '../renderer/draw_packet';
import { type PlotModel } from '../plots/models/plot_model';
import { TextCompiler } from '../text/text_compiler';
import type { TextEntry } from '../text/types';
import { GPUAxisLabels } from '../text/gpu-labels';
import type { Axis } from './axis';
import { LayerManager } from './layer_manager';
import { createLogger } from '../core/log';
import { LEGACY_MODEL_COMPILER_ENABLED } from '../core/architecture';

const log = createLogger('SceneCompiler');

// === Types ===

/**
 * Registry of plot compilers keyed by plot kind
 */
export type PlotCompilerRegistry = Map<string, PlotCompiler>;

/**
 * Context passed to plot compilers
 */
export interface PlotCompileContext extends CompileContext {
    /** The axis model for transforms */
    axisModel?: AxisModel;

    /** Scissor rect for the plot area */
    scissor?: Rect;

    /** Base z-index for this plot */
    baseZIndex: number;
}

/**
 * Interface for plot compilers
 */
export interface PlotCompiler {
    /** The kind of plot this compiler handles */
    kind: string;

    /** 
     * Compile a plot model into DrawPackets.
     * The compiler maintains its own GPU resource cache.
     */
    compile(model: PlotModel<any, any>, ctx: PlotCompileContext): DrawPacket[];

    /**
     * Optional: Invalidate cached resources for a specific model
     */
    invalidate?(modelId: string): void;

    /**
     * Optional: Dispose all resources
     */
    dispose?(): void;
}

interface TextCompilerLike {
    initialize(device: GPUDevice, sampleCount?: number): void;
    compile(entries: TextEntry[], ctx: CompileContext): DrawPacket[];
    dispose(): void;
}

// === SceneCompiler Class ===

import { AnnotationCompiler } from './annotation_compiler';
import { ShapeRenderer } from '../renderer/shape_renderer';

export class SceneCompiler {
    private compilers: PlotCompilerRegistry = new Map();
    private _textCompiler: TextCompilerLike;
    private _annotationCompiler: AnnotationCompiler; // New
    private _shapeCompiler: AnnotationShapeCompiler; // Legacy? Or same?
    private axisLabelsMap: Map<string, GPUAxisLabels> = new Map();
    private _layerManager: LayerManager;
    private warnedLegacyPlotCompilerDisabled = false;

    constructor() {
        this._textCompiler = new TextCompiler();
        this._annotationCompiler = new AnnotationCompiler();
        this._shapeCompiler = new AnnotationShapeCompiler();
        this._layerManager = new LayerManager();
    }

    /**
     * Initialize GPU resources for all sub-compilers
     */
    setDevice(device: GPUDevice, sampleCount: number = 1): void {
        this._textCompiler.initialize(device, sampleCount);
        this._shapeCompiler.initialize(device, sampleCount);

        // Initialize Annotation Compiler
        new ShapeRenderer(device);
        // Note: We need MsdfTextRenderer here. 
        // Ideally passed in or created. For now, passing null/stub or we need to refactor
        // how MsdfTextRenderer is shared.
        // The Figure created MsdfTextRenderer. We might Set it here?
    }

    setMsdfRenderer(renderer: any) {
        this._annotationCompiler.initialize(renderer, null);
    }

    setTextCompiler(compiler: TextCompilerLike): void {
        if (this._textCompiler !== compiler) {
            this._textCompiler.dispose();
        }
        this._textCompiler = compiler;
    }

    get textCompiler(): TextCompilerLike {
        return this._textCompiler;
    }

    get shapeCompiler(): AnnotationShapeCompiler {
        return this._shapeCompiler;
    }

    /**
     * Get the layer manager for external layer manipulation
     */
    get layerManager(): LayerManager {
        return this._layerManager;
    }

    /**
     * Register a plot compiler
     */
    registerCompiler(compiler: PlotCompiler): void {
        if (!LEGACY_MODEL_COMPILER_ENABLED) {
            throw new Error(
                `registerCompiler("${compiler.kind}") is disabled. `
                + 'Canonical runtime path is draw-packet Compilable plots.'
            );
        }
        this.compilers.set(compiler.kind, compiler);
    }

    /**
     * Get a registered compiler by kind
     */
    getCompiler(kind: string): PlotCompiler | undefined {
        if (!LEGACY_MODEL_COMPILER_ENABLED) return undefined;
        return this.compilers.get(kind);
    }

    /**
     * Compile the entire scene into a RenderPlan
     */
    compile(root: SceneNode, ctx: CompileContext): RenderPlan {
        const plan = createRenderPlan();

        // Collect all text entries from axis labels
        const allTextEntries: TextEntry[] = [];

        this.compileNode(root, ctx, plan, null, 0, allTextEntries);

        // Compile all text entries into DrawPackets
        if (allTextEntries.length > 0) {
            const textPackets = this._textCompiler.compile(allTextEntries, ctx);
            for (const packet of textPackets) {
                addPacketToPlan(plan, packet);
            }
        }

        sortRenderPlan(plan);
        return plan;
    }

    /**
     * Compile a single node and its children
     */
    private compileNode(
        node: SceneNode,
        ctx: CompileContext,
        plan: RenderPlan,
        parentClip: Rect | null,
        zBase: number,
        textEntries: TextEntry[]
    ): void {
        if (!node.visible.get()) return;

        // Compute effective clip rect
        let effectiveClip = parentClip;
        if (node.clipRect) {
            const nodeClip = node.clipRect.get();
            if (nodeClip) {
                effectiveClip = parentClip
                    ? intersectRects(parentClip, nodeClip) ?? null
                    : nodeClip;
            }
        }

        // Get node's z-index offset
        const nodeZ = zBase + node.zIndex.get();

        // Handle different node types
        switch (node.nodeType) {
            case 'axis':
                this.compileAxisNode(node, ctx, plan, effectiveClip, nodeZ, textEntries);
                break;

            case 'plot':
                this.compilePlotNode(node, ctx, plan, effectiveClip, nodeZ);
                break;

            case 'overlay':
                // Overlays go to the overlay pass
                this.compileOverlayNode(node, ctx, plan, effectiveClip, nodeZ);
                break;
        }

        // Compile children
        const sortedChildren = node.getSortedChildren();
        for (let i = 0; i < sortedChildren.length; i++) {
            const child = sortedChildren[i];
            // Space out z-indices to allow for sub-ordering
            const childZ = nodeZ + (i + 1) * 0.001;
            this.compileNode(child, ctx, plan, effectiveClip, childZ, textEntries);
        }
    }

    /**
     * Compile an axis node - handles grid, borders, labels
     */
    private compileAxisNode(
        node: SceneNode,
        ctx: CompileContext,
        _plan: RenderPlan,
        _clip: Rect | null,
        _zBase: number,
        textEntries: TextEntry[]
    ): void {
        // Get AxisModel from node userData
        const axisModel = node.userData.axisModel as AxisModel | undefined;
        if (!axisModel) return;

        // Store axis model for child plots to use
        node.userData._compileContext = { axisModel };

        // Get or create GPUAxisLabels for this axis
        const axisId = axisModel.id;
        let gpuLabels = this.axisLabelsMap.get(axisId);
        if (!gpuLabels) {
            // Need the actual Axis object to create GPUAxisLabels
            // For now, we'll check if it's stored in userData
            const axis = node.userData.axis as Axis | undefined;
            if (axis) {
                gpuLabels = new GPUAxisLabels(axis);
                this.axisLabelsMap.set(axisId, gpuLabels);
            }
        }

        // Generate axis label text entries
        if (gpuLabels) {
            const axisTextEntries = gpuLabels.getTextEntries(ctx.width, ctx.height);
            textEntries.push(...axisTextEntries);
        }
    }

    /**
     * Compile a plot node using the appropriate PlotCompiler
     */
    private compilePlotNode(
        node: SceneNode,
        ctx: CompileContext,
        plan: RenderPlan,
        clip: Rect | null,
        zBase: number
    ): void {
        if (!LEGACY_MODEL_COMPILER_ENABLED) {
            if (!this.warnedLegacyPlotCompilerDisabled) {
                this.warnedLegacyPlotCompilerDisabled = true;
                log.warn(
                    'SceneCompiler plot-model path is disabled. '
                    + 'Use Axis/plot Compilable objects on renderer render list.'
                );
            }
            return;
        }

        // Get plot model from node userData
        const plotModel = node.userData.plotModel as PlotModel<any, any> | undefined;
        if (!plotModel) return;

        // Skip invisible plots
        if (!plotModel.visible.get()) return;

        // Get compiler for this plot type
        const compiler = this.compilers.get(plotModel.kind);
        if (!compiler) {
            log.warn(`No compiler registered for plot kind: ${plotModel.kind}`);
            return;
        }

        // Find parent axis model
        let axisModel: AxisModel | undefined;
        let parent = node.parent;
        while (parent) {
            const ctx = parent.userData._compileContext as { axisModel?: AxisModel } | undefined;
            if (ctx?.axisModel) {
                axisModel = ctx.axisModel;
                break;
            }
            parent = parent.parent;
        }

        // Build compile context for plot
        const plotCtx: PlotCompileContext = {
            ...ctx,
            axisModel,
            scissor: clip ?? undefined,
            baseZIndex: zBase + plotModel.zIndex.get()
        };

        // Compile the plot
        const packets = compiler.compile(plotModel, plotCtx);

        // Add packets to plan
        for (const packet of packets) {
            addPacketToPlan(plan, packet);
        }
    }

    /**
     * Compile an overlay node (text, tooltips, annotations)
     */
    private compileOverlayNode(
        _node: SceneNode,
        _ctx: CompileContext,
        _plan: RenderPlan,
        _clip: Rect | null,
        _zBase: number
    ): void {
        // Overlays will be handled by specific compilers
        // For now, just traverse children
    }

    /**
     * Dispose all compilers and their resources
     */
    dispose(): void {
        for (const compiler of this.compilers.values()) {
            if (compiler.dispose) compiler.dispose();
        }
        this.compilers.clear();
        this.axisLabelsMap.clear();
        this._annotationCompiler.dispose();
        this._shapeCompiler.dispose();
        this._textCompiler.dispose();
        this._layerManager.clear();
    }
}

// === Factory Function ===

/**
 * Create a SceneCompiler with default plot compilers
 */
export function createSceneCompiler(): SceneCompiler {
    const compiler = new SceneCompiler();

    // Compilers will be registered as they're created
    // compiler.registerCompiler(linesCompiler);
    // compiler.registerCompiler(scatterCompiler);

    return compiler;
}
