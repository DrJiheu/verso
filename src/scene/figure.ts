import type { Compilable, CompileContext, DrawPacket } from '../renderer/draw_packet';
import { type AxisAnnotations } from '../ui/annotations';
import { initWebGPU } from '../core/gpu';
import { Renderer, DirtyLevel } from '../core/renderer';
import { getMsaaCount, resolveDevicePixelRatio } from '../core/config';
import { Axis, INSET_SORT_BOOST } from './axis';
import { SceneCompiler } from './scene_compiler';
import { LayerManager, type LayerItem } from './layer_manager';
import { GPUAxisLabels } from '../text/gpu-labels';
import { type Disposable } from '../core/disposable';
import { FontManager } from '../text/font_manager';
import { HarfBuzzShaper } from '../text/harfbuzz_shaper';
import { MsdfTextRenderer } from '../text/msdf_text_renderer';
import { MsdfTextCompiler } from '../text/msdf_text_compiler';
import type { TextRenderer } from '../text/types';
import { AnnotationTool } from '../interaction/annotation_tool';
import { Observable, batch } from '../reactive/observable';
import { type Annotation } from './annotation_model';
import { getGlobalTheme, onGlobalThemeChange } from '../core/theme';
import { AnimationController } from '../core/animation';
import type { AnnotationShape } from '../ui/annotation_shape_compiler';
import type { DeviceRecoveryCoordinator } from '../core/device_recovery';

class AxisAnnotationWrapper implements Compilable {
    public id: string;
    private labels: GPUAxisLabels;

    private axis: Axis;
    private compiler: SceneCompiler;
    private lastShapeKey: string | null = null;
    private lastShapeCtxKey: string | null = null;
    private lastShapePackets: DrawPacket[] = [];
    private lastShapePacketsById = new Map<string, DrawPacket[]>();
    private lastShapeSignaturesById = new Map<string, string>();
    private lastShapeOrder: string[] = [];
    private lastTextKey: string | null = null;
    private lastTextCtxKey: string | null = null;
    private lastTextPackets: DrawPacket[] = [];
    private lastTextFrameId = -1;
    private lastAxisEntries: import('../text/types').TextEntry[] | null = null;
    private lastAxisCtxKey: string | null = null;
    private lastAxisFrameId = -1;
    private lastAxisPackets: DrawPacket[] = [];

    constructor(axis: Axis, compiler: SceneCompiler) {
        this.axis = axis;
        this.compiler = compiler;
        this.id = `annot-${axis.id}`;
        this.labels = new GPUAxisLabels(axis);
    }

    private shapeSignature(shape: AnnotationShape): string {
        return JSON.stringify(shape);
    }

    private destroyPacketResources(packets: DrawPacket[]): void {
        const destroyed = new Set<GPUBuffer>();
        for (const packet of packets) {
            if (!packet.ownedBuffers || packet.ownedBuffers.length === 0) continue;
            for (const buffer of packet.ownedBuffers) {
                if (!buffer || destroyed.has(buffer)) continue;
                destroyed.add(buffer);
                try {
                    buffer.destroy();
                } catch {
                    // Best effort cleanup for evicted packet resources.
                }
            }
        }
    }

    private resetShapePacketCaches(destroyResources: boolean): void {
        if (destroyResources && this.lastShapePackets.length > 0) {
            this.destroyPacketResources(this.lastShapePackets);
        }
        this.lastShapePackets = [];
        this.lastShapePacketsById.clear();
        this.lastShapeSignaturesById.clear();
        this.lastShapeOrder = [];
    }

    private flattenShapePackets(order: string[], packetsById: Map<string, DrawPacket[]>): DrawPacket[] {
        const out: DrawPacket[] = [];
        for (const id of order) {
            const shapePackets = packetsById.get(id);
            if (!shapePackets || shapePackets.length === 0) continue;
            out.push(...shapePackets);
        }
        return out;
    }

