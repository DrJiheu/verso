import { Axis } from '../scene/axis';
import type { AxisLabels } from './axis-labels';
import { LayerManager } from '../scene/layer_manager';
import { snapDevicePixel } from '../core/config';
import { inverseTransformValue, transformValue } from '../scene/ticks';
import { AnnotationStore } from './annotation_store';
import {
    exportAnnotationSnapshot,
    importAnnotationSnapshot,
    type AnnotationImportOptions,
    type AnnotationImportResult,
    type AnnotationSnapshotV2
} from './annotation_serialization';

class InsetPlotProxy {
    public readonly id: string;
    public readonly sourcePlotId: string;
    public readonly __insetSourcePlot: any;
    private readonly source: any;
    private readonly insetAxis: Axis;
    public parentId?: string;
    public name?: string;
    public internal?: boolean;
    public opts: any;

    constructor(
        source: any,
        insetAxis: Axis,
        id: string,
        parentId?: string
    ) {
        this.source = source;
        this.insetAxis = insetAxis;
        this.id = id;
        this.sourcePlotId = source?.id ?? id;
        this.__insetSourcePlot = source;
        this.parentId = parentId;
        this.name = source?.name;
        this.internal = source?.internal;
        this.opts = source?.opts ?? {};
    }

    setOpts(partial: any): void {
        this.opts = { ...(this.opts || {}), ...(partial || {}) };
        if (this.source?.opts && partial && typeof partial === 'object') {
            Object.assign(this.source.opts, partial);
        }
    }

    compile(ctx: any) {
        if (!this.source || typeof this.source.compile !== 'function') return [];
        const prevAxis = this.source.axis;
        this.source.axis = this.insetAxis;
        try {
            const packets = this.source.compile(ctx);
            return Array.isArray(packets) ? packets : [];
        } finally {
            this.source.axis = prevAxis;
        }
    }

    dispose(): void {
        // Proxy lifetime is tied to inset axis. Source plot is owned by parent axis.
    }

    getBounds() {
        if (typeof this.source?.getBounds !== 'function') return null;
        return this.source.getBounds();
    }
}

export type CoordRef = 'data' | 'axes' | 'figure' | 'pixel';

export interface TextAnnotationOptions {
    id?: string;
    x: number;
    y: number;
    ref?: CoordRef;
    text: string;
    color?: string;
    opacity?: number;
    interactive?: boolean;
    bgColor?: string;
    bgOpacity?: number;
    borderColor?: string;
    borderWidth?: number;
    padding?: string;
    borderRadius?: string;
    fontSize?: string;
    fontFamily?: string;
    align?: 'left' | 'center' | 'right';
    baseline?: 'top' | 'middle' | 'bottom';
    wrapWidth?: number;
    arrow?: boolean;
    layer?: string;
    boxStyle?: 'square' | 'circle' | 'larrow' | 'rarrow' | 'darrow' | 'round' | 'round4' | 'sawtooth' | 'roundtooth';
    // Visual Parameters
    rounding?: number; // For round, round4
    toothSize?: number; // For sawtooth, roundtooth
    width?: number;
    height?: number;
    rotation?: number; // Degrees
    useAnalytic?: boolean; // Enable analytic AA for supported box styles
    batchGroup?: string;
}

const generateBoxPath = (style: string, w: number, h: number, opts: Partial<TextAnnotationOptions> = {}): string => {
    // helpers
    const r = opts.rounding ?? 4; // rounding
    // const pad = 2; // extra internal pad if needed, but we usually use the container size
    // We assume w, h are the full size of the container (including padding)
    switch (style) {
        case 'circle': // Ellipse
            const rx = w / 2;
            const ry = h / 2;
            return `M ${rx},0 A ${rx},${ry} 0 1,1 ${rx},${h} A ${rx},${ry} 0 1,1 ${rx},0`;

        case 'round':
        case 'round4':
            // Clamp rounding
            const actualR = Math.min(r, w / 2, h / 2);
            return `M ${actualR},0 L ${w - actualR},0 Q ${w},0 ${w},${actualR} L ${w},${h - actualR} Q ${w},${h} ${w - actualR},${h} L ${actualR},${h} Q 0,${h} 0,${h - actualR} L 0,${actualR} Q 0,0 ${actualR},0`;

        case 'larrow':
            const lh = h / 2;
            const arrowD = Math.min(opts.toothSize ?? 15, w); // Pixels
            return `M ${arrowD},0 L ${w},0 L ${w},${h} L ${arrowD},${h} L ${arrowD},${h - lh / 3} L 0,${lh} L ${arrowD},${lh / 3} Z`;

        case 'rarrow':
            const rh = h / 2;
            const rArrowD = Math.min(opts.toothSize ?? 15, w);
            const rw = w - rArrowD;
            return `M 0,0 L ${rw},0 L ${rw},${rh / 3} L ${w},${rh} L ${rw},${h - rh / 3} L ${rw},${h} L 0,${h} Z`;

        case 'darrow': // Double arrow
            // <-->
            const dArrowD = Math.min(opts.toothSize ?? 15, w / 2);
            const dw = w - dArrowD;
            const dh = h / 2;
            return `M ${dArrowD},0 L ${dw},0 L ${dw},${dh / 3} L ${w},${dh} L ${dw},${h - dh / 3} L ${dw},${h} L ${dArrowD},${h} L ${dArrowD},${h - dh / 3} L 0,${dh} L ${dArrowD},${dh / 3} Z`;

        case 'sawtooth':
            // Jagged bottom
            const tSize = opts.toothSize ?? 5;
            let path = `M 0,0 L ${w},0 L ${w},${h - tSize}`;
            const teeth = Math.floor(w / tSize);
            for (let i = 0; i < teeth; i++) {
                path += ` L ${w - (i + 0.5) * tSize},${h}`;
                path += ` L ${w - (i + 1) * tSize},${h - tSize}`;
            }
            path += ` L 0,${h - tSize} Z`;
            return path;

        case 'roundtooth':
            // Wavy bottom
            const wSize = opts.toothSize ?? 10;
            const waves = Math.floor(w / wSize);
            let wpath = `M 0,0 L ${w},0 L ${w},${h - 5}`;
            for (let i = 0; i < waves; i++) {
                wpath += ` Q ${w - (i + 0.5) * wSize},${h} ${w - (i + 1) * wSize},${h - 5}`;
            }
            wpath += ` L 0,${h - 5} Z`;
            return wpath;

        case 'square':
        default:
            return `M 0,0 L ${w},0 L ${w},${h} L 0,${h} Z`;
    }
};

export interface BandAnnotationOptions {
    id?: string;
    axis: 'x' | 'y';
    min: number;
    max: number;
    color?: string;
    opacity?: number;
    edgeColor?: string;
    edgeWidth?: number;
    label?: string;
    labelColor?: string;
    labelFontSize?: string;
    labelAlign?: 'start' | 'center' | 'end';
    layer?: string;
    batchGroup?: string;
}

export interface BoxAnnotationOptions {
    id?: string;
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    visible?: boolean;
    color?: string;
    opacity?: number;
    edgeColor?: string;
    edgeWidth?: number;
    label?: string;
    labelColor?: string;
    labelFontSize?: string;
    labelAlign?: 'start' | 'center' | 'end';
    layer?: string;
    insetId?: string;
    batchGroup?: string;
}

export interface LineAnnotationOptions {
    id?: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color?: string;
    width?: number;
    opacity?: number;
    arrowStart?: boolean;
    arrowEnd?: boolean;
    arrowSize?: number;
    dashed?: boolean; // For future
    label?: string;
    labelColor?: string;
    labelFontSize?: string;
    labelAlign?: 'start' | 'center' | 'end';
    labelOffsetPx?: number;
    layer?: string;
    batchGroup?: string;
}

export interface CalloutAnnotationOptions {
    id?: string;
    targetX: number;
    targetY: number;
    targetRef?: CoordRef;
    textX: number;
    textY: number;
    textRef?: CoordRef;
    text: string;
    color?: string;
    fontSize?: string;
    fontFamily?: string;
    align?: 'left' | 'center' | 'right';
    baseline?: 'top' | 'middle' | 'bottom';
    wrapWidth?: number;
    opacity?: number;
    bgColor?: string;
    bgOpacity?: number;
    borderColor?: string;
    borderWidth?: number;
    padding?: string;
    borderRadius?: string;
    lineColor?: string;
    lineWidth?: number;
    lineOpacity?: number;
    arrowEnd?: boolean;
    arrowSize?: number;
    layer?: string;
    batchGroup?: string;
}

export interface PathPoint {
    x: number;
    y: number;
}

export interface PathAnnotationOptions {
    id?: string;
    points: PathPoint[];
    ref?: CoordRef;
    color?: string;
    width?: number;
    opacity?: number;
    dashed?: boolean;
    closed?: boolean;
    smooth?: boolean;
    smoothTension?: number;
    label?: string;
    labelColor?: string;
    labelFontSize?: string;
    layer?: string;
    batchGroup?: string;
}

export type TextAnnotationRecord = { type: 'text' } & TextAnnotationOptions;
export type BandAnnotationRecord = { type: 'band' } & BandAnnotationOptions;
export type BoxAnnotationRecord = { type: 'box' } & BoxAnnotationOptions;
export type LineAnnotationRecord = { type: 'line' } & LineAnnotationOptions;
export type CalloutAnnotationRecord = { type: 'callout' } & CalloutAnnotationOptions;
export type PathAnnotationRecord = { type: 'path' } & PathAnnotationOptions;
export type AnnotationRecord = TextAnnotationRecord | BandAnnotationRecord | BoxAnnotationRecord | LineAnnotationRecord | CalloutAnnotationRecord | PathAnnotationRecord;

type TextDomItem = { opts: TextAnnotationOptions, el: HTMLElement, arrowEl?: HTMLElement, isEditing?: boolean };
type BandDomItem = { opts: BandAnnotationOptions, el: HTMLElement, lLine?: HTMLElement, rLine?: HTMLElement };
type BoxDomItem = { opts: BoxAnnotationOptions, el: HTMLElement };
type LineDomItem = { opts: LineAnnotationOptions, el: HTMLElement, arrowStart?: HTMLElement, arrowEnd?: HTMLElement, handleStart?: HTMLElement, handleEnd?: HTMLElement };
type CalloutDomItem = { opts: CalloutAnnotationOptions, lineEl: HTMLElement, textEl: HTMLElement, spanEl: HTMLElement };
type PathDomItem = { opts: PathAnnotationOptions, svgEl: SVGSVGElement, pathEl: SVGPathElement };
type TextLayoutState = { needsMeasure: boolean; computedWidth: number; computedHeight: number };
type HitType = 'text' | 'band' | 'box' | 'line' | 'callout' | 'path';
type HitBounds = { type: HitType; left: number; top: number; right: number; bottom: number };

import { Interaction } from './interaction';
import type { AnnotationShape } from './annotation_shape_compiler';
import type { TextEntry } from '../text/types';


export interface AnnotationLayer {
    id: string; // 'front', 'back', or custom
    name: string;
    zIndex: number;
    el: HTMLElement;
    visible: boolean;
}

export interface AnnotationHit {
    type: 'text' | 'band' | 'box' | 'line' | 'callout' | 'path';
    id: string;
    part: string;
}

export interface AnnotationListItem {
    id: string;
    type: 'text' | 'band' | 'box' | 'line' | 'callout' | 'path';
    name: string;
}

export interface AnnotationLodPolicy {
    textThreshold: number;
    hideLineHandles: boolean;
}

export interface AnnotationPerfStats {
    textCacheHits: number;
    textCacheMisses: number;
    shapeCacheHits: number;
    shapeCacheMisses: number;
    hitQueries: number;
    hitCandidatesTotal: number;
    hitRebuilds: number;
    lastHitRebuildMs: number;
    avgHitCandidates: number;
}

export interface AxisAnnotations {
    readonly layers: AnnotationLayer[];
    readonly layerManager: LayerManager | null;
    beginBatch(): void;
    endBatch(): void;
    setInteraction(interaction: Interaction): void;
    setLayerManager(layerManager: LayerManager | null): void;
    setInteractionLod(enabled: boolean): void;
    isInteractionLod(): boolean;
    setLodPolicy(partial: Partial<AnnotationLodPolicy>): void;
    getLodPolicy(): AnnotationLodPolicy;
    getPerfStats(): AnnotationPerfStats;
    getTextCacheKey(): string | null;
    getShapeCacheKey(): string | null;
    addText(opts: TextAnnotationOptions): string;
    addBand(opts: BandAnnotationOptions): string;
    addBox(opts: BoxAnnotationOptions): string;
    addLine(opts: LineAnnotationOptions): string;
    addCallout(opts: CalloutAnnotationOptions): string;
    addPath(opts: PathAnnotationOptions): string;
    addInset(opts: { xmin: number; xmax: number; ymin: number; ymax: number }): string;
    removeAnnotation(id: string): void;
    updateText(id: string, partial: Partial<TextAnnotationOptions>): void;
    updateBand(id: string, partial: Partial<BandAnnotationOptions>): void;
    updateBox(id: string, partial: Partial<BoxAnnotationOptions>): void;
    updateLine(id: string, partial: Partial<LineAnnotationOptions>): void;
    updateCallout(id: string, partial: Partial<CalloutAnnotationOptions>): void;
    updatePath(id: string, partial: Partial<PathAnnotationOptions>): void;
    setTextCenterOverride(id: string, centerLocalPx: { x: number; y: number } | null, requestUpdate?: boolean): void;
    getInsetByAxis(axis: Axis): { id: string; axis: Axis; sourceBoxId: string; labels?: AxisLabels } | undefined;
    getInsetById(id: string): { id: string; axis: Axis; sourceBoxId: string; labels?: AxisLabels } | undefined;
    getAnnotationById(id: string): AnnotationRecord | null;
    getAnnotationsAt(px: number, py: number): AnnotationHit | null;
    getAnnotationPartAt(id: string, px: number, py: number): string;
    getAll(): AnnotationListItem[];
    getOrderedIds(): string[];
    exportSnapshot(): AnnotationSnapshotV2;
    importSnapshot(payload: unknown, options?: AnnotationImportOptions): AnnotationImportResult;
    toDomEditNodes(): HTMLElement[];
    pixelToData(px: number, py: number, rectOverride?: DOMRect): { x: number; y: number };
    pixelToCoord(px: number, py: number, ref: CoordRef, rectOverride?: DOMRect): { x: number; y: number };
    toGpuTextEntries(canvasWidth: number, canvasHeight: number, dpr?: number): TextEntry[];
    toGpuShapes(dpr?: number): AnnotationShape[];
    toTextEntries(canvasWidth: number, canvasHeight: number, dpr?: number): TextEntry[];
    toShapes(dpr?: number): AnnotationShape[];
    setOrder(ids: string[]): void;
    move(fromId: string, toId: string): void;
    startEditing(id: string): void;
    selectText(id: string): void;
    deselectText(): void;
    dispose(): void;
}

export class AnnotationManager implements AxisAnnotations {
    private axis: Axis;
    private container: HTMLElement;
    private readonly store = new AnnotationStore();

    public layers: AnnotationLayer[] = [];
    private interaction: Interaction | null = null;

    // GPU Layer Manager integration (optional)
    private _layerManager: LayerManager | null = null;
    private layerManagerUnsub: (() => void) | null = null;

    private texts: TextDomItem[] = [];
    private bands: BandDomItem[] = [];
    private boxes: BoxDomItem[] = [];
    private lines: LineDomItem[] = [];
    private callouts: CalloutDomItem[] = [];
    private paths: PathDomItem[] = [];
    private textById = new Map<string, TextDomItem>();
    private bandById = new Map<string, BandDomItem>();
    private boxById = new Map<string, BoxDomItem>();
    private lineById = new Map<string, LineDomItem>();
    private calloutById = new Map<string, CalloutDomItem>();
    private pathById = new Map<string, PathDomItem>();
    private textLayoutById = new Map<string, TextLayoutState>();
    private textCenterOverrideById = new Map<string, { x: number; y: number }>();
    // Boxes/Insets skipped for brevity in local var lists, assuming they exist
    // Boxes/Insets skipped for brevity in local var lists, assuming they exist
    private editingBoxId: string | null = null;
    private selectedTextId: string | null = null;
    private handles: HTMLElement[] = [];
    private updateDepth = 0;
    private updatePending = false;
    private disposed = false;
    private postLayoutFrame: number | null = null;
    private cachedRect: DOMRect | null = null;
    private onResizeBound: (() => void) | null = null;
    private onGlobalMouseDownBound: ((e: MouseEvent) => void) | null = null;
    private textCacheVersion = 0;
    private shapeCacheVersion = 0;
    private textCacheKey: string | null = null;
    private textCacheEntries: import('../text/types').TextEntry[] = [];
    private shapeCacheKey: string | null = null;
    private shapeCacheEntries: import('./annotation_shape_compiler').AnnotationShape[] = [];
    private interactionLod = false;
    private lodPolicy: AnnotationLodPolicy = {
        textThreshold: 80,
        hideLineHandles: true
    };
    private perfStats: AnnotationPerfStats = {
        textCacheHits: 0,
        textCacheMisses: 0,
        shapeCacheHits: 0,
        shapeCacheMisses: 0,
        hitQueries: 0,
        hitCandidatesTotal: 0,
        hitRebuilds: 0,
        lastHitRebuildMs: 0,
        avgHitCandidates: 0
    };
    private selectedLineId: string | null = null;
    private limitUnsubs: Array<() => void> = [];
    private hitIndexDirty = true;
    private hitCellSizePx = 72;
    private hitBoundsById = new Map<string, HitBounds>();
    private hitGrid = new Map<string, string[]>();