    private compileShapesIndividually(
        shapes: AnnotationShape[],
        ctx: CompileContext,
        plotArea: { x: number; y: number; width: number; height: number },
        limits: {
            xmin: number;
            xmax: number;
            ymin: number;
            ymax: number;
            xScale: 'linear' | 'log' | 'symlog';
            yScale: 'linear' | 'log' | 'symlog';
            xLinearThresh: number;
            yLinearThresh: number;
        }
    ): DrawPacket[] {
        this.resetShapePacketCaches(true);

        for (const shape of shapes) {
            const packets = this.compiler.shapeCompiler.compile([shape], ctx, plotArea, limits);
            this.lastShapePacketsById.set(shape.id, packets);
            this.lastShapeSignaturesById.set(shape.id, this.shapeSignature(shape));
            this.lastShapeOrder.push(shape.id);
        }

        this.lastShapePackets = this.flattenShapePackets(this.lastShapeOrder, this.lastShapePacketsById);
        return this.lastShapePackets;
    }

    private compileShapesIncremental(
        shapes: AnnotationShape[],
        ctx: CompileContext,
        plotArea: { x: number; y: number; width: number; height: number },
        limits: {
            xmin: number;
            xmax: number;
            ymin: number;
            ymax: number;
            xScale: 'linear' | 'log' | 'symlog';
            yScale: 'linear' | 'log' | 'symlog';
            xLinearThresh: number;
            yLinearThresh: number;
        }
    ): DrawPacket[] {
        const nextPacketsById = new Map<string, DrawPacket[]>();
        const nextSignaturesById = new Map<string, string>();
        const nextOrder: string[] = [];

        for (const shape of shapes) {
            const id = shape.id;
            const sig = this.shapeSignature(shape);
            nextOrder.push(id);
            nextSignaturesById.set(id, sig);

            const prevSig = this.lastShapeSignaturesById.get(id);
            const prevPackets = this.lastShapePacketsById.get(id);
            if (prevSig === sig && prevPackets) {
                nextPacketsById.set(id, prevPackets);
                continue;
            }

            if (prevPackets) {
                this.destroyPacketResources(prevPackets);
            }
            const packets = this.compiler.shapeCompiler.compile([shape], ctx, plotArea, limits);
            nextPacketsById.set(id, packets);
        }

        for (const [prevId, prevPackets] of this.lastShapePacketsById.entries()) {
            if (!nextPacketsById.has(prevId)) {
                this.destroyPacketResources(prevPackets);
            }
        }

        this.lastShapePacketsById = nextPacketsById;
        this.lastShapeSignaturesById = nextSignaturesById;
        this.lastShapeOrder = nextOrder;
        this.lastShapePackets = this.flattenShapePackets(nextOrder, nextPacketsById);
        return this.lastShapePackets;
    }

    compile(ctx: CompileContext): DrawPacket[] {
        const packets: DrawPacket[] = [];
        if (this.axis.isDisposed?.() || this.axis.figure?.isDisposed?.()) return packets;
        const annotMgr = this.axis.annotations;
        const layerManager = annotMgr?.layerManager;
        const insetSortBoost = this.axis.parentAxis ? INSET_SORT_BOOST : 0;
        const applySortKey = (ps: DrawPacket[], defaultLayerId: string) => {
            const fallbackBaseOrders: Record<string, number> = {
                background: 0,
                grid: 50,
                data: 100,
                annotations: 200,
                text: 300,
                overlay: 400
            };
            for (const p of ps) {
                if (layerManager) {
                    let key = 0;
                    if (p.id) {
                        key = layerManager.getSortKey(p.id);
                    }

                    // If key is 0 (not found or background), and we are not expecting background,
                    // fallback to the default layer for this packet type.
                    // This handles unregistered items (like drag ghosts) correctly.
                    if (key === 0 && defaultLayerId !== 'background') {
                        key = layerManager.getSortKeyForLayer(defaultLayerId);
                        const internalOrder = p.sortKey || 0;
                        key += (internalOrder % 1000);
                    }

                    p.sortKey = key + insetSortBoost;
                } else {
                    const base = fallbackBaseOrders[defaultLayerId] ?? 300;
                    const internalOrder = p.sortKey || 0;
                    p.sortKey = base * 1000 + (internalOrder % 1000) + insetSortBoost;
                }
            }
        };

        const canvas = this.axis.figure?.canvas;
        const cssW = canvas?.clientWidth || canvas?.width || 0;
        const dpr = cssW > 0 ? (canvas!.width / cssW) : resolveDevicePixelRatio();
        let annotationTextCount = 0;

        if (annotMgr) {
            // 1. Shapes (Individual packets now)
            const shapes = annotMgr.toGpuShapes(dpr) as AnnotationShape[];
            if (shapes.length > 0) {
                const ax = this.axis;
                const w = ctx.width;
                const h = ctx.height;
                const vp = ax.viewport;
                const m = ax.margins;

                const plotArea = {
                    x: w * vp.x + m.left * dpr,
                    y: h * vp.y + m.top * dpr,
                    width: w * vp.w - (m.left + m.right) * dpr,
                    height: h * vp.h - (m.top + m.bottom) * dpr
                };

                const limits = {
                    xmin: ax.limits.xmin.get(),
                    xmax: ax.limits.xmax.get(),
                    ymin: ax.limits.ymin.get(),
                    ymax: ax.limits.ymax.get(),
                    xScale: ax.xScale,
                    yScale: ax.yScale,
                    xLinearThresh: ax.xLinearThresh,
                    yLinearThresh: ax.yLinearThresh
                };

                const keyNum = (v: number) => Math.round(v * 1e6);
                const shapeCtxKey = [
                    ctx.width,
                    ctx.height,
                    ctx.sampleCount,
                    keyNum(plotArea.x),
                    keyNum(plotArea.y),
                    keyNum(plotArea.width),
                    keyNum(plotArea.height),
                    keyNum(limits.xmin),
                    keyNum(limits.xmax),
                    keyNum(limits.ymin),
                    keyNum(limits.ymax),
                    limits.xScale,
                    limits.yScale,
                    keyNum(limits.xLinearThresh),
                    keyNum(limits.yLinearThresh)
                ].join('|');

                const shapeKey = annotMgr.getShapeCacheKey() ?? '';
                let shapePackets: DrawPacket[] = [];
                if (shapeKey === this.lastShapeKey && shapeCtxKey === this.lastShapeCtxKey) {
                    shapePackets = this.lastShapePackets;
                } else {
                    const hasBatchGroups = shapes.some((shape) => {
                        const group = (shape as { batchGroup?: string }).batchGroup;
                        return typeof group === 'string' && group.length > 0;
                    });
                    const canIncremental = !hasBatchGroups && this.lastShapeCtxKey === shapeCtxKey && this.lastShapePacketsById.size > 0;

                    if (canIncremental) {
                        shapePackets = this.compileShapesIncremental(shapes, ctx, plotArea, limits);
                    } else if (!hasBatchGroups) {
                        shapePackets = this.compileShapesIndividually(shapes, ctx, plotArea, limits);
                    } else {
                        this.resetShapePacketCaches(true);
                        shapePackets = this.compiler.shapeCompiler.compile(shapes, ctx, plotArea, limits);
                        this.lastShapePackets = shapePackets;
                    }

                    this.lastShapeKey = shapeKey;
                    this.lastShapeCtxKey = shapeCtxKey;
                }

                applySortKey(shapePackets, 'annotations');
                packets.push(...shapePackets);
            } else {
                this.resetShapePacketCaches(true);
                this.lastShapeKey = annotMgr.getShapeCacheKey();
                this.lastShapeCtxKey = null;
            }

            // 2. Text (Individual packets for annotations to support interleaving)
            const textEntries = annotMgr.toGpuTextEntries(ctx.width, ctx.height, dpr);
            annotationTextCount = textEntries.length;
            const textKey = annotMgr.getTextCacheKey() ?? '';
            const textCtxKey = `${ctx.width}|${ctx.height}|${ctx.sampleCount}|${dpr}`;
            if (textEntries.length > 0) {
                let annotationPackets: DrawPacket[] = [];
                if (textKey === this.lastTextKey && textCtxKey === this.lastTextCtxKey && this.lastTextFrameId === ctx.frameId) {
                    annotationPackets = this.lastTextPackets;
                } else {
                    for (const entry of textEntries) {
                        const entryPackets = this.compiler.textCompiler.compile([entry], ctx);
                        for (const p of entryPackets) {
                            p.id = entry.id;
                        }
                        annotationPackets.push(...entryPackets);
                    }
                    this.lastTextKey = textKey;
                    this.lastTextCtxKey = textCtxKey;
                    this.lastTextPackets = annotationPackets;
                    this.lastTextFrameId = ctx.frameId;
                }

                applySortKey(annotationPackets, 'text');
                // Ensure text renders ON TOP of its background (which shares the same base SortKey)
                for (const p of annotationPackets) {
                    if (p.sortKey) p.sortKey += 1;
                }
                packets.push(...annotationPackets);
            } else {
                this.lastTextKey = textKey;
                this.lastTextCtxKey = null;
                this.lastTextPackets = [];
            }
        } else {
            this.resetShapePacketCaches(true);
            this.lastShapeKey = null;
            this.lastShapeCtxKey = null;
            this.lastTextKey = null;
            this.lastTextCtxKey = null;
            this.lastTextPackets = [];
        }

        // Add Axis Labels (batched in 'text' layer)
        const axisEntries = this.labels.getTextEntries(ctx.width, ctx.height, dpr);
        if (axisEntries.length > 0) {
            const axisCtxKey = `${ctx.width}|${ctx.height}|${ctx.sampleCount}|${dpr}`;
            const canReuseAxisPackets = annotationTextCount === 0;
            let axisPackets: DrawPacket[] = [];
            // MSDF text packets hold frame-local vertex buffers. Reuse is only safe
            // within the same frame; cross-frame reuse can reference stale/overwritten
            // buffers and cause transient missing labels.
            if (
                canReuseAxisPackets
                && axisEntries === this.lastAxisEntries
                && axisCtxKey === this.lastAxisCtxKey
                && this.lastAxisFrameId === ctx.frameId
            ) {
                axisPackets = this.lastAxisPackets;
            } else {
                axisPackets = this.compiler.textCompiler.compile(axisEntries, ctx);
                this.lastAxisEntries = axisEntries;
                this.lastAxisCtxKey = axisCtxKey;
                this.lastAxisFrameId = ctx.frameId;
                this.lastAxisPackets = axisPackets;
            }
            // Axis labels should render above axis borders/ticks (overlay visuals).
            applySortKey(axisPackets, 'overlay');
            for (const p of axisPackets) {
                p.sortKey += 2;
            }
            packets.push(...axisPackets);
        } else {
            this.lastAxisEntries = axisEntries;
            this.lastAxisCtxKey = null;
            this.lastAxisFrameId = -1;
            this.lastAxisPackets = [];
        }

        return packets;
    }