    setInteraction(interaction: Interaction) {
        this.interaction = interaction;
    }

    /**
     * Set the GPU LayerManager for sorting integration
     */
    setLayerManager(layerManager: LayerManager | null): void {
        if (this._layerManager === layerManager) return;

        if (this.layerManagerUnsub) {
            this.layerManagerUnsub();
            this.layerManagerUnsub = null;
        }
        if (this._layerManager) {
            this.unregisterAllFromLayerManager(this._layerManager);
        }

        this._layerManager = layerManager;
        if (!this._layerManager) return;

        // Sync existing annotations to LayerManager
        this.syncAllToLayerManager();

        // Listen for visibility changes to update DOM
        this.layerManagerUnsub = this._layerManager.onChange.subscribe(() => {
            this.invalidateCaches();
            this.scheduleUpdate(); // Updates DOM element visibility
        });
    }

    /**
     * Get the connected LayerManager
     */
    get layerManager(): LayerManager | null {
        return this._layerManager;
    }

    /**
     * Sync all existing annotations to the LayerManager
     */
    private syncAllToLayerManager(): void {
        if (!this._layerManager) return;

        // Register text annotations
        for (const { opts } of this.texts) {
            if (opts.id) {
                this._layerManager.addItem('text', {
                    id: opts.id,
                    type: 'text',
                    visible: true
                });
            }
        }

        // Register shape annotations (bands, boxes, lines)
        for (const { opts } of this.bands) {
            if (opts.id) {
                this._layerManager.addItem('annotations', {
                    id: opts.id,
                    type: 'shape',
                    visible: true
                });
            }
        }

        for (const { opts } of this.boxes) {
            if (opts.id) {
                this._layerManager.addItem('annotations', {
                    id: opts.id,
                    type: 'shape',
                    visible: opts.visible !== false
                });
            }
        }

        for (const { opts } of this.lines) {
            if (opts.id) {
                this._layerManager.addItem('annotations', {
                    id: opts.id,
                    type: 'shape',
                    visible: true
                });
            }
        }

        for (const { opts } of this.callouts) {
            if (opts.id) {
                this._layerManager.addItem('annotations', {
                    id: opts.id,
                    type: 'shape',
                    visible: true
                });
            }
        }

        for (const { opts } of this.paths) {
            if (opts.id) {
                this._layerManager.addItem('annotations', {
                    id: opts.id,
                    type: 'shape',
                    visible: true
                });
            }
        }
    }

    /**
     * Register a single annotation with LayerManager
     */
    private registerWithLayerManager(id: string, type: 'text' | 'shape', visible: boolean): void {
        if (!this._layerManager || !id) return;

        const layerId = type === 'text' ? 'text' : 'annotations';
        this._layerManager.addItem(layerId, {
            id,
            type: type === 'text' ? 'text' : 'shape',
            visible,
            data: this // Store reference to manager
            // Or specific item?
            // SceneCompiler needs to call toTextEntries on the Manager
            // So storing the Manager is enough if we filter by ID?
            // Actually, toTextEntries returns ALL.
            // If we have 1 LayerItem per annotation, we don't want to render ALL every time.
            // But TextCompiler might batch?
            // Let's just store the Manager for now and let SceneCompiler handle it.
            // Actually, better: Store the Manager once? No, items are individual.
            // Let's store { manager: this, id: id }
        });

        // Update data property
        const item = this._layerManager.getOrderedItems().find(i => i.id === id);
        if (item) {
            item.data = { manager: this, id };
        }
    }

    /**
     * Unregister an annotation from LayerManager
     */
    private unregisterFromLayerManager(id: string): void {
        if (!this._layerManager || !id) return;
        this._layerManager.removeItem(id);
    }

    constructor(axis: Axis, container: HTMLElement) {
        this.axis = axis;
        this.container = container;

        // Initialize Default Layers
        this.addLayer('front', 'Annotations', 20); // 20 > Canvas

        // Listen to limit changes
        this.limitUnsubs.push(this.axis.limits.xmin.subscribe(() => this.scheduleUpdate()));
        this.limitUnsubs.push(this.axis.limits.xmax.subscribe(() => this.scheduleUpdate()));
        this.limitUnsubs.push(this.axis.limits.ymin.subscribe(() => this.scheduleUpdate()));
        this.limitUnsubs.push(this.axis.limits.ymax.subscribe(() => this.scheduleUpdate()));

        // Resize
        this.onResizeBound = () => {
            this.invalidateRect();
            this.scheduleUpdate();
        };
        window.addEventListener('resize', this.onResizeBound);

        // Global Click to Exit Edit Mode
        this.onGlobalMouseDownBound = (e: MouseEvent) => {
            if (this.editingBoxId) {
                // If clicked element is NOT the editing box (or its resize handles if they were separate)
                // Actually we just check if it matches the current edit target.
                // We find the box element.
                const box = this.editingBoxId ? this.boxById.get(this.editingBoxId) : undefined;
                if (box && box.el.contains(e.target as Node)) {
                    // Clicked on the box itself, do nothing (allow interaction)
                } else {
                    // Clicked outside
                    this.editingBoxId = null;
                    this.scheduleUpdate(); // Re-evaluate visibility/state
                }
            }

            // Text Handles Deselect
            if (this.selectedTextId) {
                // If clicked handle, do nothing (handle stops prop? No, we need to check target)
                // If clicked the selected text itself, do nothing.
                const item = this.selectedTextId ? this.textById.get(this.selectedTextId) : undefined;
                const isHandle = this.handles.some(h => h.contains(e.target as Node));

                if ((item && item.el.contains(e.target as Node)) || isHandle) {
                    // Clicked item or handle
                } else {
                    this.deselectText();
                }
            }

            if (this.selectedLineId) {
                const line = this.selectedLineId ? this.lineById.get(this.selectedLineId) : undefined;
                if (line && line.el.contains(e.target as Node)) {
                    // Keep selected line.
                } else {
                    this.setSelectedLine(null);
                }
            }
        };
        window.addEventListener('mousedown', this.onGlobalMouseDownBound);
    }

    public addLayer(id: string, name: string, zIndex: number) {
        if (this.layers.find(l => l.id === id)) return;

        const el = document.createElement('div');
        el.style.position = 'absolute';
        el.style.top = '0';
        el.style.left = '0';
        el.style.width = '100%';
        el.style.height = '100%';
        el.style.pointerEvents = 'none';
        el.style.zIndex = zIndex.toString();

        // Order in DOM: 'Back' (z=0) prepend. 'Front' (z=20) append.
        // Actually z-index handles visuals. But DOM order affects event bubbling implicitly?
        // Let's just append. z-index rules.
        // Except for 'back' which we prefer behind canvas if canvas is z-auto.
        // If zIndex <= 0, prepend. If > 0, append.
        if (zIndex <= 0 && this.container.firstChild) {
            this.container.insertBefore(el, this.container.firstChild);
        } else {
            this.container.appendChild(el);
        }

        this.layers.push({ id, name, zIndex, el, visible: true });
        // Sort layers by zIndex? User might reorder.
        this.layers.sort((a, b) => a.zIndex - b.zIndex);
    }

    public getLayer(id: string) {
        return this.layers.find(l => l.id === id);
    }

    // Helper for legacy 'front'/'back' access if needed
    get layer() { return this.getLayer('front')?.el || this.container; }
    get backLayer() { return this.getLayer('back')?.el || this.container; }

    public beginBatch(): void {
        if (this.disposed) return;
        this.updateDepth++;
    }

    private unregisterAllFromLayerManager(layerManager: LayerManager): void {
        const unregister = (id?: string) => {
            if (!id) return;
            layerManager.removeItem(id);
        };
        for (const { opts } of this.texts) unregister(opts.id);
        for (const { opts } of this.bands) unregister(opts.id);
        for (const { opts } of this.boxes) unregister(opts.id);
        for (const { opts } of this.lines) unregister(opts.id);
        for (const { opts } of this.callouts) unregister(opts.id);
        for (const { opts } of this.paths) unregister(opts.id);
    }

    public endBatch(): void {
        if (this.disposed) return;
        if (this.updateDepth > 0) this.updateDepth--;
        if (this.updateDepth === 0 && this.updatePending) {
            this.updatePending = false;
            this.update();
        }
    }

    private getContainerRect(): DOMRect {
        if (this.cachedRect) return this.cachedRect;
        this.cachedRect = this.container.getBoundingClientRect();
        return this.cachedRect;
    }

    public invalidateRect(): void {
        this.cachedRect = null;
        this.hitIndexDirty = true;
    }

    private invalidateCaches(): void {
        this.textCacheVersion++;
        this.shapeCacheVersion++;
        this.textCacheKey = null;
        this.shapeCacheKey = null;
        this.hitIndexDirty = true;
    }

    private invalidateTextCache(markHit: boolean = true): void {
        this.textCacheVersion++;
        this.textCacheKey = null;
        if (markHit) this.hitIndexDirty = true;
    }

    private invalidateShapeCache(markHit: boolean = true): void {
        this.shapeCacheVersion++;
        this.shapeCacheKey = null;
        if (markHit) this.hitIndexDirty = true;
    }

    public setInteractionLod(enabled: boolean): void {
        if (this.interactionLod === enabled) return;
        this.interactionLod = enabled;
        this.invalidateCaches();
        this.axis.figure?.requestRender?.();
    }

    public isInteractionLod(): boolean {
        return this.interactionLod;
    }

    public setLodPolicy(partial: Partial<AnnotationLodPolicy>): void {
        let changed = false;
        if (partial.textThreshold !== undefined) {
            const next = Math.max(0, Math.floor(partial.textThreshold));
            if (next !== this.lodPolicy.textThreshold) {
                this.lodPolicy.textThreshold = next;
                changed = true;
            }
        }
        if (partial.hideLineHandles !== undefined) {
            const next = !!partial.hideLineHandles;
            if (next !== this.lodPolicy.hideLineHandles) {
                this.lodPolicy.hideLineHandles = next;
                changed = true;
            }
        }
        if (!changed) return;
        this.invalidateCaches();
        this.scheduleUpdate();
    }

    public getLodPolicy(): AnnotationLodPolicy {
        return { ...this.lodPolicy };
    }

    public getPerfStats(): AnnotationPerfStats {
        const avg = this.perfStats.hitQueries > 0
            ? (this.perfStats.hitCandidatesTotal / this.perfStats.hitQueries)
            : 0;
        return {
            ...this.perfStats,
            avgHitCandidates: avg
        };
    }

    public getTextCacheKey(): string | null {
        return this.textCacheKey;
    }

    public getShapeCacheKey(): string | null {
        return this.shapeCacheKey;
    }

    private scheduleUpdate(): void {
        if (this.disposed || this.axis.isDisposed?.()) return;
        this.hitIndexDirty = true;
        if (this.updateDepth > 0) {
            this.updatePending = true;
            return;
        }
        this.update();
    }

    private schedulePostLayoutUpdate(): void {
        if (this.postLayoutFrame !== null) {
            cancelAnimationFrame(this.postLayoutFrame);
            this.postLayoutFrame = null;
        }
        this.postLayoutFrame = requestAnimationFrame(() => {
            this.postLayoutFrame = null;
            if (this.disposed || this.axis.isDisposed?.()) return;
            this.invalidateRect();
            this.scheduleUpdate();
        });
    }

    private setSelectedLine(id: string | null): void {
        if (this.selectedLineId === id) return;
        this.selectedLineId = id;
        this.scheduleUpdate();
    }


    private renderTextBackground(el: HTMLElement, opts: TextAnnotationOptions) {
        // Find children
        const bgSvg = el.querySelector('svg');
        const path = bgSvg?.querySelector('path');
        const span = el.querySelector('span');

        if (!bgSvg || !path || !span) return;

        // Apply Text Styles to SPAN, not EL (mostly)
        // Except EL needs positioning and generic font stuff?
        // Actually addText previously put styles on EL.
        // If EL is wrapper, EL needs font-size so em-based padding works?
        // Let's keep font/padding on EL for sizing context, BUT span is what renders text.
        // If EL has padding, SVG covers EL including padding.

        const textColor = opts.color || '#000';
        el.style.color = textColor;
        if (opts.opacity !== undefined) el.style.opacity = opts.opacity.toString();
        el.style.padding = opts.padding || '4px 8px';
        el.style.fontSize = opts.fontSize || '11px';
        el.style.fontFamily = 'sans-serif';
        el.style.boxSizing = 'border-box'; // Ensure width implies total width including padding

        if (opts.width || opts.height || opts.wrapWidth) {
            el.style.width = opts.width ? `${opts.width}px` : (opts.wrapWidth ? `${opts.wrapWidth}px` : 'auto');
            el.style.height = opts.height ? `${opts.height}px` : 'auto';
            el.style.display = 'flex';
            el.style.justifyContent = 'center';
            el.style.alignItems = 'center';
            el.style.whiteSpace = 'normal'; // Allow wrapping if sized
            el.style.textAlign = opts.align || 'center';
        } else {
            el.style.width = 'auto';
            el.style.height = 'auto';
            el.style.display = 'inline-block';
            el.style.whiteSpace = 'nowrap';
        }

        const bw = opts.borderWidth ?? 1;
        if (opts.boxStyle && opts.boxStyle !== 'square') {
            // Fancy
            el.style.backgroundColor = 'transparent';
            el.style.border = `${bw}px solid transparent`;
            el.style.borderRadius = '0';
            el.style.boxShadow = 'none';
            bgSvg.style.display = 'block';
            bgSvg.style.opacity = '1'; // Visible for fancy rendering if needed (or GPU handles it?)
            // If GPU handles fancy boxes too, we should hide this too?
            // PixelBoxShape handles 'boxStyle'. So GPU renders it.
            // So we should hide DOM fancy box too?
            // "bgSvg.style.display = 'block'" logic in renderTextBackground renders SVG path.
            // If TextCompiler renders this, we have double render.
            // Let's hide it too to be safe/consistent?
            // But 'generateBoxPath' update logic relies on SVG.
            // Let's set opacity 0 for ALL backgrounds to trust GPU.
            bgSvg.style.opacity = '0';

            // Update SVG
            // We use requestAnimationFrame to ensure layout is done
            const attempt = (tries: number) => {
                const w = el.offsetWidth;
                const h = el.offsetHeight;
                if (w > 0 && h > 0) {
                    const d = generateBoxPath(opts.boxStyle || 'square', w, h, opts);
                    path.setAttribute('d', d);
                    path.setAttribute('fill', opts.bgColor || 'rgba(255, 255, 255, 0.8)');
                    path.setAttribute('stroke', opts.borderColor || '#ccc');
                    path.setAttribute('stroke-width', (opts.borderWidth ?? 1).toString());
                } else if (tries > 0) {
                    requestAnimationFrame(() => attempt(tries - 1));
                }
            };
            requestAnimationFrame(() => attempt(2));
        } else {
            // Standard
            bgSvg.style.display = 'block';
            bgSvg.style.opacity = '0'; // Hidden but clickable
            el.style.backgroundColor = 'transparent';
            el.style.borderRadius = opts.borderRadius || '4px';
            el.style.border = `${bw}px solid transparent`;
            el.style.boxShadow = 'none';
        }
    }

    private applyLineStyle(el: HTMLElement, opts: LineAnnotationOptions) {
        const color = opts.color || '#333';
        const width = opts.width || 2;
        el.style.height = `${width}px`;
        if (opts.dashed) {
            const dash = Math.max(2, Math.round(width * 3));
            const gap = Math.max(2, Math.round(width * 2));
            el.style.backgroundColor = 'transparent';
            el.style.backgroundImage = `repeating-linear-gradient(to right, ${color} 0, ${color} ${dash}px, transparent ${dash}px, transparent ${dash + gap}px)`;
        } else {
            el.style.backgroundImage = 'none';
            el.style.backgroundColor = color;
        }
        if (opts.opacity !== undefined) {
            el.style.opacity = opts.opacity.toString();
        }
    }

    private smoothPathPoints(points: PathPoint[], tension: number = 0.5, samplesPerSegment: number = 8, closed: boolean = false): PathPoint[] {
        if (points.length < 3) return points.slice();
        const out: PathPoint[] = [];
        const n = points.length;
        const get = (i: number): PathPoint => {
            if (closed) {
                const idx = ((i % n) + n) % n;
                return points[idx];
            }
            if (i < 0) return points[0];
            if (i >= n) return points[n - 1];
            return points[i];
        };

        const maxI = closed ? n : n - 1;
        for (let i = 0; i < maxI; i++) {
            const p0 = get(i - 1);
            const p1 = get(i);
            const p2 = get(i + 1);
            const p3 = get(i + 2);
            if (i === 0) out.push({ x: p1.x, y: p1.y });
            for (let s = 1; s <= samplesPerSegment; s++) {
                const t = s / samplesPerSegment;
                const t2 = t * t;
                const t3 = t2 * t;
                const m1x = (p2.x - p0.x) * tension;
                const m1y = (p2.y - p0.y) * tension;
                const m2x = (p3.x - p1.x) * tension;
                const m2y = (p3.y - p1.y) * tension;
                const h00 = 2 * t3 - 3 * t2 + 1;
                const h10 = t3 - 2 * t2 + t;
                const h01 = -2 * t3 + 3 * t2;
                const h11 = t3 - t2;
                out.push({
                    x: h00 * p1.x + h10 * m1x + h01 * p2.x + h11 * m2x,
                    y: h00 * p1.y + h10 * m1y + h01 * p2.y + h11 * m2y
                });
            }
        }
        return out;
    }