    dispose() {
        this.resetShapePacketCaches(true);
        this.lastTextPackets = [];
        this.lastAxisPackets = [];
        this.lastTextKey = null;
        this.lastTextCtxKey = null;
        this.lastAxisCtxKey = null;
        this.lastAxisFrameId = -1;
    }
}

export class Figure implements Disposable {
    readonly canvas: HTMLCanvasElement;
    public renderer!: Renderer;
    public axes: Axis[] = [];
    public sceneCompiler: SceneCompiler;
    public textRenderer!: TextRenderer; // Exposed for layout
    public interaction: any;
    public toolbar: { dispose(): void } | null = null;
    public animation!: AnimationController;
    private fontManager!: FontManager;
    private shaper!: HarfBuzzShaper;
    private wrappers: Map<Axis, AxisAnnotationWrapper> = new Map();
    private layerSyncUnsubs: Map<Axis, () => void> = new Map();

    public annotationTool!: AnnotationTool;
    public annotations: Observable<Annotation[]> = new Observable<Annotation[]>([]);

    private readyPromise: Promise<void>;
    private resizeObserver: ResizeObserver;

    private disposed = false;
    private globalThemeApplied = false;
    private globalThemeUnsub: (() => void) | null = null;
    public recovery: DeviceRecoveryCoordinator | null = null;

    constructor(containerId: string) {
        this.sceneCompiler = new SceneCompiler();

        // Look up canvas or container
        let container = document.getElementById(containerId);
        if (!container) throw new Error(`Container ${containerId} not found`);

        if (container instanceof HTMLCanvasElement) {
            this.canvas = container;
        } else {
            const c = container.querySelector('canvas');
            if (c) this.canvas = c;
            else throw new Error("No canvas found in container");
        }

        this.readyPromise = this.init();

        // Resize observer
        this.resizeObserver = new ResizeObserver(() => {
            this.resize();
        });
        this.resizeObserver.observe(this.canvas.parentElement!);
    }

    async init() {
        const state = await initWebGPU(this.canvas);
        this.recovery = state.recovery;
        this.renderer = new Renderer(state);
        this.animation = new AnimationController({
            requestRender: () => this.requestRender(),
            captureFrame: () => this.renderer.captureFrame()
        });
        // Initialize Text System
        this.fontManager = new FontManager(state.device);
        this.shaper = new HarfBuzzShaper();
        await this.shaper.init();

        this.fontManager.setShaper(this.shaper);
        await this.fontManager.load('inter-regular'); // Preload default
        const optionalFaces: Array<{
            faceId: string;
            registrations: Array<{
                family: string;
                variant: 'regular' | 'bold' | 'italic' | 'boldItalic';
            }>;
        }> = [
                {
                    faceId: 'inter-bold',
                    registrations: [
                        { family: 'inter', variant: 'bold' },
                        { family: 'sans-serif', variant: 'bold' }
                    ]
                },
                {
                    faceId: 'inter-italic',
                    registrations: [
                        { family: 'inter', variant: 'italic' },
                        { family: 'sans-serif', variant: 'italic' }
                    ]
                },
                {
                    faceId: 'inter-bold-italic',
                    registrations: [
                        { family: 'inter', variant: 'boldItalic' },
                        { family: 'sans-serif', variant: 'boldItalic' }
                    ]
                },
                {
                    faceId: 'roboto-regular',
                    registrations: [
                        { family: 'roboto', variant: 'regular' },
                        { family: 'Roboto', variant: 'regular' }
                    ]
                }
            ];
        for (const face of optionalFaces) {
            const loaded = await this.fontManager.tryLoad(face.faceId);
            if (loaded) {
                for (const reg of face.registrations) {
                    this.fontManager.registerFaceVariant(reg.family, reg.variant, face.faceId);
                }
            }
        }
        this.fontManager.setFallbackChain(['inter-regular']);
        this.fontManager.setDefaultFace('inter-regular');

        this.textRenderer = new MsdfTextRenderer(state.device, this.fontManager, this.shaper);
        this.sceneCompiler.setMsdfRenderer(this.textRenderer);

        const msdfCompiler = new MsdfTextCompiler(this.fontManager, this.shaper);
        this.sceneCompiler.setTextCompiler(msdfCompiler);
        this.sceneCompiler.setDevice(state.device, getMsaaCount());

        // Initialize Annotation Tool
        this.annotationTool = new AnnotationTool(this.annotations);

        // Connect axes to renderer
        this.updateRenderList();
        this.resize();
        this.applyGlobalTheme();
        this.subscribeGlobalTheme();
    }