    private getPathInterpolatedPoints(opts: PathAnnotationOptions): PathPoint[] {
        const src = Array.isArray(opts.points) ? opts.points : [];
        if (src.length < 2) return src.slice();
        if (!opts.smooth) return src.slice();
        const tension = opts.smoothTension ?? 0.5;
        return this.smoothPathPoints(src, tension, 8, !!opts.closed);
    }

    private getPathScreenPoints(
        opts: PathAnnotationOptions,
        rect: DOMRect,
        p: ReturnType<AnnotationManager['buildProjection']>
    ): PathPoint[] {
        const ref = opts.ref ?? 'data';
        const pts = this.getPathInterpolatedPoints(opts);
        const screen: PathPoint[] = [];
        for (const pt of pts) {
            const sp = this.coordToLocalPixel(pt.x, pt.y, ref, p, rect.width, rect.height);
            screen.push({ x: rect.left + sp.x, y: rect.top + sp.y });
        }
        return screen;
    }

    private getTextCenterLocalPx(item: TextDomItem, rect: DOMRect): { x: number; y: number } | null {
        const r = item.el.getBoundingClientRect();
        if (!(r.width > 0) || !(r.height > 0)) return null;
        const x = r.left - rect.left + r.width * 0.5;
        const y = r.top - rect.top + r.height * 0.5;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
        return { x, y };
    }

    private buildSvgPathD(localPoints: PathPoint[], closed: boolean): string {
        if (localPoints.length === 0) return '';
        let d = `M ${localPoints[0].x} ${localPoints[0].y}`;
        for (let i = 1; i < localPoints.length; i++) {
            d += ` L ${localPoints[i].x} ${localPoints[i].y}`;
        }
        if (closed) d += ' Z';
        return d;
    }

    addText(opts: TextAnnotationOptions) {
        if (!opts.id) opts.id = Math.random().toString(36).substring(2, 9);
        const interactive = opts.interactive !== false;
        const el = document.createElement('div');
        // Structure: div (rel) -> svg (abs, z-1, bg) + span (rel, z1, text)
        el.style.position = 'absolute';

        // Content Wrapper
        const bgSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        bgSvg.style.position = 'absolute';
        bgSvg.style.top = '0';
        bgSvg.style.left = '0';
        bgSvg.style.width = '100%';
        bgSvg.style.height = '100%';
        bgSvg.style.zIndex = '-1';
        bgSvg.style.overflow = 'visible';
        bgSvg.style.pointerEvents = 'auto'; // Ensure it captures clicks
        bgSvg.style.display = 'block'; // Ensure it has size
        bgSvg.style.opacity = '0'; // Hidden from view, handled by GPU

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        bgSvg.appendChild(path);
        el.appendChild(bgSvg);

        const span = document.createElement('span');
        span.textContent = opts.text;
        span.style.position = 'relative';
        span.style.zIndex = '1';
        span.style.color = 'transparent'; // HIDDEN: GPU renders text (prevent ghosting)
        // Keep text selectable/measurable but invisible
        el.appendChild(span);

        // el.style.pointerEvents = 'auto'; // Moved down

        el.style.pointerEvents = interactive ? 'auto' : 'none';
        el.style.whiteSpace = 'nowrap';
        el.style.cursor = interactive ? 'move' : 'default';
        el.style.userSelect = 'none';

        if (interactive) {
            el.addEventListener('mousedown', (e) => {
                this.selectText(opts.id!);
                if (this.interaction) {
                    this.interaction.onDown(e, this.axis, opts.id);
                    e.stopPropagation();
                }
            });

            // Double Click Edit
            el.addEventListener('dblclick', (e) => {
                e.stopPropagation();
                if (e.target === span) {
                    const item = this.textById.get(opts.id!);
                    if (item) item.isEditing = true;
                    span.contentEditable = 'true'; // Edit the span
                    span.style.color = opts.color || '#000'; // Show for editing
                    span.focus();
                    span.focus();
                    el.style.cursor = 'text';
                    this.invalidateTextCache(false);
                    this.scheduleUpdate();
                    // TODO: Hide GPU text? It will be behind this anyway
                }
            });
        }

        if (interactive) {
            span.addEventListener('blur', () => {
                const item = this.textById.get(opts.id!);
                if (item) item.isEditing = false;
                span.contentEditable = 'false';
                span.style.color = 'transparent'; // Hide again
                el.style.cursor = 'move';
                this.updateText(opts.id!, { text: span.textContent || '' });
            });

            span.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    span.blur();
                }
            });
        }

        const targetLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
        if (targetLayer) targetLayer.el.appendChild(el);
        else this.container.appendChild(el);

        // Now element is in DOM; measurement works
        this.renderTextBackground(el, opts);
        // Force second pass just in case
        requestAnimationFrame(() => this.renderTextBackground(el, opts));

        const textItem: TextDomItem = { opts, el, isEditing: false };
        this.texts.push(textItem);
        this.textById.set(opts.id!, textItem);
        this.textLayoutById.set(opts.id!, { needsMeasure: true, computedWidth: 0, computedHeight: 0 });
        this.store.add('text', opts.id!, opts);
        this.registerWithLayerManager(opts.id!, 'text', true);
        this.invalidateCaches();
        this.scheduleUpdate();
        this.schedulePostLayoutUpdate();
        return opts.id;
    }

    addBand(opts: BandAnnotationOptions) {
        if (!opts.id) opts.id = Math.random().toString(36).substring(2, 9);
        const el = document.createElement('div');
        el.style.position = 'absolute';

        // Coloring
        el.style.backgroundColor = opts.color || 'rgba(255, 255, 0, 0.2)';

        // Lines
        const lLine = document.createElement('div');
        const rLine = document.createElement('div');
        [lLine, rLine].forEach(line => {
            line.style.position = 'absolute';
            line.style.backgroundColor = opts.edgeColor || '#007bff';
            line.style.pointerEvents = 'none';
            line.style.zIndex = '1';
        });

        // Events
        const updateCursor = (e: MouseEvent) => {
            if (this.interaction?.isInteracting()) return;
            const part = this.getAnnotationPartAt(opts.id!, e.clientX, e.clientY);
            if (part === 'left' || part === 'right') el.style.cursor = 'ew-resize';
            else if (part === 'top' || part === 'bottom') el.style.cursor = 'ns-resize';
            else el.style.cursor = 'move';
        };

        el.addEventListener('mousemove', updateCursor);
        el.style.pointerEvents = 'auto';
        el.addEventListener('mousedown', (e) => {
            this.setSelectedLine(opts.id!);
            this.deselectText();
            if (this.interaction) {
                this.interaction.onDown(e, this.axis, opts.id);
                e.stopPropagation();
            }
        });

        // Hover
        const baseOpacity = opts.opacity ?? 0.2;
        el.addEventListener('mouseenter', () => {
            const op = this.bandById.get(opts.id!)?.opts.opacity ?? baseOpacity;
            el.style.opacity = (op * 1.5).toString();
        });
        el.addEventListener('mouseleave', () => {
            const op = this.bandById.get(opts.id!)?.opts.opacity ?? baseOpacity;
            el.style.opacity = op.toString();
        });

        el.appendChild(lLine);
        el.appendChild(rLine);

        // Append to specific layer
        const targetLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
        if (targetLayer) targetLayer.el.appendChild(el);
        else this.container.appendChild(el);

        const bandItem: BandDomItem = { opts, el, lLine, rLine };
        this.bands.push(bandItem);
        this.bandById.set(opts.id!, bandItem);
        this.store.add('band', opts.id!, opts);
        this.invalidateCaches();
        this.scheduleUpdate();
        this.registerWithLayerManager(opts.id!, 'shape', true);
        return opts.id;
    }

    removeAnnotation(id: string) {
        this.unregisterFromLayerManager(id);
        this.store.remove(id);
        this.textLayoutById.delete(id);

        const tIdx = this.texts.findIndex(t => t.opts.id === id);
        if (tIdx !== -1) {
            if (this.selectedTextId === id) {
                this.deselectText();
            }
            this.textCenterOverrideById.delete(id);
            this.texts[tIdx].el.remove();
            this.textById.delete(id);
            this.texts.splice(tIdx, 1);
            this.invalidateCaches();
            this.scheduleUpdate();
            return;
        }

        const bIdx = this.bands.findIndex(b => b.opts.id === id);
        if (bIdx !== -1) {
            const hadLabel = !!this.bands[bIdx].opts.label;
            this.bands[bIdx].el.remove();
            this.bandById.delete(id);
            this.bands.splice(bIdx, 1);
            if (hadLabel) this.invalidateTextCache(false);
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
            return;
        }

        const boxIdx = this.boxes.findIndex(b => b.opts.id === id);
        if (boxIdx !== -1) {
            const box = this.boxes[boxIdx];
            const hadLabel = !!box.opts.label;
            if (box.opts.insetId) {
                const insetIdx = this.insets.findIndex(i => i.id === box.opts.insetId);
                if (insetIdx !== -1) {
                    const inset = this.insets[insetIdx];
                    if (this.axis.figure) {
                        this.axis.figure.removeAxis(inset.axis);
                    }
                    if (inset.labels) inset.labels.destroy();
                    this.insets.splice(insetIdx, 1);
                }
            }
            box.el.remove();
            this.boxById.delete(id);
            this.boxes.splice(boxIdx, 1);
            if (hadLabel) this.invalidateTextCache(false);
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
            return;
        }

        const lIdx = this.lines.findIndex(l => l.opts.id === id);
        if (lIdx !== -1) {
            const hadLabel = !!this.lines[lIdx].opts.label;
            this.lines[lIdx].el.remove();
            this.lineById.delete(id);
            this.lines.splice(lIdx, 1);
            if (this.selectedLineId === id) {
                this.selectedLineId = null;
            }
            if (hadLabel) this.invalidateTextCache(false);
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
            return;
        }

        const cIdx = this.callouts.findIndex(c => c.opts.id === id);
        if (cIdx !== -1) {
            this.callouts[cIdx].lineEl.remove();
            this.callouts[cIdx].textEl.remove();
            this.calloutById.delete(id);
            this.callouts.splice(cIdx, 1);
            this.invalidateTextCache(false);
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
            return;
        }

        const pIdx = this.paths.findIndex(p => p.opts.id === id);
        if (pIdx !== -1) {
            const hadLabel = !!this.paths[pIdx].opts.label;
            this.paths[pIdx].svgEl.remove();
            this.pathById.delete(id);
            this.paths.splice(pIdx, 1);
            if (hadLabel) this.invalidateTextCache(false);
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
            return;
        }

        // No checks for plot.
    }

    updateText(id: string, partial: Partial<TextAnnotationOptions>) {
        const item = this.textById.get(id);
        if (item) {
            const entries = Object.entries(partial);
            if (entries.length > 0) {
                let changed = false;
                for (const [key, value] of entries as [keyof TextAnnotationOptions, TextAnnotationOptions[keyof TextAnnotationOptions]][]) {
                    if (!Object.is(item.opts[key], value)) {
                        changed = true;
                        break;
                    }
                }
                if (!changed) return;
            }

            Object.assign(item.opts, partial);
            const el = item.el;
            const span = el.children[1] as HTMLElement;

            if (partial.text !== undefined) span.textContent = partial.text;
            if (partial.interactive !== undefined) {
                const interactive = partial.interactive !== false;
                el.style.pointerEvents = interactive ? 'auto' : 'none';
                el.style.cursor = interactive ? 'move' : 'default';
            }

            const needsBackground = (
                partial.text !== undefined ||
                partial.fontSize !== undefined ||
                partial.fontFamily !== undefined ||
                partial.padding !== undefined ||
                partial.bgColor !== undefined ||
                partial.bgOpacity !== undefined ||
                partial.borderColor !== undefined ||
                partial.borderWidth !== undefined ||
                partial.boxStyle !== undefined ||
                partial.rounding !== undefined ||
                partial.toothSize !== undefined ||
                partial.width !== undefined ||
                partial.height !== undefined ||
                partial.wrapWidth !== undefined ||
                partial.align !== undefined
            );

            if (needsBackground) {
                this.renderTextBackground(el, item.opts);
            }
            if (partial.text !== undefined || partial.fontSize !== undefined || partial.fontFamily !== undefined || partial.padding !== undefined || partial.width !== undefined || partial.height !== undefined || partial.wrapWidth !== undefined) {
                const layout = this.textLayoutById.get(id);
                if (layout) layout.needsMeasure = true;
            }

            if (this.selectedTextId === id) {
                const hRound = this.handles.find(h => h.dataset.handleType === 'rounding');
                if (hRound && partial.rounding !== undefined) hRound.style.left = `${partial.rounding}px`;

                const hTooth = this.handles.find(h => h.dataset.handleType === 'toothSize');
                if (hTooth && partial.toothSize !== undefined) hTooth.style.top = `${partial.toothSize}px`;

                const hArrow = this.handles.find(h => h.dataset.handleType === 'arrowDepth');
                if (hArrow && partial.toothSize !== undefined) {
                    const s = item.opts.boxStyle;
                    if (s === 'rarrow') hArrow.style.left = `calc(100% - ${partial.toothSize}px)`;
                    else hArrow.style.left = `${partial.toothSize}px`;
                }
            }

            this.invalidateCaches();
            this.scheduleUpdate();
        }
    }

    setTextCenterOverride(id: string, centerLocalPx: { x: number; y: number } | null, requestUpdate: boolean = true): void {
        const prev = this.textCenterOverrideById.get(id);
        if (centerLocalPx) {
            const next = { x: centerLocalPx.x, y: centerLocalPx.y };
            if (prev && Math.abs(prev.x - next.x) < 1e-6 && Math.abs(prev.y - next.y) < 1e-6) return;
            this.textCenterOverrideById.set(id, next);
        } else {
            if (!this.textCenterOverrideById.has(id)) return;
            this.textCenterOverrideById.delete(id);
        }

        this.invalidateTextCache(false);
        this.invalidateShapeCache(true);
        if (requestUpdate) this.scheduleUpdate();
    }

    updateBand(id: string, partial: Partial<BandAnnotationOptions>) {
        const item = this.bandById.get(id);
        if (item) {
            const hadLabel = !!item.opts.label;
            Object.assign(item.opts, partial);
            const hasLabel = !!item.opts.label;
            const labelFieldChanged =
                partial.label !== undefined ||
                partial.labelColor !== undefined ||
                partial.labelFontSize !== undefined ||
                partial.labelAlign !== undefined;
            const labelPlacementChanged =
                partial.min !== undefined ||
                partial.max !== undefined ||
                partial.axis !== undefined;
            if (hasLabel || hadLabel || labelFieldChanged || labelPlacementChanged) {
                this.invalidateTextCache(false);
            }
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
        }
    }

    private insets: { id: string, axis: Axis, sourceBoxId: string, labels?: AxisLabels }[] = [];
    // Boxes removed from here (moved to top with explicit type)

    public setOrder(ids: string[]) {
        this.store.setOrder(ids);
        this.invalidateCaches();
        this.scheduleUpdate(); // Update DOM order if needed? (DOM handles z-index via CSS usually)
    }

    public move(fromId: string, toId: string) {
        if (!this.store.move(fromId, toId)) return;

        this.invalidateCaches();
        this.updateDOMOrder();
        // Ensure figure re-renders if it exists
        this.axis.figure?.requestRender?.();
    }

    private updateDOMOrder() {
        for (const id of this.store.getOrder()) {
            const el = this.getElement(id);
            const opts = this.getAnnotationById(id);
            if (el && opts) {
                const target = this.getLayer(opts.layer || 'front') || this.getLayer('front');
                if (target) target.el.appendChild(el);
            }
        }
    }

    private getElement(id: string) {
        return this.textById.get(id)?.el ||
            this.bandById.get(id)?.el ||
            this.lineById.get(id)?.el ||
            this.boxById.get(id)?.el ||
            this.calloutById.get(id)?.lineEl ||
            this.pathById.get(id)?.svgEl;
    }

    addInset(opts: { xmin: number, xmax: number, ymin: number, ymax: number }) {
        const id = Math.random().toString(36).substring(2, 9);
        // ... (keep existing implementation, just ensure box logic is called) ...
        // Actually addBox handles the order push.

        const insetAx = new Axis({
            viewport: { x: 0.65, y: 0.05, w: 0.3, h: 0.3 },
            backgroundColor: [1, 1, 1, 0.95],
            margins: { left: 40, right: 5, top: 5, bottom: 20 }
        });
        insetAx.interactive = false;
        insetAx.parentAxis = this.axis;

        insetAx.limits.xmin.set(opts.xmin);
        insetAx.limits.xmax.set(opts.xmax);
        insetAx.limits.ymin.set(opts.ymin);
        insetAx.limits.ymax.set(opts.ymax);

        const insetProxyIds = new Map<string, string>();
        for (const p of this.axis.plots) {
            if ((p as any).internal) continue;
            insetProxyIds.set(p.id, `inset:${id}:${p.id}`);
        }

        for (const p of this.axis.plots) {
            if ((p as any).internal) continue;
            const proxyId = insetProxyIds.get(p.id);
            if (!proxyId) continue;
            const proxyParentId = p.parentId ? insetProxyIds.get(p.parentId) : undefined;
            const proxy = new InsetPlotProxy(p as any, insetAx, proxyId, proxyParentId);
            insetAx.addPlot(proxy as any);
        }

        const sourceBoxId = this.addBox({
            xmin: opts.xmin, xmax: opts.xmax, ymin: opts.ymin, ymax: opts.ymax,
            visible: false,
            insetId: id // Link back
        });

        if (this.axis.figure) {
            this.axis.figure.addAxis(insetAx);
        }

        // Axis labels are rendered by GPUAxisLabels through Figure/SceneCompiler.
        // Do not create legacy DOM AxisLabels for insets to avoid duplicate ticks/labels.
        this.insets.push({ id, axis: insetAx, sourceBoxId });
        return id;
    }
    public startEditing(id: string) {
        this.setSelectedLine(null);
        this.deselectText();
        this.editingBoxId = id;
        this.invalidateCaches();
        this.scheduleUpdate();
    }

    addBox(opts: BoxAnnotationOptions) {
        if (!opts.id) opts.id = Math.random().toString(36).substring(2, 9);
        const el = document.createElement('div');
        el.style.position = 'absolute';
        el.style.border = '2px dashed ' + (opts.edgeColor || '#007bff');
        el.style.backgroundColor = opts.color || 'rgba(0, 120, 255, 0.1)';
        el.style.pointerEvents = 'auto'; // Must be auto to receive mousedown for dragging
        el.style.display = opts.visible !== false ? 'block' : 'none';
        el.style.userSelect = 'none';

        el.style.pointerEvents = 'auto';
        el.addEventListener('mousemove', (e) => {
            if (this.interaction?.isInteracting()) return;
            const isEditing = this.editingBoxId === opts.id;

            // Only show resize cursors if unlocked (Allways Show OR Editing) - Wait, request says "Always Show" locked.
            // Only if Editing.
            if (!isEditing) {
                el.style.cursor = 'default';
                return;
            }

            const part = this.getAnnotationPartAt(opts.id!, e.clientX, e.clientY);

            let cursor = 'move';
            if (part === 'tl' || part === 'br') cursor = 'nwse-resize';
            else if (part === 'tr' || part === 'bl') cursor = 'nesw-resize';
            else if (part === 'left' || part === 'right') cursor = 'ew-resize';
            else if (part === 'top' || part === 'bottom') cursor = 'ns-resize';

            el.style.cursor = cursor;
        });

        el.addEventListener('mousedown', (e) => {
            const isEditing = this.editingBoxId === opts.id;
            if (!isEditing) {
                // Locked: allow propagation for Panning
                return;
            }

            if (this.interaction) {
                this.interaction.onDown(e, this.axis, opts.id);
                e.stopPropagation();
            }
        });

        // No Double Click on Box itself (per user request)

        // Append to specific layer
        const targetLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
        if (targetLayer) targetLayer.el.appendChild(el);
        else this.container.appendChild(el);

        const boxItem: BoxDomItem = { opts, el };
        this.boxes.push(boxItem);
        this.boxById.set(opts.id!, boxItem);
        this.store.add('box', opts.id!, opts);
        this.invalidateCaches();
        this.scheduleUpdate();
        this.registerWithLayerManager(opts.id!, 'shape', opts.visible !== false);
        return opts.id;
    }

    addLine(opts: LineAnnotationOptions) {
        if (!opts.id) opts.id = Math.random().toString(36).substring(2, 9);
        const el = document.createElement('div');
        el.style.position = 'absolute';
        this.applyLineStyle(el, opts);
        el.style.transformOrigin = '0 50%'; // Pivot at start
        el.style.pointerEvents = 'auto';
        el.style.cursor = 'move';

        // Hover effect helper?
        el.addEventListener('mouseenter', () => el.style.boxShadow = '0 0 4px rgba(0,0,0,0.5)');
        el.addEventListener('mouseleave', () => el.style.boxShadow = 'none');

        el.addEventListener('mousedown', (e) => {
            if (this.interaction) {
                this.interaction.onDown(e, this.axis, opts.id);
                e.stopPropagation();
            }
        });

        // Arrowheads (Triangles using CSS borders for simplicity)
        const arrowSize = opts.arrowSize || 10;
        const arrowWidth = arrowSize;
        const arrowHeight = arrowSize / 2; // Half-height for border logic

        // Start Arrow (at 0,0) - Pointing LEFT
        const arrowStart = document.createElement('div');
        arrowStart.style.position = 'absolute';
        arrowStart.style.width = '0';
        arrowStart.style.height = '0';
        arrowStart.style.borderTop = `${arrowHeight}px solid transparent`;
        arrowStart.style.borderBottom = `${arrowHeight}px solid transparent`;
        arrowStart.style.borderRight = `${arrowWidth}px solid ` + (opts.color || '#333');
        arrowStart.style.left = `-${arrowWidth}px`;
        arrowStart.style.top = '50%';
        arrowStart.style.transform = 'translateY(-50%)';
        arrowStart.style.pointerEvents = 'none';
        arrowStart.style.display = opts.arrowStart ? 'block' : 'none';

        // End Arrow (at width, 0) - Pointing RIGHT
        const arrowEnd = document.createElement('div');
        arrowEnd.style.position = 'absolute';
        arrowEnd.style.width = '0';
        arrowEnd.style.height = '0';
        arrowEnd.style.borderTop = `${arrowHeight}px solid transparent`;
        arrowEnd.style.borderBottom = `${arrowHeight}px solid transparent`;
        arrowEnd.style.borderLeft = `${arrowWidth}px solid ` + (opts.color || '#333');
        arrowEnd.style.right = `-${arrowWidth}px`;
        arrowEnd.style.top = '50%';
        arrowEnd.style.transform = 'translateY(-50%)';
        arrowEnd.style.pointerEvents = 'none';
        arrowEnd.style.display = opts.arrowEnd ? 'block' : 'none';

        el.appendChild(arrowStart);
        el.appendChild(arrowEnd);

        // Layer
        const targetLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
        if (targetLayer) targetLayer.el.appendChild(el);
        else this.container.appendChild(el);

        // Handles
        const createHandle = () => {
            const h = document.createElement('div');
            h.style.position = 'absolute';
            h.style.width = '12px';
            h.style.height = '12px';
            h.style.borderRadius = '50%';
            h.style.backgroundColor = 'rgba(255,255,255,0.95)';
            h.style.border = '2px solid #1f2937';
            h.style.boxShadow = '0 1px 3px rgba(0,0,0,0.25)';
            h.style.top = '50%';
            h.style.transform = 'translate(-50%, -50%)';
            h.style.cursor = 'grab';
            h.style.zIndex = '100'; // High z-index to catch clicks
            h.style.pointerEvents = 'auto'; // Essential
            return h;
        };

        const handleStart = createHandle();
        handleStart.style.left = '0%';
        handleStart.style.display = 'none';

        const handleEnd = createHandle();
        handleEnd.style.left = '100%';
        handleEnd.style.display = 'none';

        el.appendChild(handleStart);
        el.appendChild(handleEnd);

        const lineItem: LineDomItem = { opts, el, arrowStart, arrowEnd, handleStart, handleEnd };
        this.lines.push(lineItem);
        this.lineById.set(opts.id!, lineItem);
        this.store.add('line', opts.id!, opts);
        this.registerWithLayerManager(opts.id!, 'shape', true);
        this.invalidateCaches();
        this.scheduleUpdate();
        return opts.id;
    }

    addCallout(opts: CalloutAnnotationOptions) {
        if (!opts.id) opts.id = Math.random().toString(36).substring(2, 9);

        const lineEl = document.createElement('div');
        lineEl.style.position = 'absolute';
        lineEl.style.height = `${opts.lineWidth ?? 2}px`;
        lineEl.style.backgroundColor = opts.lineColor || '#333';
        lineEl.style.transformOrigin = '0 50%';
        lineEl.style.pointerEvents = 'none';
        lineEl.style.opacity = '0';

        const textEl = document.createElement('div');
        textEl.style.position = 'absolute';
        textEl.style.pointerEvents = 'none';
        textEl.style.userSelect = 'none';
        textEl.style.whiteSpace = opts.wrapWidth ? 'normal' : 'nowrap';
        textEl.style.width = opts.wrapWidth ? `${opts.wrapWidth}px` : 'auto';
        textEl.style.textAlign = opts.align || 'center';
        textEl.style.opacity = '0'; // GPU text is authoritative; keep DOM for edit overlays/future handles.

        const spanEl = document.createElement('span');
        spanEl.textContent = opts.text;
        spanEl.style.color = 'transparent';
        textEl.appendChild(spanEl);

        const targetLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
        if (targetLayer) {
            targetLayer.el.appendChild(lineEl);
            targetLayer.el.appendChild(textEl);
        } else {
            this.container.appendChild(lineEl);
            this.container.appendChild(textEl);
        }

        const calloutItem: CalloutDomItem = { opts, lineEl, textEl, spanEl };
        this.callouts.push(calloutItem);
        this.calloutById.set(opts.id!, calloutItem);
        this.store.add('callout', opts.id!, opts);
        this.registerWithLayerManager(opts.id!, 'shape', true);
        this.invalidateCaches();
        this.scheduleUpdate();
        return opts.id;
    }

    addPath(opts: PathAnnotationOptions) {
        if (!opts.id) opts.id = Math.random().toString(36).substring(2, 9);
        if (!opts.points) opts.points = [];

        const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svgEl.style.position = 'absolute';
        svgEl.style.left = '0';
        svgEl.style.top = '0';
        svgEl.style.width = '100%';
        svgEl.style.height = '100%';
        svgEl.style.overflow = 'visible';
        svgEl.style.pointerEvents = 'auto';
        svgEl.style.background = 'transparent';
        svgEl.style.zIndex = '2';

        const pathEl = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        pathEl.setAttribute('fill', opts.closed ? (opts.color || 'transparent') : 'none');
        pathEl.setAttribute('stroke', opts.color || '#0ea5e9');
        pathEl.setAttribute('stroke-width', String(opts.width ?? 2));
        pathEl.setAttribute('stroke-linecap', 'round');
        pathEl.setAttribute('stroke-linejoin', 'round');
        if (opts.dashed) pathEl.setAttribute('stroke-dasharray', '8 6');
        if (opts.opacity !== undefined) pathEl.setAttribute('opacity', String(opts.opacity));
        svgEl.appendChild(pathEl);

        svgEl.addEventListener('mousedown', (e) => {
            if (this.interaction) {
                this.interaction.onDown(e, this.axis, opts.id);
                e.stopPropagation();
            }
        });

        const targetLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
        if (targetLayer) targetLayer.el.appendChild(svgEl);
        else this.container.appendChild(svgEl);

        const pathItem: PathDomItem = { opts, svgEl, pathEl };
        this.paths.push(pathItem);
        this.pathById.set(opts.id!, pathItem);
        this.store.add('path', opts.id!, opts);
        this.registerWithLayerManager(opts.id!, 'shape', true);
        this.invalidateCaches();
        this.scheduleUpdate();
        return opts.id;
    }

    updateBox(id: string, partial: Partial<BoxAnnotationOptions>) {
        const item = this.boxById.get(id);
        if (item) {
            const hadLabel = !!item.opts.label;
            Object.assign(item.opts, partial);
            const el = item.el;
            // Display Logic: Visible if (Always Show is TRUE) OR (Editing is TRUE)
            const isVisible = item.opts.visible !== false || this.editingBoxId === id;

            // If checking "visible" property update specifically
            if (partial.visible !== undefined || this.editingBoxId === id) {
                el.style.display = isVisible ? 'block' : 'none';
            }

            // Styling
            if (partial.color !== undefined || partial.opacity !== undefined) {
                // c unused, removing warning
                // If opacity passed separately?
                // Simple hack: assume color is what we want.
                // Or separate opacity?
                el.style.background = item.opts.color || 'rgba(0, 120, 255, 0.1)';
                if (item.opts.opacity !== undefined) el.style.opacity = item.opts.opacity.toString();
            }
            if (partial.edgeColor !== undefined) el.style.borderColor = partial.edgeColor;
            if (partial.edgeWidth !== undefined) el.style.borderWidth = `${partial.edgeWidth}px`;

            // Layer Check
            if (partial.layer) {
                const checkLayer = (el: HTMLElement, opts: { layer?: string }) => {
                    const desiredLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
                    if (desiredLayer && el.parentElement !== desiredLayer.el) {
                        desiredLayer.el.appendChild(el);
                    }
                };
                checkLayer(item.el, item.opts);
            }
            const hasLabel = !!item.opts.label;
            const labelFieldChanged =
                partial.label !== undefined ||
                partial.labelColor !== undefined ||
                partial.labelFontSize !== undefined ||
                partial.labelAlign !== undefined;
            const labelPlacementChanged =
                partial.xmin !== undefined ||
                partial.xmax !== undefined ||
                partial.ymin !== undefined ||
                partial.ymax !== undefined;
            if (hasLabel || hadLabel || labelFieldChanged || labelPlacementChanged) {
                this.invalidateTextCache(false);
            }
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
        }
    }

    updateCallout(id: string, partial: Partial<CalloutAnnotationOptions>) {
        const item = this.calloutById.get(id);
        if (!item) return;
        Object.assign(item.opts, partial);
        if (partial.text !== undefined) {
            item.spanEl.textContent = partial.text;
        }
        if (partial.wrapWidth !== undefined) {
            item.textEl.style.width = partial.wrapWidth ? `${partial.wrapWidth}px` : 'auto';
            item.textEl.style.whiteSpace = partial.wrapWidth ? 'normal' : 'nowrap';
        }
        if (partial.align !== undefined) {
            item.textEl.style.textAlign = partial.align;
        }
        if (partial.lineColor !== undefined) {
            item.lineEl.style.backgroundColor = partial.lineColor;
        }
        if (partial.lineOpacity !== undefined) {
            item.lineEl.style.opacity = '0';
        }
        if (partial.lineWidth !== undefined) {
            item.lineEl.style.height = `${partial.lineWidth}px`;
        }
        const shapeChanged =
            partial.targetX !== undefined ||
            partial.targetY !== undefined ||
            partial.targetRef !== undefined ||
            partial.textX !== undefined ||
            partial.textY !== undefined ||
            partial.textRef !== undefined ||
            partial.lineColor !== undefined ||
            partial.lineOpacity !== undefined ||
            partial.lineWidth !== undefined ||
            partial.arrowEnd !== undefined ||
            partial.arrowSize !== undefined;
        const textChanged =
            partial.text !== undefined ||
            partial.color !== undefined ||
            partial.fontFamily !== undefined ||
            partial.fontSize !== undefined ||
            partial.align !== undefined ||
            partial.baseline !== undefined ||
            partial.opacity !== undefined ||
            partial.wrapWidth !== undefined;
        if (textChanged || shapeChanged) this.invalidateTextCache(false);
        if (shapeChanged) this.invalidateShapeCache(true);
        this.scheduleUpdate();
    }

    updatePath(id: string, partial: Partial<PathAnnotationOptions>) {
        const item = this.pathById.get(id);
        if (!item) return;
        const hadLabel = !!item.opts.label;
        Object.assign(item.opts, partial);

        if (partial.color !== undefined) {
            item.pathEl.setAttribute('stroke', partial.color);
            if (item.opts.closed) item.pathEl.setAttribute('fill', partial.color);
        }
        if (partial.width !== undefined) {
            item.pathEl.setAttribute('stroke-width', String(partial.width));
        }
        if (partial.opacity !== undefined) {
            item.pathEl.setAttribute('opacity', String(partial.opacity));
        }
        if (partial.dashed !== undefined) {
            if (partial.dashed) item.pathEl.setAttribute('stroke-dasharray', '8 6');
            else item.pathEl.removeAttribute('stroke-dasharray');
        }
        if (partial.layer !== undefined) {
            const desiredLayer = this.getLayer(item.opts.layer || 'front') || this.getLayer('front');
            if (desiredLayer && item.svgEl.parentElement !== desiredLayer.el) {
                desiredLayer.el.appendChild(item.svgEl);
            }
        }

        const labelChanged =
            partial.label !== undefined ||
            partial.labelColor !== undefined ||
            partial.labelFontSize !== undefined;
        if (hadLabel || !!item.opts.label || labelChanged) {
            this.invalidateTextCache(false);
        }
        this.invalidateShapeCache(true);
        this.scheduleUpdate();
    }

    getInsetByAxis(axis: Axis) {
        return this.insets.find(i => i.axis === axis);
    }

    getInsetById(id: string) {
        return this.insets.find(i => i.id === id);
    }

    getAnnotationById(id: string): AnnotationRecord | null {
        return this.store.getRecord(id);
    }

    updateLine(id: string, partial: Partial<LineAnnotationOptions>) {
        const item = this.lineById.get(id);
        if (item) {
            const hadLabel = !!item.opts.label;
            Object.assign(item.opts, partial);
            const { el, arrowStart, arrowEnd, handleStart, handleEnd } = item;

            // Apply Size / Color changes to Arrows
            // Re-calc dimensions if size changed
            const size = item.opts.arrowSize || 10;
            const w = size;
            const h = size / 2;

            const color = item.opts.color || '#333';

            if (partial.color !== undefined || partial.width !== undefined || partial.dashed !== undefined || partial.opacity !== undefined) {
                this.applyLineStyle(el, item.opts);
            }

            if (partial.color !== undefined || partial.arrowSize !== undefined) {
                if (arrowStart) {
                    arrowStart.style.borderTopWidth = `${h}px`;
                    arrowStart.style.borderBottomWidth = `${h}px`;
                    arrowStart.style.borderRight = `${w}px solid ${color}`;
                    arrowStart.style.left = `-${w}px`;
                }
                if (arrowEnd) {
                    arrowEnd.style.borderTopWidth = `${h}px`;
                    arrowEnd.style.borderBottomWidth = `${h}px`;
                    arrowEnd.style.borderLeft = `${w}px solid ${color}`;
                    arrowEnd.style.right = `-${w}px`;
                }
                // Update handles border color?
                if (handleStart) handleStart.style.borderColor = color;
                if (handleEnd) handleEnd.style.borderColor = color;
            }

            if (partial.width !== undefined) {
                // Adjust arrow centering if needed?
            }

            // Toggle visibility
            if (partial.arrowStart !== undefined && arrowStart) arrowStart.style.display = partial.arrowStart ? 'block' : 'none';
            if (partial.arrowEnd !== undefined && arrowEnd) arrowEnd.style.display = partial.arrowEnd ? 'block' : 'none';

            // Show handles if editing (or just always for now to test?)
            // Requirement: "resize with mouse".
            // Let's show handles when selected/editing?
            // "Always Show" is generally preferred for "PowerPoint style".
            // Or show on hover?
            // Let's show them for now.
            const showHandles = this.selectedLineId === id && !(this.interactionLod && this.lodPolicy.hideLineHandles);
            if (handleStart) handleStart.style.display = showHandles ? 'block' : 'none';
            if (handleEnd) handleEnd.style.display = showHandles ? 'block' : 'none';

            const hasLabel = !!item.opts.label;
            const labelFieldChanged =
                partial.label !== undefined ||
                partial.labelColor !== undefined ||
                partial.labelFontSize !== undefined ||
                partial.labelAlign !== undefined ||
                partial.labelOffsetPx !== undefined;
            const labelPlacementChanged =
                partial.x1 !== undefined ||
                partial.y1 !== undefined ||
                partial.x2 !== undefined ||
                partial.y2 !== undefined;
            if (hasLabel || hadLabel || labelFieldChanged || labelPlacementChanged) {
                this.invalidateTextCache(false);
            }
            this.invalidateShapeCache(true);
            this.scheduleUpdate();
        }
    }

    /**
     * Convert text annotations to TextEntry[] for GPU rendering.
     */
    toGpuTextEntries(canvasWidth: number, canvasHeight: number, dpr: number = 1): import('../text/types').TextEntry[] {
        if (this.disposed || this.axis.isDisposed?.()) return [];
        const containerRect = this.getContainerRect();

        const margin = this.axis.margins;
        const vp = this.axis.viewport;

        const containerX = canvasWidth * vp.x;
        const containerY = canvasHeight * vp.y;
        const containerW = canvasWidth * vp.w;
        const containerH = canvasHeight * vp.h;

        const plotLeft = containerX + margin.left * dpr;
        const plotRight = containerX + containerW - margin.right * dpr;
        const plotTop = containerY + margin.top * dpr;
        const plotBottom = containerY + containerH - margin.bottom * dpr;
        const plotWidth = plotRight - plotLeft;
        const plotHeight = plotBottom - plotTop;

        const xmin = this.axis.limits.xmin.get();
        const xmax = this.axis.limits.xmax.get();
        const ymin = this.axis.limits.ymin.get();
        const ymax = this.axis.limits.ymax.get();
        const txmin = transformValue(xmin, this.axis.xScale, this.axis.xLinearThresh);
        const txmax = transformValue(xmax, this.axis.xScale, this.axis.xLinearThresh);
        const tymin = transformValue(ymin, this.axis.yScale, this.axis.yLinearThresh);
        const tymax = transformValue(ymax, this.axis.yScale, this.axis.yLinearThresh);
        const projection = {
            plotLeft,
            plotRight,
            plotTop,
            plotBottom,
            plotWidth,
            plotHeight,
            xmin,
            xmax,
            ymin,
            ymax,
            txmin,
            txmax,
            tymin,
            tymax
        };
        const coordToPixel = (x: number, y: number, ref: CoordRef = 'data'): { x: number; y: number } =>
            this.coordToLocalPixel(x, y, ref, projection, canvasWidth, canvasHeight);

        const skipText = this.interactionLod && this.texts.length > this.lodPolicy.textThreshold;

        const cacheKey = [
            this.textCacheVersion,
            canvasWidth,
            canvasHeight,
            dpr,
            vp.x,
            vp.y,
            vp.w,
            vp.h,
            margin.left,
            margin.right,
            margin.top,
            margin.bottom,
            xmin,
            xmax,
            ymin,
            ymax,
            this.axis.xScale,
            this.axis.yScale,
            this.axis.xLinearThresh,
            this.axis.yLinearThresh,
            this.selectedTextId ?? '',
            this.interactionLod ? 1 : 0,
            skipText ? 1 : 0
        ].join('|');

        if (cacheKey === this.textCacheKey) {
            this.perfStats.textCacheHits += 1;
            return this.textCacheEntries;
        }
        this.perfStats.textCacheMisses += 1;

        if (skipText) {
            this.textCacheKey = cacheKey;
            this.textCacheEntries = [];
            return this.textCacheEntries;
        }

        const entries: import('../text/types').TextEntry[] = [];
        const xSpan = Math.max(1e-12, xmax - xmin);
        const ySpan = Math.max(1e-12, ymax - ymin);
        const defaultFontFamily = this.axis.theme.typography?.fontFamily || 'Inter, sans-serif';

        // Iterate in order to maintain z-depth
        for (const id of this.store.getOrder()) {
            const text = this.textById.get(id);
            if (text) {
                const { opts } = text;

                // Skip annotations ONLY being edited (HTML handles those)
                // If just selected/dragging, we still want GPU text (since DOM is transparent)
                if (text.isEditing) continue;

                // Layer Visibility Check
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;

                const centerOverride = opts.id ? this.textCenterOverrideById.get(opts.id) : undefined;
                const domCenter = centerOverride ?? this.getTextCenterLocalPx(text, containerRect);
                const pt = domCenter
                    ? { x: domCenter.x * dpr, y: domCenter.y * dpr }
                    : coordToPixel(opts.x, opts.y, opts.ref ?? 'data');
                const rot = opts.rotation || 0;
                const snap = Math.abs(rot) < 1e-4 && !centerOverride;
                const px = snap ? snapDevicePixel(pt.x) : pt.x;
                const py = snap ? snapDevicePixel(pt.y) : pt.y;

                const color = this.parseColor(opts.color || '#000');
                if (opts.opacity !== undefined) color[3] *= opts.opacity;

                entries.push({
                    id: opts.id || `text-${Math.random().toString(36).substr(2, 9)}`,
                    text: opts.text,
                    x: px,
                    y: py,
                    rotation: rot ? (rot * Math.PI / 180) : 0,
                    scale: 1,
                    style: {
                        halign: opts.align || 'center',
                        valign: opts.baseline || 'middle',
                        fontSize: parseInt(opts.fontSize || '11') * dpr,
                        fontFamily: opts.fontFamily || defaultFontFamily,
                        color,
                        align: opts.align || 'center',
                        baseline: opts.baseline || 'middle'
                    },
                    pickable: true
                });
                continue;
            }

            const line = this.lineById.get(id);
            if (line && line.opts.label) {
                const opts = line.opts;
                const label = opts.label;
                if (!label) continue;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const t = opts.labelAlign === 'start' ? 0.2 : opts.labelAlign === 'end' ? 0.8 : 0.5;
                const px1 = this.dataToPixelX(opts.x1, projection);
                const py1 = this.dataToPixelY(opts.y1, projection);
                const px2 = this.dataToPixelX(opts.x2, projection);
                const py2 = this.dataToPixelY(opts.y2, projection);
                const lx = px1 + (px2 - px1) * t;
                const ly = py1 + (py2 - py1) * t;
                const dx = px2 - px1;
                const dy = py2 - py1;
                const len = Math.hypot(dx, dy) || 1;
                const npx = -dy / len;
                const npy = dx / len;
                const off = opts.labelOffsetPx ?? 12;
                const color = this.parseColor(opts.labelColor || opts.color || '#000');
                entries.push({
                    id: `${id}-label`,
                    text: label,
                    x: lx + npx * off,
                    y: ly + npy * off,
                    rotation: 0,
                    scale: 1,
                    style: {
                        fontSize: parseInt(opts.labelFontSize || '11') * dpr,
                        fontFamily: defaultFontFamily,
                        color,
                        align: 'center',
                        baseline: 'middle'
                    },
                    pickable: false
                });
                continue;
            }

            const band = this.bandById.get(id);
            if (band && band.opts.label) {
                const opts = band.opts;
                const label = opts.label;
                if (!label) continue;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const t = opts.labelAlign === 'start' ? 0.2 : opts.labelAlign === 'end' ? 0.8 : 0.5;
                const x = opts.axis === 'x'
                    ? opts.min + (opts.max - opts.min) * t
                    : xmin + xSpan * 0.5;
                const y = opts.axis === 'y'
                    ? opts.min + (opts.max - opts.min) * t
                    : ymin + ySpan * 0.5;
                const px = this.dataToPixelX(x, projection);
                const py = this.dataToPixelY(y, projection);
                const color = this.parseColor(opts.labelColor || '#000');
                entries.push({
                    id: `${id}-label`,
                    text: label,
                    x: px,
                    y: py,
                    rotation: 0,
                    scale: 1,
                    style: {
                        fontSize: parseInt(opts.labelFontSize || '11') * dpr,
                        fontFamily: defaultFontFamily,
                        color,
                        align: 'center',
                        baseline: 'middle'
                    },
                    pickable: false
                });
                continue;
            }

            const box = this.boxById.get(id);
            if (box && box.opts.label) {
                const opts = box.opts;
                const label = opts.label;
                if (!label) continue;
                if (opts.visible === false) continue;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const t = opts.labelAlign === 'start' ? 0.25 : opts.labelAlign === 'end' ? 0.75 : 0.5;
                const x = opts.xmin + (opts.xmax - opts.xmin) * t;
                const y = opts.ymin + (opts.ymax - opts.ymin) * 0.5;
                const px = this.dataToPixelX(x, projection);
                const py = this.dataToPixelY(y, projection);
                const color = this.parseColor(opts.labelColor || '#000');
                entries.push({
                    id: `${id}-label`,
                    text: label,
                    x: px,
                    y: py,
                    rotation: 0,
                    scale: 1,
                    style: {
                        fontSize: parseInt(opts.labelFontSize || '11') * dpr,
                        fontFamily: defaultFontFamily,
                        color,
                        align: 'center',
                        baseline: 'middle'
                    },
                    pickable: false
                });
                continue;
            }

            const path = this.pathById.get(id);
            if (path && path.opts.label) {
                const opts = path.opts;
                const label = opts.label;
                if (!label) continue;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const pts = this.getPathInterpolatedPoints(opts);
                if (pts.length === 0) continue;
                const mid = pts[Math.floor(pts.length * 0.5)];
                const pp = coordToPixel(mid.x, mid.y, opts.ref ?? 'data');
                const color = this.parseColor(opts.labelColor || opts.color || '#000');
                entries.push({
                    id: `${id}-label`,
                    text: label,
                    x: pp.x,
                    y: pp.y,
                    rotation: 0,
                    scale: 1,
                    style: {
                        fontSize: parseInt(opts.labelFontSize || '11') * dpr,
                        fontFamily: defaultFontFamily,
                        color,
                        align: 'center',
                        baseline: 'middle'
                    },
                    pickable: false
                });
                continue;
            }

            const callout = this.calloutById.get(id);
            if (callout) {
                const opts = callout.opts;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const tp = coordToPixel(opts.textX, opts.textY, opts.textRef ?? 'data');
                const color = this.parseColor(opts.color || '#000');
                if (opts.opacity !== undefined) color[3] *= opts.opacity;
                entries.push({
                    id: `${id}-text`,
                    text: opts.text,
                    x: tp.x,
                    y: tp.y,
                    rotation: 0,
                    scale: 1,
                    style: {
                        fontSize: parseInt(opts.fontSize || '11') * dpr,
                        fontFamily: opts.fontFamily || defaultFontFamily,
                        color,
                        align: opts.align || 'center',
                        baseline: opts.baseline || 'middle'
                    },
                    pickable: false
                });
            }
        }

        this.textCacheKey = cacheKey;
        this.textCacheEntries = entries;
        return entries;
    }

    toTextEntries(canvasWidth: number, canvasHeight: number, dpr: number = 1): import('../text/types').TextEntry[] {
        return this.toGpuTextEntries(canvasWidth, canvasHeight, dpr);
    }

    /**
     * Convert shape annotations to GPU-compatible format.
     */
    toGpuShapes(dpr: number = 1): import('./annotation_shape_compiler').AnnotationShape[] {
        if (this.disposed || this.axis.isDisposed?.()) return [];

        // Keep text boxes stable during normal pan/zoom and only drop them under
        // interaction LOD when annotation count is high.
        const skipPixelBoxes = this.interactionLod && this.texts.length > this.lodPolicy.textThreshold;
        const rect = this.getContainerRect();
        const p = this.buildProjection(rect);
        const xmin = this.axis.limits.xmin.get();
        const xmax = this.axis.limits.xmax.get();
        const ymin = this.axis.limits.ymin.get();
        const ymax = this.axis.limits.ymax.get();
        const cacheKey = [
            this.shapeCacheVersion,
            dpr,
            this.interactionLod ? 1 : 0,
            skipPixelBoxes ? 1 : 0,
            rect.width,
            rect.height,
            xmin,
            xmax,
            ymin,
            ymax
        ].join('|');

        if (cacheKey === this.shapeCacheKey) {
            this.perfStats.shapeCacheHits += 1;
            return this.shapeCacheEntries;
        }
        this.perfStats.shapeCacheMisses += 1;

        const shapes: import('./annotation_shape_compiler').AnnotationShape[] = [];

        // Iterate in order to maintain z-depth
        for (const id of this.store.getOrder()) {
            // Check Bands
            const band = this.bandById.get(id);
            if (band) {
                const { opts } = band;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const color = this.parseColor(opts.color || '#3498db');
                shapes.push({
                    id: opts.id || `band-${Math.random().toString(36).substr(2, 9)}`,
                    type: 'band',
                    direction: opts.axis === 'x' ? 'vertical' : 'horizontal',
                    min: opts.min,
                    max: opts.max,
                    color,
                    opacity: opts.opacity,
                    batchGroup: opts.batchGroup
                });
                continue;
            }

            // Check Boxes
            const box = this.boxById.get(id);
            if (box) {
                const { opts } = box;
                if (opts.visible === false) continue;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const color = this.parseColor(opts.color || '#2ecc71');
                const borderColor = opts.edgeColor ? this.parseColor(opts.edgeColor) : undefined;
                shapes.push({
                    id: opts.id || `box-${Math.random().toString(36).substr(2, 9)}`,
                    type: 'box',
                    x1: opts.xmin,
                    y1: opts.ymin,
                    x2: opts.xmax,
                    y2: opts.ymax,
                    fillColor: [color[0], color[1], color[2], opts.opacity ?? 0.3],
                    borderColor,
                    borderWidth: opts.edgeWidth,
                    batchGroup: opts.batchGroup
                });
                continue;
            }

            // Check Lines
            const line = this.lineById.get(id);
            if (line) {
                const { opts } = line;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const color = this.parseColor(opts.color || '#e74c3c');
                shapes.push({
                    id: opts.id || `line-${Math.random().toString(36).substr(2, 9)}`,
                    type: 'line',
                    x1: opts.x1,
                    y1: opts.y1,
                    x2: opts.x2,
                    y2: opts.y2,
                    color: [color[0], color[1], color[2], opts.opacity ?? 1],
                    width: opts.width,
                    arrowStart: opts.arrowStart,
                    arrowEnd: opts.arrowEnd,
                    batchGroup: opts.batchGroup
                });
                continue;
            }

            const path = this.pathById.get(id);
            if (path) {
                const { opts } = path;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const pts = this.getPathInterpolatedPoints(opts);
                if (pts.length < 2) continue;
                const color = this.parseColor(opts.color || '#0ea5e9');
                const alpha = opts.opacity ?? 1;
                const ref = opts.ref ?? 'data';

                const toDataPoint = (pt: PathPoint): PathPoint => {
                    if (ref === 'data') return pt;
                    const lp = this.coordToLocalPixel(pt.x, pt.y, ref, p, rect.width, rect.height);
                    return this.localPixelToCoord(lp.x, lp.y, 'data', p, rect.width, rect.height);
                };

                for (let i = 0; i < pts.length - 1; i++) {
                    const a = toDataPoint(pts[i]);
                    const b = toDataPoint(pts[i + 1]);
                    shapes.push({
                        id: `${opts.id || id}-seg-${i}`,
                        type: 'line',
                        x1: a.x,
                        y1: a.y,
                        x2: b.x,
                        y2: b.y,
                        color: [color[0], color[1], color[2], alpha],
                        width: opts.width ?? 2,
                        arrowStart: false,
                        arrowEnd: false,
                        batchGroup: opts.batchGroup
                    });
                }
                if (opts.closed) {
                    const a = toDataPoint(pts[pts.length - 1]);
                    const b = toDataPoint(pts[0]);
                    shapes.push({
                        id: `${opts.id || id}-seg-close`,
                        type: 'line',
                        x1: a.x,
                        y1: a.y,
                        x2: b.x,
                        y2: b.y,
                        color: [color[0], color[1], color[2], alpha],
                        width: opts.width ?? 2,
                        arrowStart: false,
                        arrowEnd: false,
                        batchGroup: opts.batchGroup
                    });
                }
                continue;
            }

            // Check Texts (for Backgrounds)
            const text = this.textById.get(id);
            if (text) {
                if (skipPixelBoxes) continue;
                const { opts } = text;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;

                const defaultBg = '#ffffff';
                const defaultBgOpacity = 0.8;
                const defaultBorder = '#cccccc';
                const defaultBorderWidth = 1;

                const bgStr = opts.bgColor || defaultBg;
                const bgOpacity = opts.bgOpacity ?? defaultBgOpacity;
                const borderStr = opts.borderColor || defaultBorder;
                const borderWidth = opts.borderWidth ?? defaultBorderWidth;

                const layout = opts.id ? this.textLayoutById.get(opts.id) : undefined;
                const w = (opts.width || layout?.computedWidth || 0) * dpr;
                const h = (opts.height || layout?.computedHeight || 0) * dpr;

                if ((bgOpacity <= 0 && borderWidth <= 0) || w <= 0 || h <= 0) {
                    continue;
                }

                const color = this.parseColor(bgStr);
                color[3] *= bgOpacity;
                const borderColor = this.parseColor(borderStr);

                const centerOverride = opts.id ? this.textCenterOverrideById.get(opts.id) : undefined;
                const domCenter = centerOverride ?? this.getTextCenterLocalPx(text, rect);
                const centerX = domCenter ? domCenter.x * dpr : opts.x;
                const centerY = domCenter ? domCenter.y * dpr : opts.y;
                const centerRef: CoordRef = domCenter ? 'pixel' : (opts.ref ?? 'data');

                shapes.push({
                    id: (opts.id || 'text-bg') + '-bg',
                    type: 'pixel-box',
                    x: centerX,
                    y: centerY,
                    ref: centerRef,
                    width: w,
                    height: h,
                    rotation: opts.rotation,
                    fillColor: color,
                    borderColor: borderColor,
                    borderWidth: borderWidth,
                    disableSnap: !!centerOverride,
                    boxStyle: opts.boxStyle,
                    rounding: opts.rounding,
                    toothSize: opts.toothSize,
                    useAnalytic: opts.useAnalytic !== false,
                    batchGroup: opts.batchGroup
                });
                continue;
            }

            const callout = this.calloutById.get(id);
            if (callout) {
                const { opts } = callout;
                if (this._layerManager && opts.id && !this._layerManager.isVisible(opts.id)) continue;
                const targetPx = this.coordToLocalPixel(
                    opts.targetX,
                    opts.targetY,
                    opts.targetRef ?? 'data',
                    p,
                    rect.width,
                    rect.height
                );
                const textPx = this.coordToLocalPixel(
                    opts.textX,
                    opts.textY,
                    opts.textRef ?? 'data',
                    p,
                    rect.width,
                    rect.height
                );
                const targetData = this.localPixelToCoord(targetPx.x, targetPx.y, 'data', p, rect.width, rect.height);
                const textData = this.localPixelToCoord(textPx.x, textPx.y, 'data', p, rect.width, rect.height);
                const color = this.parseColor(opts.lineColor || opts.color || '#333');
                shapes.push({
                    id: `${opts.id || id}-leader`,
                    type: 'line',
                    x1: targetData.x,
                    y1: targetData.y,
                    x2: textData.x,
                    y2: textData.y,
                    color: [color[0], color[1], color[2], opts.lineOpacity ?? 1],
                    width: opts.lineWidth ?? 2,
                    arrowStart: false,
                    arrowEnd: opts.arrowEnd !== false,
                    batchGroup: opts.batchGroup
                });
                continue;
            }
        }

        this.shapeCacheKey = cacheKey;
        this.shapeCacheEntries = shapes;
        return shapes;
    }

    toShapes(dpr: number = 1): import('./annotation_shape_compiler').AnnotationShape[] {
        return this.toGpuShapes(dpr);
    }

    private parseColor(color: string): [number, number, number, number] {
        if (!color) return [0, 0, 0, 0];
        color = color.trim().toLowerCase();

        if (color.startsWith('#')) {
            const hex = color.slice(1);
            if (hex.length === 3) {
                const r = parseInt(hex[0] + hex[0], 16) / 255;
                const g = parseInt(hex[1] + hex[1], 16) / 255;
                const b = parseInt(hex[2] + hex[2], 16) / 255;
                return [r, g, b, 1];
            } else if (hex.length === 6) {
                const r = parseInt(hex.substring(0, 2), 16) / 255;
                const g = parseInt(hex.substring(2, 4), 16) / 255;
                const b = parseInt(hex.substring(4, 6), 16) / 255;
                return [r, g, b, 1];
            } else if (hex.length === 8) {
                const r = parseInt(hex.substring(0, 2), 16) / 255;
                const g = parseInt(hex.substring(2, 4), 16) / 255;
                const b = parseInt(hex.substring(4, 6), 16) / 255;
                const a = parseInt(hex.substring(6, 8), 16) / 255;
                return [r, g, b, a];
            }
        }

        if (color.startsWith('rgb')) {
            const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
            if (match) {
                return [
                    parseInt(match[1]) / 255,
                    parseInt(match[2]) / 255,
                    parseInt(match[3]) / 255,
                    match[4] ? parseFloat(match[4]) : 1
                ];
            }
        }

        const names: Record<string, [number, number, number, number]> = {
            white: [1, 1, 1, 1],
            black: [0, 0, 0, 1],
            gray: [0.5, 0.5, 0.5, 1],
            grey: [0.5, 0.5, 0.5, 1],
            yellow: [1, 1, 0, 1],
            red: [1, 0, 0, 1],
            green: [0, 1, 0, 1],
            blue: [0, 0, 1, 1],
            transparent: [0, 0, 0, 0]
        };
        if (names[color]) return names[color];

        return [0, 0, 0, 0];
    }

    private distancePointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const len2 = dx * dx + dy * dy;
        if (len2 <= 1e-12) {
            return Math.hypot(px - x1, py - y1);
        }
        const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
        const cx = x1 + t * dx;
        const cy = y1 + t * dy;
        return Math.hypot(px - cx, py - cy);
    }

    private getLineScreenGeometry(
        opts: LineAnnotationOptions,
        rect: DOMRect,
        p: ReturnType<AnnotationManager['buildProjection']>
    ): { x1: number; y1: number; x2: number; y2: number } {
        const x1 = rect.left + this.dataToPixelX(opts.x1, p);
        const y1 = rect.top + this.dataToPixelY(opts.y1, p);
        const x2 = rect.left + this.dataToPixelX(opts.x2, p);
        const y2 = rect.top + this.dataToPixelY(opts.y2, p);
        return { x1, y1, x2, y2 };
    }

    private getCalloutScreenGeometry(
        opts: CalloutAnnotationOptions,
        rect: DOMRect,
        p: ReturnType<AnnotationManager['buildProjection']>
    ): { x1: number; y1: number; x2: number; y2: number } {
        const target = this.coordToLocalPixel(opts.targetX, opts.targetY, opts.targetRef ?? 'data', p, rect.width, rect.height);
        const text = this.coordToLocalPixel(opts.textX, opts.textY, opts.textRef ?? 'data', p, rect.width, rect.height);
        return {
            x1: rect.left + target.x,
            y1: rect.top + target.y,
            x2: rect.left + text.x,
            y2: rect.top + text.y
        };
    }

    private getPathScreenDistanceAndEndpoint(
        opts: PathAnnotationOptions,
        px: number,
        py: number,
        rect: DOMRect,
        p: ReturnType<AnnotationManager['buildProjection']>
    ): { dist: number; endpoint: 'start' | 'end' | null; screenPoints: PathPoint[] } {
        const screenPoints = this.getPathScreenPoints(opts, rect, p);
        if (screenPoints.length === 0) {
            return { dist: Number.POSITIVE_INFINITY, endpoint: null, screenPoints };
        }
        if (screenPoints.length === 1) {
            const d = Math.hypot(px - screenPoints[0].x, py - screenPoints[0].y);
            return { dist: d, endpoint: 'start', screenPoints };
        }

        let dist = Number.POSITIVE_INFINITY;
        for (let i = 0; i < screenPoints.length - 1; i++) {
            const a = screenPoints[i];
            const b = screenPoints[i + 1];
            dist = Math.min(dist, this.distancePointToSegment(px, py, a.x, a.y, b.x, b.y));
        }
        if (opts.closed) {
            const a = screenPoints[screenPoints.length - 1];
            const b = screenPoints[0];
            dist = Math.min(dist, this.distancePointToSegment(px, py, a.x, a.y, b.x, b.y));
        }

        const dStart = Math.hypot(px - screenPoints[0].x, py - screenPoints[0].y);
        const dEnd = Math.hypot(px - screenPoints[screenPoints.length - 1].x, py - screenPoints[screenPoints.length - 1].y);
        const endpoint = dStart <= dEnd ? 'start' : 'end';
        return { dist, endpoint, screenPoints };
    }

    private cellKey(cx: number, cy: number): string {
        return `${cx}:${cy}`;
    }

    private pushToHitGrid(id: string, left: number, top: number, right: number, bottom: number): void {
        const size = this.hitCellSizePx;
        const x0 = Math.floor(left / size);
        const x1 = Math.floor(right / size);
        const y0 = Math.floor(top / size);
        const y1 = Math.floor(bottom / size);
        for (let cy = y0; cy <= y1; cy++) {
            for (let cx = x0; cx <= x1; cx++) {
                const key = this.cellKey(cx, cy);
                const bucket = this.hitGrid.get(key);
                if (bucket) bucket.push(id);
                else this.hitGrid.set(key, [id]);
            }
        }
    }

    private addHitBounds(id: string, bounds: HitBounds): void {
        if (!Number.isFinite(bounds.left) || !Number.isFinite(bounds.right) ||
            !Number.isFinite(bounds.top) || !Number.isFinite(bounds.bottom)) {
            return;
        }
        if (bounds.right < bounds.left || bounds.bottom < bounds.top) return;
        this.hitBoundsById.set(id, bounds);
        this.pushToHitGrid(id, bounds.left, bounds.top, bounds.right, bounds.bottom);
    }

    private rebuildHitIndex(): void {
        if (!this.hitIndexDirty) return;
        const t0 = performance.now();
        this.hitIndexDirty = false;
        this.hitBoundsById.clear();
        this.hitGrid.clear();

        const rect = this.getContainerRect();
        const p = this.buildProjection(rect);
        const orderedFrontToBack = [...this.store.getOrder()].reverse();

        for (const id of orderedFrontToBack) {
            const text = this.textById.get(id);
            if (text) {
                if (this._layerManager && text.opts.id && !this._layerManager.isVisible(text.opts.id)) continue;
                const r = text.el.getBoundingClientRect();
                this.addHitBounds(id, { type: 'text', left: r.left, top: r.top, right: r.right, bottom: r.bottom });
                continue;
            }

            const band = this.bandById.get(id);
            if (band) {
                if (this._layerManager && band.opts.id && !this._layerManager.isVisible(band.opts.id)) continue;
                const r = band.el.getBoundingClientRect();
                const threshold = 15;
                this.addHitBounds(id, {
                    type: 'band',
                    left: r.left - threshold,
                    top: r.top - threshold,
                    right: r.right + threshold,
                    bottom: r.bottom + threshold
                });
                continue;
            }

            const box = this.boxById.get(id);
            if (box) {
                if (box.el.style.display === 'none') continue;
                const r = box.el.getBoundingClientRect();
                this.addHitBounds(id, { type: 'box', left: r.left, top: r.top, right: r.right, bottom: r.bottom });
                continue;
            }

            const line = this.lineById.get(id);
            if (line) {
                if (this._layerManager && line.opts.id && !this._layerManager.isVisible(line.opts.id)) continue;
                const g = this.getLineScreenGeometry(line.opts, rect, p);
                const threshold = Math.max(12, (line.opts.width ?? 2) * 2 + 2);
                this.addHitBounds(id, {
                    type: 'line',
                    left: Math.min(g.x1, g.x2) - threshold,
                    top: Math.min(g.y1, g.y2) - threshold,
                    right: Math.max(g.x1, g.x2) + threshold,
                    bottom: Math.max(g.y1, g.y2) + threshold
                });
                continue;
            }

            const callout = this.calloutById.get(id);
            if (callout) {
                if (this._layerManager && callout.opts.id && !this._layerManager.isVisible(callout.opts.id)) continue;
                const g = this.getCalloutScreenGeometry(callout.opts, rect, p);
                const threshold = Math.max(6, (callout.opts.lineWidth ?? 2) * 2 + 2);
                this.addHitBounds(id, {
                    type: 'callout',
                    left: Math.min(g.x1, g.x2) - threshold,
                    top: Math.min(g.y1, g.y2) - threshold,
                    right: Math.max(g.x1, g.x2) + threshold,
                    bottom: Math.max(g.y1, g.y2) + threshold
                });
                continue;
            }

            const path = this.pathById.get(id);
            if (path) {
                if (this._layerManager && path.opts.id && !this._layerManager.isVisible(path.opts.id)) continue;
                const points = this.getPathScreenPoints(path.opts, rect, p);
                if (points.length === 0) continue;
                const threshold = Math.max(8, (path.opts.width ?? 2) * 2 + 2);
                let left = Number.POSITIVE_INFINITY;
                let right = Number.NEGATIVE_INFINITY;
                let top = Number.POSITIVE_INFINITY;
                let bottom = Number.NEGATIVE_INFINITY;
                for (const pt of points) {
                    left = Math.min(left, pt.x);
                    right = Math.max(right, pt.x);
                    top = Math.min(top, pt.y);
                    bottom = Math.max(bottom, pt.y);
                }
                this.addHitBounds(id, {
                    type: 'path',
                    left: left - threshold,
                    top: top - threshold,
                    right: right + threshold,
                    bottom: bottom + threshold
                });
            }
        }
        this.perfStats.hitRebuilds += 1;
        this.perfStats.lastHitRebuildMs = performance.now() - t0;
    }

    private getHitCandidates(px: number, py: number): string[] {
        this.rebuildHitIndex();
        const cx = Math.floor(px / this.hitCellSizePx);
        const cy = Math.floor(py / this.hitCellSizePx);
        const raw = this.hitGrid.get(this.cellKey(cx, cy)) ?? [];
        const out = raw.length <= 1 ? raw : Array.from(new Set(raw));
        this.perfStats.hitQueries += 1;
        this.perfStats.hitCandidatesTotal += out.length;
        return out;
    }

    getAnnotationsAt(px: number, py: number): AnnotationHit | null {
        const rect = this.container.getBoundingClientRect();
        const p = this.buildProjection(rect);

        const candidates = this.getHitCandidates(px, py);
        for (const id of candidates) {
            const text = this.textById.get(id);
            if (text) {
                const r = text.el.getBoundingClientRect();
                if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
                    return { type: 'text', id, part: 'center' };
                }
                continue;
            }

            const band = this.bandById.get(id);
            if (band) {
                const r = band.el.getBoundingClientRect();
                const threshold = 15;
                const hit = px >= r.left - threshold && px <= r.right + threshold &&
                    py >= r.top - threshold && py <= r.bottom + threshold;
                if (!hit) continue;
                const part = this.getAnnotationPartAt(id, px, py);
                if (part !== 'center' || (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom)) {
                    return { type: 'band', id, part };
                }
                continue;
            }

            const box = this.boxById.get(id);
            if (box) {
                if (box.el.style.display === 'none') continue;
                const r = box.el.getBoundingClientRect();
                if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) {
                    const part = this.getAnnotationPartAt(id, px, py);
                    return { type: 'box', id, part };
                }
                continue;
            }

            const line = this.lineById.get(id);
            if (line) {
                const g = this.getLineScreenGeometry(line.opts, rect, p);
                const endpointThreshold = 12;
                const dStart = Math.hypot(px - g.x1, py - g.y1);
                const dEnd = Math.hypot(px - g.x2, py - g.y2);
                if (dStart <= endpointThreshold || dEnd <= endpointThreshold) {
                    return {
                        type: 'line',
                        id,
                        part: dStart <= dEnd ? 'start' : 'end'
                    };
                }
                const segThreshold = Math.max(6, (line.opts.width ?? 2) * 2 + 2);
                const dSeg = this.distancePointToSegment(px, py, g.x1, g.y1, g.x2, g.y2);
                if (dSeg <= segThreshold) {
                    return { type: 'line', id, part: 'center' };
                }
                continue;
            }

            const callout = this.calloutById.get(id);
            if (callout) {
                const g = this.getCalloutScreenGeometry(callout.opts, rect, p);
                const d = this.distancePointToSegment(px, py, g.x1, g.y1, g.x2, g.y2);
                if (d <= Math.max(6, (callout.opts.lineWidth ?? 2) * 2 + 2)) {
                    return { type: 'callout', id, part: 'center' };
                }
                continue;
            }

            const path = this.pathById.get(id);
            if (path) {
                const threshold = Math.max(6, (path.opts.width ?? 2) * 2 + 2);
                const hit = this.getPathScreenDistanceAndEndpoint(path.opts, px, py, rect, p);
                if (hit.dist <= threshold) {
                    const endpointThreshold = Math.max(10, threshold + 2);
                    if (!path.opts.closed && hit.endpoint && hit.screenPoints.length >= 2) {
                        const start = hit.screenPoints[0];
                        const end = hit.screenPoints[hit.screenPoints.length - 1];
                        const dStart = Math.hypot(px - start.x, py - start.y);
                        const dEnd = Math.hypot(px - end.x, py - end.y);
                        if (dStart <= endpointThreshold || dEnd <= endpointThreshold) {
                            return { type: 'path', id, part: dStart <= dEnd ? 'start' : 'end' };
                        }
                    }
                    return { type: 'path', id, part: 'center' };
                }
            }
        }
        return null;
    }

    getAnnotationPartAt(id: string, px: number, py: number) {
        let r: DOMRect | null = null;
        let type: 'band' | 'box' | 'text' | 'line' | null = null;
        let bandAxis: 'x' | 'y' | null = null;

        const text = this.textById.get(id);
        if (text) { r = text.el.getBoundingClientRect(); type = 'text'; }
        const band = this.bandById.get(id);
        if (band) { r = band.el.getBoundingClientRect(); type = 'band'; bandAxis = band.opts.axis; }
        const box = this.boxById.get(id);
        if (box) { r = box.el.getBoundingClientRect(); type = 'box'; }
        const line = this.lineById.get(id);
        if (line) {
            r = line.el.getBoundingClientRect();
            type = 'line';

            const rect = this.container.getBoundingClientRect();
            const p = this.buildProjection(rect);
            const g = this.getLineScreenGeometry(line.opts, rect, p);
            const endpointThreshold = 12;
            const dStart = Math.hypot(px - g.x1, py - g.y1);
            const dEnd = Math.hypot(px - g.x2, py - g.y2);
            if (dStart <= endpointThreshold || dEnd <= endpointThreshold) {
                return dStart <= dEnd ? 'start' : 'end';
            }

            const segThreshold = Math.max(6, (line.opts.width ?? 2) * 2 + 2);
            const dSeg = this.distancePointToSegment(px, py, g.x1, g.y1, g.x2, g.y2);
            if (dSeg <= segThreshold) return 'center';

            return 'center';
        }

        const callout = this.calloutById.get(id);
        if (callout) {
            const rect = this.container.getBoundingClientRect();
            const p = this.buildProjection(rect);
            const g = this.getCalloutScreenGeometry(callout.opts, rect, p);
            const d = this.distancePointToSegment(px, py, g.x1, g.y1, g.x2, g.y2);
            if (d <= Math.max(6, (callout.opts.lineWidth ?? 2) * 2 + 2)) return 'center';
            return 'center';
        }

        const path = this.pathById.get(id);
        if (path) {
            const rect = this.container.getBoundingClientRect();
            const p = this.buildProjection(rect);
            const threshold = Math.max(6, (path.opts.width ?? 2) * 2 + 2);
            const hit = this.getPathScreenDistanceAndEndpoint(path.opts, px, py, rect, p);
            if (hit.dist > threshold) return 'center';
            if (path.opts.closed) return 'center';
            if (hit.screenPoints.length < 2 || !hit.endpoint) return 'center';
            const endpointThreshold = Math.max(10, threshold + 2);
            const start = hit.screenPoints[0];
            const end = hit.screenPoints[hit.screenPoints.length - 1];
            const dStart = Math.hypot(px - start.x, py - start.y);
            const dEnd = Math.hypot(px - end.x, py - end.y);
            if (dStart <= endpointThreshold || dEnd <= endpointThreshold) {
                return dStart <= dEnd ? 'start' : 'end';
            }
            return 'center';
        }

        if (!r) return 'center';

        const threshold = 15;
        const nearL = Math.abs(px - r.left) < threshold;
        const nearR = Math.abs(px - r.right) < threshold;
        const nearT = Math.abs(py - r.top) < threshold;
        const nearB = Math.abs(py - r.bottom) < threshold;


        if (type === 'band') {
            if (bandAxis === 'x') {
                if (nearL) return 'left';
                if (nearR) return 'right';
            } else {
                if (nearT) return 'top';
                if (nearB) return 'bottom';
            }
        } else if (type === 'box') {
            if (nearL && nearT) return 'tl';
            if (nearR && nearT) return 'tr';
            if (nearL && nearB) return 'bl';
            if (nearR && nearB) return 'br';
            if (nearL) return 'left';
            if (nearR) return 'right';
            if (nearT) return 'top';
            if (nearB) return 'bottom';
        }

        return 'center';
    }

    public getAll() {
        // Return in order
        const list: { id: string, type: 'text' | 'band' | 'box' | 'line' | 'callout' | 'path', name: string }[] = [];

        // Reverse order for "Front to Back" list listing?
        // Usually, Front = End of Array.
        // List shows "Front to Back", so we should reverse the order array.
        const reversed = [...this.store.getOrder()].reverse();

        for (const id of reversed) {
            const t = this.textById.get(id);
            if (t) { list.push({ id, type: 'text', name: `Text: ${t.opts.text.substring(0, 15)}...` }); continue; }

            const b = this.bandById.get(id);
            if (b) { list.push({ id, type: 'band', name: `${b.opts.axis.toUpperCase()}-Band` }); continue; }

            const box = this.boxById.get(id);
            if (box) { list.push({ id, type: 'box', name: 'Inset Source Box' }); continue; }

            const line = this.lineById.get(id);
            if (line) { list.push({ id, type: 'line', name: 'Line / Arrow' }); continue; }

            const callout = this.calloutById.get(id);
            if (callout) { list.push({ id, type: 'callout', name: 'Callout' }); continue; }

            const path = this.pathById.get(id);
            if (path) { list.push({ id, type: 'path', name: 'Path / Polyline' }); continue; }
        }
        return list;
    }

    public getOrderedIds(): string[] {
        return [...this.store.getOrder()];
    }

    public exportSnapshot(): AnnotationSnapshotV2 {
        return exportAnnotationSnapshot(this);
    }

    public importSnapshot(payload: unknown, options?: AnnotationImportOptions): AnnotationImportResult {
        this.beginBatch();
        try {
            return importAnnotationSnapshot(this, payload, options);
        } finally {
            this.endBatch();
        }
    }

    public toDomEditNodes(): HTMLElement[] {
        const nodes: HTMLElement[] = [];
        for (const item of this.texts) nodes.push(item.el);
        for (const item of this.bands) nodes.push(item.el);
        for (const item of this.boxes) nodes.push(item.el);
        for (const item of this.lines) nodes.push(item.el);
        for (const item of this.callouts) {
            nodes.push(item.lineEl);
            nodes.push(item.textEl);
        }
        for (const item of this.paths) nodes.push(item.svgEl as unknown as HTMLElement);
        return nodes;
    }

    private buildProjection(rect: DOMRect) {
        const vp = this.axis.viewport;
        const margins = this.axis.margins;

        const containerX = rect.width * vp.x;
        const containerY = rect.height * vp.y;
        const containerW = rect.width * vp.w;
        const containerH = rect.height * vp.h;

        const plotLeft = containerX + margins.left;
        const plotRight = containerX + containerW - margins.right;
        const plotTop = containerY + margins.top;
        const plotBottom = containerY + containerH - margins.bottom;
        const plotWidth = plotRight - plotLeft;
        const plotHeight = plotBottom - plotTop;

        const xmin = this.axis.limits.xmin.get();
        const xmax = this.axis.limits.xmax.get();
        const ymin = this.axis.limits.ymin.get();
        const ymax = this.axis.limits.ymax.get();

        const txmin = transformValue(xmin, this.axis.xScale, this.axis.xLinearThresh);
        const txmax = transformValue(xmax, this.axis.xScale, this.axis.xLinearThresh);
        const tymin = transformValue(ymin, this.axis.yScale, this.axis.yLinearThresh);
        const tymax = transformValue(ymax, this.axis.yScale, this.axis.yLinearThresh);

        return {
            plotLeft,
            plotRight,
            plotTop,
            plotBottom,
            plotWidth,
            plotHeight,
            xmin,
            xmax,
            ymin,
            ymax,
            txmin,
            txmax,
            tymin,
            tymax
        };
    }

    private toNormX(x: number, p: ReturnType<AnnotationManager['buildProjection']>): number {
        const tx = transformValue(x, this.axis.xScale, this.axis.xLinearThresh);
        const denom = p.txmax - p.txmin;
        if (!Number.isFinite(tx) || !Number.isFinite(denom) || Math.abs(denom) < 1e-12) return 0.5;
        return (tx - p.txmin) / denom;
    }

    private toNormY(y: number, p: ReturnType<AnnotationManager['buildProjection']>): number {
        const ty = transformValue(y, this.axis.yScale, this.axis.yLinearThresh);
        const denom = p.tymax - p.tymin;
        if (!Number.isFinite(ty) || !Number.isFinite(denom) || Math.abs(denom) < 1e-12) return 0.5;
        return (ty - p.tymin) / denom;
    }

    private dataToPixelX(x: number, p: ReturnType<AnnotationManager['buildProjection']>): number {
        return p.plotLeft + this.toNormX(x, p) * p.plotWidth;
    }

    private dataToPixelY(y: number, p: ReturnType<AnnotationManager['buildProjection']>): number {
        return p.plotBottom - this.toNormY(y, p) * p.plotHeight;
    }

    private coordToLocalPixel(
        x: number,
        y: number,
        ref: CoordRef,
        p: ReturnType<AnnotationManager['buildProjection']>,
        fullWidth: number,
        fullHeight: number
    ): { x: number; y: number } {
        if (ref === 'axes') {
            return {
                x: p.plotLeft + x * p.plotWidth,
                y: p.plotBottom - y * p.plotHeight
            };
        }
        if (ref === 'figure') {
            return {
                x: x * fullWidth,
                y: (1 - y) * fullHeight
            };
        }
        if (ref === 'pixel') {
            return { x, y };
        }
        return {
            x: this.dataToPixelX(x, p),
            y: this.dataToPixelY(y, p)
        };
    }

    private localPixelToCoord(
        px: number,
        py: number,
        ref: CoordRef,
        p: ReturnType<AnnotationManager['buildProjection']>,
        fullWidth: number,
        fullHeight: number
    ): { x: number; y: number } {
        if (ref === 'axes') {
            return {
                x: (px - p.plotLeft) / p.plotWidth,
                y: (p.plotBottom - py) / p.plotHeight
            };
        }
        if (ref === 'figure') {
            return {
                x: px / fullWidth,
                y: 1 - (py / fullHeight)
            };
        }
        if (ref === 'pixel') {
            return { x: px, y: py };
        }

        const relX = (px - p.plotLeft) / p.plotWidth;
        const relY = (p.plotBottom - py) / p.plotHeight;
        const tx = p.txmin + relX * (p.txmax - p.txmin);
        const ty = p.tymin + relY * (p.tymax - p.tymin);
        return {
            x: inverseTransformValue(tx, this.axis.xScale, this.axis.xLinearThresh),
            y: inverseTransformValue(ty, this.axis.yScale, this.axis.yLinearThresh)
        };
    }

    pixelToData(px: number, py: number, rectOverride?: DOMRect) {
        const rect = rectOverride ?? this.getContainerRect();
        const p = this.buildProjection(rect);
        return this.localPixelToCoord(px - rect.left, py - rect.top, 'data', p, rect.width, rect.height);
    }

    pixelToCoord(px: number, py: number, ref: CoordRef, rectOverride?: DOMRect) {
        const rect = rectOverride ?? this.getContainerRect();
        const p = this.buildProjection(rect);
        return this.localPixelToCoord(px - rect.left, py - rect.top, ref, p, rect.width, rect.height);
    }

    update() {
        if (this.disposed || this.axis.isDisposed?.()) return;
        const rect = this.getContainerRect();
        const p = this.buildProjection(rect);
        const plotLeft = p.plotLeft;
        const plotTop = p.plotTop;
        const plotBottom = p.plotBottom;
        const plotWidth = p.plotWidth;
        const plotHeight = p.plotHeight;

        // Helper to ensure element is in correct layer
        const checkLayer = (el: HTMLElement, opts: { layer?: string }) => {
            const desiredLayer = this.getLayer(opts.layer || 'front') || this.getLayer('front');
            if (desiredLayer && el.parentElement !== desiredLayer.el) {
                desiredLayer.el.appendChild(el);
            }
        };

        for (const item of this.texts) {
            const { opts, el } = item;
            checkLayer(el, opts);

            // Layer Visibility Check
            const isVisible = (!this._layerManager || !opts.id || this._layerManager.isVisible(opts.id));
            if (!isVisible) {
                el.style.display = 'none';
                continue;
            } else {
                el.style.display = 'block';
                // Cache dimensions for GPU box rendering
                const layout = this.textLayoutById.get(opts.id!);
                const prevW = layout?.computedWidth ?? 0;
                const prevH = layout?.computedHeight ?? 0;
                let w = opts.width ?? prevW ?? 0;
                let h = opts.height ?? prevH ?? 0;
                const needsMeasure = layout?.needsMeasure === true;

                if (needsMeasure || (!opts.width && !opts.height && (w === 0 || h === 0))) {
                    w = el.offsetWidth;
                    h = el.offsetHeight;
                    if (layout) layout.needsMeasure = false;
                }

                // Fallback for initial render (before layout or if hidden)
                if (w === 0 || h === 0) {
                    const textLen = (item.opts.text || '').length;
                    w = w || (item.opts.width) || (textLen * 8 + 16); // Estimate
                    h = h || (item.opts.height) || 24;
                }

                if (layout) {
                    layout.computedWidth = w;
                    layout.computedHeight = h;
                }
                if (w !== prevW || h !== prevH) {
                    this.invalidateShapeCache(true);
                }
            }

            const centerOverride = opts.id ? this.textCenterOverrideById.get(opts.id) : undefined;
            const pt = centerOverride
                ? { x: centerOverride.x, y: centerOverride.y }
                : this.coordToLocalPixel(opts.x, opts.y, opts.ref ?? 'data', p, rect.width, rect.height);
            const px = pt.x;
            const py = pt.y;

            el.style.left = `${px}px`;
            el.style.top = `${py}px`;
            const rot = opts.rotation || 0;
            el.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;

            const isEditing = this.selectedTextId === opts.id;
            el.style.opacity = isEditing ? '1' : '0';
            // el.style.opacity = '1';
            const interactive = opts.interactive !== false;
            el.style.pointerEvents = interactive ? 'auto' : 'none';
        }

        // Trigger UI Sync
        this.axis.styleVersion.set(this.axis.styleVersion.get() + 1);

        // Ensure figure re-renders if it exists
        this.axis.figure?.requestRender?.();

        for (const item of this.bands) {
            const { opts, el, lLine, rLine } = item;
            checkLayer(el, opts);

            // Layer Visibility Check
            const isVisible = (!this._layerManager || !opts.id || this._layerManager.isVisible(opts.id));
            if (!isVisible) {
                el.style.display = 'none';
                if (lLine) lLine.style.display = 'none';
                if (rLine) rLine.style.display = 'none';
                continue;
            } else {
                el.style.display = 'block';
                // Lines are handled below logic
            }

            // Apply Styles dynamically
            el.style.backgroundColor = opts.color || 'yellow';
            el.style.opacity = (opts.opacity ?? 0.2).toString();
            el.style.pointerEvents = 'auto';

            if (opts.axis === 'x') {
                const x0rel = this.toNormX(opts.min, p);
                const x1rel = this.toNormX(opts.max, p);
                const l = Math.max(0, Math.min(1, Math.min(x0rel, x1rel)));
                const r = Math.max(0, Math.min(1, Math.max(x0rel, x1rel)));
                el.style.left = `${plotLeft + l * plotWidth}px`;
                el.style.top = `${plotTop}px`;
                el.style.width = `${Math.max(1, (r - l) * plotWidth)}px`;
                el.style.height = `${plotHeight}px`;

                if (lLine && rLine) {
                    const ec = opts.edgeColor || '#FF9900';
                    const ew = (opts.edgeWidth ?? 2) + 'px';

                    const showL = opts.edgeWidth !== 0 && Math.min(x0rel, x1rel) >= 0 && Math.min(x0rel, x1rel) <= 1;
                    const showR = opts.edgeWidth !== 0 && Math.max(x0rel, x1rel) >= 0 && Math.max(x0rel, x1rel) <= 1;

                    lLine.style.left = '0px';
                    lLine.style.top = '0px';
                    lLine.style.width = ew;
                    lLine.style.height = '100%';
                    lLine.style.display = showL ? 'block' : 'none';
                    lLine.style.backgroundColor = ec;

                    rLine.style.left = `calc(100% - ${ew})`;
                    rLine.style.top = '0px';
                    rLine.style.width = ew;
                    rLine.style.height = '100%';
                    rLine.style.display = showR ? 'block' : 'none';
                    rLine.style.backgroundColor = ec;
                }
            } else {
                const y0rel = this.toNormY(opts.min, p);
                const y1rel = this.toNormY(opts.max, p);
                const b = Math.max(0, Math.min(1, Math.min(y0rel, y1rel)));
                const t = Math.max(0, Math.min(1, Math.max(y0rel, y1rel)));
                const s_min = plotBottom - b * plotHeight;
                const s_max = plotBottom - t * plotHeight;
                el.style.left = `${plotLeft}px`;
                el.style.top = `${s_max}px`;
                el.style.width = `${plotWidth}px`;
                el.style.height = `${Math.max(1, s_min - s_max)}px`;

                if (lLine && rLine) {
                    const ec = opts.edgeColor || '#FF9900';
                    const ew = (opts.edgeWidth ?? 2) + 'px';

                    // For Y Axis, "lLine" is Bottom (min y), "rLine" is Top (max y) visually if we map to logic?
                    // Wait, code says: lLine top=0, height=ew (Top Border?), rLine top=100%, height=ew (Bottom Border?)
                    // In previous code:
                    // lLine: top=0, height=ew -> Top Edge of Band (Max Y physically if inverted? No, s_max is Top)
                    // rLine: top=100%, height=ew -> Bottom Edge of Band

                    // y0rel, y1rel. 0 is min Y (bottom), 1 is max Y (top).
                    // In DOM: plotBottom is high pixel value (low Y), plotTop is low pixel value (high Y).
                    // Logic: s_max = plotBottom - t * plotHeight. t is Max Rel Y. So s_max is the Top pixel.
                    // So Top Edge corresponds to Max Rel Y.
                    // s_min = plotBottom - b * plotHeight. b is Min Rel Y. s_min is Bottom pixel.

                    // lLine is at Top (0px relative to el). Corresponds to Max Rel Y.
                    // rLine is at Bottom (100% relative to el). Corresponds to Min Rel Y.

                    const relMax = Math.max(y0rel, y1rel);
                    const relMin = Math.min(y0rel, y1rel);

                    const showTop = opts.edgeWidth !== 0 && relMax >= 0 && relMax <= 1;
                    const showBottom = opts.edgeWidth !== 0 && relMin >= 0 && relMin <= 1;

                    lLine.style.left = '0px';
                    lLine.style.top = '0px';
                    lLine.style.width = '100%';
                    lLine.style.height = ew;
                    lLine.style.display = showTop ? 'block' : 'none';
                    lLine.style.backgroundColor = ec;

                    rLine.style.left = '0px';
                    rLine.style.top = `calc(100% - ${ew})`;
                    rLine.style.width = '100%';
                    rLine.style.height = ew;
                    rLine.style.display = showBottom ? 'block' : 'none';
                    rLine.style.backgroundColor = ec;
                }
            }
        }

        for (const item of this.boxes) {
            const { opts, el } = item;
            checkLayer(el, opts);

            // Visibility Logic Recalculation
            const isVisible = opts.visible !== false || this.editingBoxId === opts.id;
            el.style.display = isVisible ? 'block' : 'none';

            const x0rel = this.toNormX(opts.xmin, p);
            const x1rel = this.toNormX(opts.xmax, p);
            const y0rel = this.toNormY(opts.ymin, p);
            const y1rel = this.toNormY(opts.ymax, p);

            const l = Math.max(0, Math.min(1, Math.min(x0rel, x1rel)));
            const r = Math.max(0, Math.min(1, Math.max(x0rel, x1rel)));
            const b = Math.max(0, Math.min(1, Math.min(y0rel, y1rel)));
            const t = Math.max(0, Math.min(1, Math.max(y0rel, y1rel)));

            const left = plotLeft + l * plotWidth;
            const top = plotBottom - t * plotHeight;
            const width = (r - l) * plotWidth;
            const height = (t - b) * plotHeight;

            el.style.left = `${left}px`;
            el.style.top = `${top}px`;
            el.style.width = `${width}px`;
            el.style.height = `${height}px`;
        }

        for (const item of this.lines) {
            const { opts, el, arrowStart, arrowEnd, handleStart, handleEnd } = item;
            checkLayer(el, opts);

            // Layer Visibility Check
            const isVisible = (!this._layerManager || !opts.id || this._layerManager.isVisible(opts.id));
            if (!isVisible) {
                el.style.display = 'none';
                continue;
            } else {
                el.style.display = 'block';
            }

            const x0rel = this.toNormX(opts.x1, p);
            const y0rel = this.toNormY(opts.y1, p);
            const x1rel = this.toNormX(opts.x2, p);
            const y1rel = this.toNormY(opts.y2, p);

            const px1 = plotLeft + x0rel * plotWidth;
            const py1 = plotBottom - y0rel * plotHeight;
            const px2 = plotLeft + x1rel * plotWidth;
            const py2 = plotBottom - y1rel * plotHeight;

            const dx = px2 - px1;
            const dy = py2 - py1;
            const length = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx) * 180 / Math.PI;

            el.style.left = `${px1}px`;
            el.style.top = `${py1}px`;
            el.style.width = `${length}px`;
            el.style.transform = `translateY(-50%) rotate(${angle}deg)`; // Center Y anchor to rotate around center-line

            // Arrow Visibility
            if (arrowStart) arrowStart.style.display = opts.arrowStart ? 'block' : 'none';
            if (arrowEnd) arrowEnd.style.display = opts.arrowEnd ? 'block' : 'none';

            const showHandles = this.selectedLineId === opts.id && !(this.interactionLod && this.lodPolicy.hideLineHandles);
            if (handleStart) handleStart.style.display = showHandles ? 'block' : 'none';
            if (handleEnd) handleEnd.style.display = showHandles ? 'block' : 'none';
        }

        for (const item of this.callouts) {
            const { opts, lineEl, textEl } = item;
            checkLayer(lineEl, opts);
            checkLayer(textEl, opts);

            const isVisible = (!this._layerManager || !opts.id || this._layerManager.isVisible(opts.id));
            if (!isVisible) {
                lineEl.style.display = 'none';
                textEl.style.display = 'none';
                continue;
            }

            lineEl.style.display = 'block';
            textEl.style.display = 'block';

            const target = this.coordToLocalPixel(
                opts.targetX,
                opts.targetY,
                opts.targetRef ?? 'data',
                p,
                rect.width,
                rect.height
            );
            const textPos = this.coordToLocalPixel(
                opts.textX,
                opts.textY,
                opts.textRef ?? 'data',
                p,
                rect.width,
                rect.height
            );
            const dx = textPos.x - target.x;
            const dy = textPos.y - target.y;
            const len = Math.hypot(dx, dy);
            const angle = Math.atan2(dy, dx);

            lineEl.style.left = `${target.x}px`;
            lineEl.style.top = `${target.y}px`;
            lineEl.style.width = `${len}px`;
            lineEl.style.transform = `translateY(-50%) rotate(${angle}rad)`;
            lineEl.style.backgroundColor = opts.lineColor || '#333';
            lineEl.style.height = `${opts.lineWidth ?? 2}px`;
            lineEl.style.opacity = '0';

            textEl.style.left = `${textPos.x}px`;
            textEl.style.top = `${textPos.y}px`;
            textEl.style.transform = 'translate(-50%, -50%)';
            textEl.style.textAlign = opts.align || 'center';
            textEl.style.width = opts.wrapWidth ? `${opts.wrapWidth}px` : 'auto';
            textEl.style.whiteSpace = opts.wrapWidth ? 'normal' : 'nowrap';
        }

        for (const item of this.paths) {
            const { opts, svgEl, pathEl } = item;
            checkLayer(svgEl as unknown as HTMLElement, opts);

            const isVisible = (!this._layerManager || !opts.id || this._layerManager.isVisible(opts.id));
            if (!isVisible) {
                svgEl.style.display = 'none';
                continue;
            }
            svgEl.style.display = 'block';

            const screenPoints = this.getPathScreenPoints(opts, rect, p);
            const localPoints = screenPoints.map((pt) => ({ x: pt.x - rect.left, y: pt.y - rect.top }));
            const d = this.buildSvgPathD(localPoints, !!opts.closed);
            pathEl.setAttribute('d', d);
            pathEl.setAttribute('stroke', opts.color || '#0ea5e9');
            pathEl.setAttribute('stroke-width', String(opts.width ?? 2));
            pathEl.setAttribute('fill', opts.closed ? (opts.color || 'transparent') : 'none');
            if (opts.dashed) pathEl.setAttribute('stroke-dasharray', '8 6');
            else pathEl.removeAttribute('stroke-dasharray');
            if (opts.opacity !== undefined) pathEl.setAttribute('opacity', String(opts.opacity));
            else pathEl.removeAttribute('opacity');
        }
    }

    public selectText(id: string) {
        if (this.selectedTextId === id) return;
        this.setSelectedLine(null);
        this.deselectText();
        this.selectedTextId = id;
        this.renderHandles(id);
        this.scheduleUpdate();
    }

    public deselectText() {
        if (!this.selectedTextId) return;
        this.handles.forEach(h => h.remove());
        this.handles = [];
        this.selectedTextId = null;
        this.scheduleUpdate();
    }

    private renderHandles(id: string) {
        const item = this.textById.get(id);
        if (!item) return;
        const el = item.el;

        // Initial Dim
        // const rect = el.getBoundingClientRect(); // Removed unused
        let refW = 0;
        let refH = 0;
        let refRounding = 0;
        let refTooth = 0;

        // Helper

        // Rotation Handle
        const rotHandle = document.createElement('div');
        Object.assign(rotHandle.style, {
            position: 'absolute',
            width: '10px', height: '10px',
            backgroundColor: '#4CAF50', // Green
            borderRadius: '50%',
            cursor: 'grab',
            top: '-25px', left: '50%',
            transform: 'translateX(-50%)',
            border: '1px solid white',
            boxShadow: '0 0 2px rgba(0,0,0,0.5)',
            zIndex: '100'
        });

        // Connector line
        const rotLine = document.createElement('div');
        Object.assign(rotLine.style, {
            position: 'absolute',
            width: '1px', height: '20px',
            backgroundColor: '#4CAF50',
            top: '-20px', left: '50%',
            zIndex: '99'
        });
        el.appendChild(rotLine);
        this.handles.push(rotLine);

        rotHandle.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            const rect = el.getBoundingClientRect();
            const cx = rect.left + rect.width / 2;
            const cy = rect.top + rect.height / 2;

            const onMove = (em: MouseEvent) => {
                const angle = Math.atan2(em.clientY - cy, em.clientX - cx);
                let deg = angle * (180 / Math.PI) + 90; // +90 to align with top
                if (em.shiftKey) deg = Math.round(deg / 15) * 15; // Snap
                this.updateText(id, { rotation: deg });
            };
            const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        });
        el.appendChild(rotHandle);
        this.handles.push(rotHandle);

        const createHandle = (cursor: string, style: Partial<CSSStyleDeclaration>, onDrag: (dx: number, dy: number, h: HTMLElement) => void) => {
            const h = document.createElement('div');
            h.style.position = 'absolute';
            h.style.width = '8px';
            h.style.height = '8px';
            h.style.backgroundColor = 'white';
            h.style.border = '1px solid #333';
            h.style.cursor = cursor;
            h.style.zIndex = '50';
            Object.assign(h.style, style);

            let startX = 0;
            let startY = 0;

            h.addEventListener('mousedown', (e) => {
                e.stopPropagation();
                e.preventDefault();
                startX = e.clientX;
                startY = e.clientY;
                const r = el.getBoundingClientRect();
                refW = item.opts.width || r.width;
                refH = item.opts.height || r.height;
                refRounding = item.opts.rounding ?? 10;
                refTooth = item.opts.toothSize ?? 5;

                const onMove = (em: MouseEvent) => {
                    onDrag(em.clientX - startX, em.clientY - startY, h);
                };
                const onUp = () => {
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                };
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
            });
            el.appendChild(h);
            this.handles.push(h);
        };

        const hs = -4;

        // Resize Handles (Symmetric)
        const updateSize = (dw: number, dh: number) => {
            this.updateText(id, {
                width: Math.max(10, refW + dw),
                height: Math.max(10, refH + dh)
            });
        };

        // Corners
        createHandle('nw-resize', { top: `${hs}px`, left: `${hs}px` }, (dx, dy) => updateSize(-2 * dx, -2 * dy));
        createHandle('ne-resize', { top: `${hs}px`, right: `${hs}px` }, (dx, dy) => updateSize(2 * dx, -2 * dy));
        createHandle('se-resize', { bottom: `${hs}px`, right: `${hs}px` }, (dx, dy) => updateSize(2 * dx, 2 * dy));
        createHandle('sw-resize', { bottom: `${hs}px`, left: `${hs}px` }, (dx, dy) => updateSize(-2 * dx, 2 * dy));

        // Sides
        createHandle('n-resize', { top: `${hs}px`, left: '50%', transform: 'translateX(-50%)' }, (_dx, dy) => updateSize(0, -2 * dy));
        createHandle('s-resize', { bottom: `${hs}px`, left: '50%', transform: 'translateX(-50%)' }, (_dx, dy) => updateSize(0, 2 * dy));
        createHandle('w-resize', { top: '50%', left: `${hs}px`, transform: 'translateY(-50%)' }, (dx, _dy) => updateSize(-2 * dx, 0));
        createHandle('e-resize', { top: '50%', right: `${hs}px`, transform: 'translateY(-50%)' }, (dx, _dy) => updateSize(2 * dx, 0));

        // Param Handles
        const boxStyle = item.opts.boxStyle;
        if (boxStyle === 'round' || boxStyle === 'round4') {
            const rVal = item.opts.rounding ?? 10;
            createHandle('ew-resize', {
                top: `${hs}px`,
                left: `${rVal}px`,
                borderRadius: '50%',
                backgroundColor: 'cyan'
            }, (dx, _dy, h) => {
                const newR = Math.max(0, refRounding + dx);
                this.updateText(id, { rounding: newR });
                h.style.left = `${newR}px`;
            });
            // Tag last handle
            const h = this.handles[this.handles.length - 1];
            h.dataset.handleType = 'rounding';
        }
        if (boxStyle === 'sawtooth' || boxStyle === 'roundtooth') {
            const tVal = item.opts.toothSize ?? 5;
            createHandle('ns-resize', {
                top: `${tVal}px`,
                left: `50%`,
                borderRadius: '50%',
                backgroundColor: 'magenta'
            }, (_dx, dy, h) => {
                const newT = Math.max(1, refTooth + dy);
                this.updateText(id, { toothSize: newT });
                h.style.top = `${newT}px`;
            });
            // Tag last handle
            const h = this.handles[this.handles.length - 1];
            h.dataset.handleType = 'toothSize';
        }

        if (boxStyle === 'larrow' || boxStyle === 'rarrow' || boxStyle === 'darrow') {
            const d = item.opts.toothSize ?? 15;
            let leftPos = `${d}px`;
            if (boxStyle === 'rarrow') leftPos = `calc(100% - ${d}px)`;

            createHandle('ew-resize', {
                top: `50%`,
                left: leftPos,
                borderRadius: '50%',
                backgroundColor: 'orange'
            }, (dx, _dy, h) => {
                let newD = 0;
                if (boxStyle === 'rarrow') newD = Math.max(0, refTooth - dx);
                else newD = Math.max(0, refTooth + dx);

                this.updateText(id, { toothSize: newD });

                if (boxStyle === 'rarrow') h.style.left = `calc(100% - ${newD}px)`;
                else h.style.left = `${newD}px`;
            });
            const h = this.handles[this.handles.length - 1];
            h.dataset.handleType = 'arrowDepth';
        }
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        if (this.postLayoutFrame !== null) {
            cancelAnimationFrame(this.postLayoutFrame);
            this.postLayoutFrame = null;
        }
        if (this.layerManagerUnsub) {
            this.layerManagerUnsub();
            this.layerManagerUnsub = null;
        }
        if (this._layerManager) {
            this.unregisterAllFromLayerManager(this._layerManager);
        }
        this._layerManager = null;
        for (const unsub of this.limitUnsubs) {
            unsub();
        }
        this.limitUnsubs = [];

        if (this.onResizeBound) {
            window.removeEventListener('resize', this.onResizeBound);
            this.onResizeBound = null;
        }
        if (this.onGlobalMouseDownBound) {
            window.removeEventListener('mousedown', this.onGlobalMouseDownBound);
            this.onGlobalMouseDownBound = null;
        }

        for (const t of this.texts) t.el.remove();
        for (const b of this.bands) b.el.remove();
        for (const b of this.boxes) b.el.remove();
        for (const l of this.lines) l.el.remove();
        for (const c of this.callouts) {
            c.lineEl.remove();
            c.textEl.remove();
        }
        for (const p of this.paths) p.svgEl.remove();
        this.texts = [];
        this.bands = [];
        this.boxes = [];
        this.lines = [];
        this.callouts = [];
        this.paths = [];
        this.textById.clear();
        this.bandById.clear();
        this.boxById.clear();
        this.lineById.clear();
        this.calloutById.clear();
        this.pathById.clear();
        this.textLayoutById.clear();
        this.textCenterOverrideById.clear();
        this.handles.forEach(h => h.remove());
        this.handles = [];
        this.store.clear();
        this.insets = [];
    }
}