    // Helper to trigger frames from external sources
    public requestRender() {
        if (this.renderer) {
            this.renderer.requestRender(DirtyLevel.All);
        }
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        this.globalThemeUnsub?.();
        this.globalThemeUnsub = null;

        this.resizeObserver.disconnect();

        if (this.toolbar) {
            this.toolbar.dispose();
            this.toolbar = null;
        }
        if (this.interaction && typeof this.interaction.dispose === 'function') {
            this.interaction.dispose();
        }
        this.interaction = undefined;
        if (this.annotationTool && typeof this.annotationTool.dispose === 'function') {
            this.annotationTool.dispose();
        }
        this.annotations.dispose();
        this.animation?.stop();

        // Stop rendering first to avoid using resources after destroy
        this.renderer?.dispose();
        for (const unsub of this.layerSyncUnsubs.values()) {
            unsub();
        }
        this.layerSyncUnsubs.clear();

        // Clean up wrappers and axes
        this.wrappers.forEach(w => w.dispose());
        this.wrappers.clear();
        this.axes.forEach(ax => ax.dispose());
        this.axes = [];

        // Clean up compiler
        this.sceneCompiler.dispose();

        this.textRenderer?.dispose?.();
        this.fontManager?.dispose();
        this.shaper?.dispose();
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    resize() {
        if (!this.renderer) return;
        const p = this.canvas.parentElement;
        if (p) {
            const dpr = resolveDevicePixelRatio();
            const style = window.getComputedStyle(p);
            const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
            const padY = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
            const cssWidth = Math.max(1, p.clientWidth - padX);
            const cssHeight = Math.max(1, p.clientHeight - padY);
            this.canvas.width = cssWidth * dpr;
            this.canvas.height = cssHeight * dpr;
            // Explicitly set style width/height to prevent browser resampling
            this.canvas.style.width = `${cssWidth}px`;
            this.canvas.style.height = `${cssHeight}px`;
            this.renderer.requestRender(DirtyLevel.Layout);
        }
    }

    addAxis(axis: Axis) {
        axis.figure = this;
        this.axes.push(axis);

        if (this.globalThemeApplied) {
            const theme = getGlobalTheme();
            if (theme && Object.keys(theme).length > 0) {
                axis.setOpts({ theme });
            }
        }

        // Create wrapper
        const wrapper = new AxisAnnotationWrapper(axis, this.sceneCompiler);
        this.wrappers.set(axis, wrapper);

        this.updateRenderList();

        // Trigger render when axis requests it
        axis.onRequestRender = () => {
            if (this.renderer) this.renderer.requestRender(DirtyLevel.All);
        };

        axis.onAnnotationsChange = (ann: AxisAnnotations | undefined) => {
            this.bindLayerManager(axis, ann?.layerManager);
        };

        this.bindLayerManager(axis, axis.annotations?.layerManager);
    }

    public applyGlobalTheme(): void {
        const theme = getGlobalTheme();
        if (!theme || Object.keys(theme).length === 0) return;
        for (const ax of this.axes) {
            ax.setOpts({ theme });
        }
        this.applyTypography(theme);
        this.globalThemeApplied = true;
    }

    private subscribeGlobalTheme(): void {
        if (this.globalThemeUnsub) return;
        this.globalThemeUnsub = onGlobalThemeChange(() => {
            this.applyGlobalTheme();
            this.requestRender();
        });
    }

    private applyTypography(theme: Partial<import('../core/theme').AxisTheme>): void {
        const typography = (theme as any)?.typography;
        if (!typography || !this.fontManager) return;
        const fallbacks = Array.isArray(typography.fontFallbacks) ? typography.fontFallbacks : [];
        if (fallbacks.length > 0) {
            this.fontManager.setFallbackChain(fallbacks);
            this.fontManager.setDefaultFace(fallbacks[0]);
            for (const face of fallbacks) {
                void this.fontManager.load(face);
            }
        }
    }

    /**
     * Link axis limits across multiple axes.
     * Returns a disposer to remove the link.
     */
    public linkAxes(axes: Axis[], opts: { x?: boolean; y?: boolean } = {}): () => void {
        const linkX = opts.x ?? true;
        const linkY = opts.y ?? true;
        let syncing = false;
        const unsubs: Array<() => void> = [];

        const syncFrom = (source: Axis) => {
            if (syncing) return;
            syncing = true;
            try {
                const xmin = source.limits.xmin.get();
                const xmax = source.limits.xmax.get();
                const ymin = source.limits.ymin.get();
                const ymax = source.limits.ymax.get();
                batch(() => {
                    for (const ax of axes) {
                        if (ax === source) continue;
                        if (linkX) {
                            ax.limits.xmin.set(xmin);
                            ax.limits.xmax.set(xmax);
                        }
                        if (linkY) {
                            ax.limits.ymin.set(ymin);
                            ax.limits.ymax.set(ymax);
                        }
                    }
                });
            } finally {
                syncing = false;
            }
        };

        for (const ax of axes) {
            if (linkX) {
                unsubs.push(ax.limits.xmin.subscribe(() => syncFrom(ax)));
                unsubs.push(ax.limits.xmax.subscribe(() => syncFrom(ax)));
            }
            if (linkY) {
                unsubs.push(ax.limits.ymin.subscribe(() => syncFrom(ax)));
                unsubs.push(ax.limits.ymax.subscribe(() => syncFrom(ax)));
            }
        }

        return () => {
            unsubs.forEach(u => u());
        };
    }

    public linkX(axes: Axis[]): () => void {
        return this.linkAxes(axes, { x: true, y: false });
    }

    public linkY(axes: Axis[]): () => void {
        return this.linkAxes(axes, { x: false, y: true });
    }

    private syncLayers(axis: Axis, lm: LayerManager) {
        const items = lm.getOrderedItems();
        const plotIds = items.filter((i: LayerItem) => i.type === 'plot').map((i: LayerItem) => i.id);
        const annotIds = items.filter((i: LayerItem) => i.type === 'annotation' || i.type === 'shape' || i.type === 'text').map((i: LayerItem) => i.id);

        axis.setPlotsOrder(plotIds);
        if (axis.annotations) {
            axis.annotations.setOrder(annotIds);
        }
    }

    private bindLayerManager(axis: Axis, lm?: LayerManager | null): void {
        this.unbindLayerManager(axis);
        if (!lm) return;

        const unsub = lm.onChange.subscribe(() => {
            if (this.disposed || axis.isDisposed?.()) return;
            this.syncLayers(axis, lm);
            this.requestRender();
        });
        this.layerSyncUnsubs.set(axis, unsub);
        this.syncLayers(axis, lm);
    }

    private unbindLayerManager(axis: Axis): void {
        const unsub = this.layerSyncUnsubs.get(axis);
        if (!unsub) return;
        unsub();
        this.layerSyncUnsubs.delete(axis);
    }

    removeAxis(axis: Axis) {
        const idx = this.axes.indexOf(axis);
        if (idx !== -1) {
            this.axes.splice(idx, 1);
            this.unbindLayerManager(axis);
            const wrapper = this.wrappers.get(axis);
            wrapper?.dispose();
            this.wrappers.delete(axis);
            this.updateRenderList();
            this.requestRender();
        }
    }

    private updateRenderList() {
        if (!this.renderer) return;
        const list: (any)[] = [];
        for (const ax of this.axes) {
            list.push(ax);
            const w = this.wrappers.get(ax);
            if (w) list.push(w);
        }
        this.renderer.setRenderList(list);
    }

    async ready() {
        return this.readyPromise;
    }
}
