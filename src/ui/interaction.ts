import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { batch } from '../reactive/observable';
import { GlobalIdAllocator } from '../renderer/picking';
import { SelectionManager, type SelectionRegion, type SelectionSummary } from '../interaction/selection_manager';
import { ScatterPlot } from '../plots/scatter';
import { LinePlot } from '../plots/lines';
import { PlotSpatialIndex, type Bounds2D } from '../interaction/plot_spatial_index';
import { Camera3DController } from '../interaction/camera3d_controller';
import { inverseTransformValue, transformValue } from '../scene/ticks';
import { formatTooltipTemplate, type TooltipTemplateName, type TooltipTemplateOptions } from '../plots/tooltip';
import {
    getPlotOpts,
    isPlotInspectable,
    resolveInspectorLabel,
    resolvePlotLabel,
    type PlotInspectorContext
} from '../plots/common_opts';
import { resolveTypography } from '../core/theme';

// Extracted utility modules (decomposition phase 1)
export {
    getPlotMetrics,
    buildTransformedRange,
    clientToNDC,
    clientToLocal,
    localToClient,
    dataToClientWithLimits,
    clientToDataWithLimits,
    applyPanByPixels,
    applyZoomByFactor,
    getPlotRelative,
    type PlotMetrics,
    type Limits2D,
    type Point2D,
    type TransformedRange
} from '../interaction/coord_utils';

export {
    pointOnSegment,
    pointInPolygon,
    normalizeSelectionIndices,
    lockDelta,
    enforceFixedLength
} from '../interaction/selection_math';

export {
    snapAxisValueToGrid,
    snapToGrid,
    type SnapOptions,
    DEFAULT_SNAP_OPTIONS
} from '../interaction/snap_utils';

export type ToolType =
    | 'None'
    | 'Pan'
    | 'Zoom'
    | 'Rect'
    | 'Erase'
    | 'VBand'
    | 'HBand'
    | 'Text'
    | 'FancyBox'
    | 'Inset'
    | 'Line'
    | 'Brush'
    | 'Lasso'
    | 'SliceX'
    | 'SliceY';

type MoveEventLike = {
    clientX: number;
    clientY: number;
    shiftKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
};

type WheelEventLike = {
    clientX: number;
    clientY: number;
    deltaX: number;
    deltaY: number;
    shiftKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    metaKey: boolean;
};

type Camera3DViewSnapshot = {
    projection: 'perspective' | 'orthographic';
    target: [number, number, number];
    yaw: number;
    pitch: number;
    distance: number;
    fovDeg: number;
    near: number;
    far: number;
    orthoSize: number;
};

type AxisViewPreset = {
    axisId: string;
    xmin: number;
    xmax: number;
    ymin: number;
    ymax: number;
    camera3d?: Camera3DViewSnapshot;
};

export class Interaction {
    private disposed = false;
    private isDragging = false;
    private activeAxis: Axis | null = null;
    private figure: Figure;
    private canvas: HTMLCanvasElement;

    private currentTool: ToolType = 'None';
    private activeAnnotationId: string | null = null;
    private selectedAnnotationId: string | null = null;
    private selectedAnnotationIds: Set<string> = new Set();
    private selectedAnnotationAxis: Axis | null = null;
    private lockedAnnotationIds: Set<string> = new Set();
    private activeAnnotationPart: string | null = null;
    private isPlacingBand = false;
    private isPlacingLine = false;
    private isPlacingBox = false;
    private isRepositioning = false;
    private isResizing = false;
    private isResizingViewport = false;
    private isMovingViewport = false;
    private startViewport: { x: number, y: number, w: number, h: number } | null = null;
    private viewportResizePart: string | null = null;
    private startPoint: { x: number, y: number } | null = null;
    private startMouse: { x: number, y: number } | null = null;
    private startAnnotationState: any = null;
    private startAnnotationStatesById: Map<string, any> | null = null;
    private startAxisLimits: { xmin: number, xmax: number, ymin: number, ymax: number } | null = null;
    private startCanvasRect: DOMRect | null = null;
    private selectionBox: HTMLDivElement;
    private selectionBoxUsesLocalCoords = false;
    private cachedCanvasRect: DOMRect | null = null;
    private frameHandle: number | null = null;
    private pendingMove: MoveEventLike | null = null;
    private pendingWheel: WheelEventLike | null = null;
    private lodAxes: Set<Axis> = new Set();
    private lodTimer: number | null = null;
    private lodTimeoutMs = 120;
    private crosshairEnabled = false;
    private crosshairX: HTMLDivElement;
    private crosshairY: HTMLDivElement;
    private crosshairLabel: HTMLDivElement;
    private tooltipEnabled = false;
    private selectionEnabled = true;
    private tooltipPinned = false;
    private tooltipEl: HTMLDivElement;
    private tooltipPending: MoveEventLike | null = null;
    private tooltipInFlight = false;
    private tooltipLastTs = 0;
    private tooltipMinInterval = 50;
    private tooltipMaxChars = 280;
    private tooltipPinnedPos: { x: number; y: number } | null = null;
    private activeInspectorClear: (() => void) | null = null;
    private localeNumberFormatterCache = new Map<string, Intl.NumberFormat>();
    private selectionManager = new SelectionManager();
    public onSelection?: (summary: SelectionSummary) => void;
    private brushActive = false;
    private lassoActive = false;
    private lassoPoints: { x: number; y: number }[] = [];
    private lassoSvg: SVGSVGElement;
    private lassoPath: SVGPathElement;
    private sliceMode: 'none' | 'x' | 'y' = 'none';
    private sliceReadout: HTMLDivElement;
    private lastMouse: { x: number; y: number } | null = null;
    private viewPresets: Map<number, AxisViewPreset> = new Map();
    private snapGridEnabled = true;
    private snapDataEnabled = true;
    private snapAngleEnabled = true;
    private snapGridDivisions = 20;
    private snapDataThresholdPx = 14;
    private snapDataMaxPoints = 4000;
    private selectClickThresholdPx = 10;
    private plotSpatialIndexes = new Map<Axis, PlotSpatialIndex>();
    private textCenterDragLogMinIntervalMs = 90;
    private textCenterDragLastById = new Map<string, number>();
    private commitTextDragOnMove = false;
    private camera3DController: Camera3DController | null = null;

    public onLayerChange?: () => void;

    constructor(figure: Figure) {
        this.figure = figure;
        (this.figure as any).interaction = this;
        this.canvas = figure.canvas;
        this.camera3DController = new Camera3DController(figure);

        this.selectionBox = document.createElement('div');
        this.selectionBox.style.position = 'absolute';
        this.selectionBox.style.border = '2px solid rgba(0, 120, 255, 0.8)';
        this.selectionBox.style.background = 'rgba(0, 120, 255, 0.2)';
        this.selectionBox.style.pointerEvents = 'none';
        this.selectionBox.style.display = 'none';
        this.selectionBox.style.zIndex = '1000';

        this.crosshairX = document.createElement('div');
        this.crosshairY = document.createElement('div');
        this.crosshairLabel = document.createElement('div');

        [this.crosshairX, this.crosshairY].forEach(el => {
            el.style.position = 'absolute';
            el.style.background = 'rgba(0, 0, 0, 0.35)';
            el.style.pointerEvents = 'none';
            el.style.display = 'none';
            el.style.zIndex = '1003';
        });
        this.crosshairX.style.width = '1px';
        this.crosshairY.style.height = '1px';

        this.crosshairLabel.style.position = 'absolute';
        this.crosshairLabel.style.pointerEvents = 'none';
        this.crosshairLabel.style.display = 'none';
        this.crosshairLabel.style.zIndex = '1004';
        this.crosshairLabel.style.padding = '2px 6px';
        this.crosshairLabel.style.borderRadius = '4px';
        this.crosshairLabel.style.background = 'rgba(0,0,0,0.7)';
        this.crosshairLabel.style.color = '#fff';
        this.crosshairLabel.style.fontSize = '11px';
        this.crosshairLabel.style.fontFamily = 'sans-serif';
        this.crosshairLabel.style.whiteSpace = 'nowrap';

        this.tooltipEl = document.createElement('div');
        this.tooltipEl.style.position = 'absolute';
        this.tooltipEl.style.pointerEvents = 'none';
        this.tooltipEl.style.display = 'none';
        this.tooltipEl.style.zIndex = '1005';
        this.tooltipEl.style.padding = '4px 8px';
        this.tooltipEl.style.borderRadius = '4px';
        this.tooltipEl.style.background = 'rgba(20,20,20,0.9)';
        this.tooltipEl.style.color = '#fff';
        this.tooltipEl.style.fontSize = '11px';
        this.tooltipEl.style.fontFamily = 'sans-serif';
        this.tooltipEl.style.whiteSpace = 'nowrap';
        this.tooltipEl.style.boxShadow = '0 2px 6px rgba(0,0,0,0.35)';

        this.lassoSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.lassoPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        this.lassoSvg.appendChild(this.lassoPath);
        this.lassoSvg.style.position = 'absolute';
        this.lassoSvg.style.left = '0';
        this.lassoSvg.style.top = '0';
        this.lassoSvg.style.width = '100%';
        this.lassoSvg.style.height = '100%';
        this.lassoSvg.style.pointerEvents = 'none';
        this.lassoSvg.style.display = 'none';
        this.lassoSvg.style.zIndex = '1002';
        this.lassoPath.setAttribute('fill', 'rgba(0, 120, 255, 0.15)');
        this.lassoPath.setAttribute('stroke', 'rgba(0, 120, 255, 0.85)');
        this.lassoPath.setAttribute('stroke-width', '2');

        this.sliceReadout = document.createElement('div');
        this.sliceReadout.style.position = 'absolute';
        this.sliceReadout.style.pointerEvents = 'none';
        this.sliceReadout.style.display = 'none';
        this.sliceReadout.style.zIndex = '1006';
        this.sliceReadout.style.padding = '6px 8px';
        this.sliceReadout.style.borderRadius = '6px';
        this.sliceReadout.style.background = 'rgba(0,0,0,0.75)';
        this.sliceReadout.style.color = '#fff';
        this.sliceReadout.style.fontSize = '11px';
        this.sliceReadout.style.fontFamily = 'sans-serif';
        this.sliceReadout.style.whiteSpace = 'nowrap';
        this.sliceReadout.style.boxShadow = '0 2px 6px rgba(0,0,0,0.35)';

        const overlayParent = this.figure.canvas.parentElement;
        if (overlayParent) {
            const style = window.getComputedStyle(overlayParent);
            if (style.position === 'static') {
                overlayParent.style.position = 'relative';
            }
            overlayParent.appendChild(this.selectionBox);
            this.selectionBoxUsesLocalCoords = true;
            overlayParent.appendChild(this.crosshairX);
            overlayParent.appendChild(this.crosshairY);
            overlayParent.appendChild(this.crosshairLabel);
            overlayParent.appendChild(this.tooltipEl);
            overlayParent.appendChild(this.lassoSvg);
            overlayParent.appendChild(this.sliceReadout);
        } else {
            // Fallback for detached canvases where a parent overlay layer is unavailable.
            this.selectionBox.style.position = 'fixed';
            this.selectionBoxUsesLocalCoords = false;
            document.body.appendChild(this.selectionBox);
        }

        this.ghostTextElement = document.createElement('div');
        this.ghostTextElement.style.position = 'absolute';
        this.ghostTextElement.style.pointerEvents = 'none';
        this.ghostTextElement.style.display = 'none';
        this.ghostTextElement.style.zIndex = '1000';
        this.ghostTextElement.textContent = 'New Annotation';
        this.ghostTextElement.style.padding = '4px 8px';
        this.ghostTextElement.style.borderRadius = '4px';
        this.ghostTextElement.style.fontSize = '11px';
        this.ghostTextElement.style.fontFamily = 'sans-serif';
        this.ghostTextElement.style.border = '1px solid #ccc';
        this.ghostTextElement.style.backgroundColor = 'rgba(255, 255, 255, 0.8)';
        this.ghostTextElement.style.color = '#333';
        this.ghostTextElement.style.whiteSpace = 'nowrap';
        // Match the transform used in annotations.ts (Will update annotations.ts to match this if needed)
        this.ghostTextElement.style.transform = 'translate(-50%, -50%)';
        document.body.appendChild(this.ghostTextElement);

        this.onMoveBound = this.onMove.bind(this);
        this.onUpBound = this.onUp.bind(this);

        this.onDownBound = this.onDown.bind(this);
        this.onWheelBound = this.onWheel.bind(this);
        this.onDblClickBound = this.onDblClick.bind(this);
        this.onMouseLeaveBound = () => {
            this.hideCrosshair();
            this.hideTooltip();
            this.sliceReadout.style.display = 'none';
        };
        // prevent context menu
        this.onContextMenuBound = (e) => e.preventDefault();

        this.canvas.addEventListener('mousedown', this.onDownBound);
        this.canvas.addEventListener('mousemove', this.onMoveBound); // Use bound ref for consistency/removal if needed (though we keep it for hover)
        this.canvas.addEventListener('mouseup', this.onUpBound); // Canvas mouseup for simple clicks
        this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
        this.canvas.addEventListener('dblclick', this.onDblClickBound);
        this.canvas.addEventListener('mouseleave', this.onMouseLeaveBound);
        this.canvas.addEventListener('contextmenu', this.onContextMenuBound);

        this.selectionManager.onSelection = (summary) => {
            this.onSelection?.(summary);
        };

        this.onWindowKeyDownBound = (e: KeyboardEvent) => {
            this.handleKeyDown(e);
        };
        this.onWindowResizeBound = () => {
            this.invalidateCanvasRect();
        };

        // Global Escape to cancel/reset + shortcuts
        window.addEventListener('keydown', this.onWindowKeyDownBound);
        window.addEventListener('resize', this.onWindowResizeBound);
    }

    private onMoveBound: (e: MouseEvent) => void;
    private onUpBound: (e: MouseEvent) => void;
    private onDownBound: (e: MouseEvent) => void;
    private onWheelBound: (e: WheelEvent) => void;
    private onDblClickBound: (e: MouseEvent) => void;
    private onMouseLeaveBound: (e: MouseEvent) => void;
    private onContextMenuBound: (e: MouseEvent) => void;
    private onWindowKeyDownBound: (e: KeyboardEvent) => void;
    private onWindowResizeBound: () => void;

    private invalidateCanvasRect() {
        this.cachedCanvasRect = null;
    }

    private getCanvasRect(): DOMRect {
        if (this.startCanvasRect) return this.startCanvasRect;
        if (!this.cachedCanvasRect) {
            this.cachedCanvasRect = this.figure.canvas.getBoundingClientRect();
        }
        return this.cachedCanvasRect;
    }

    private getActiveRect(): DOMRect {
        return this.startCanvasRect ?? this.getCanvasRect();
    }

    private emitTextCenterLog(
        axis: Axis,
        annotationId: string,
        source: 'create' | 'drag' | 'drop' = 'drag'
    ): void {
        if (!this.isTextCenterDebugEnabled()) return;
        const annotations = axis.annotations;
        if (!annotations) return;
        if (this.disposed) return;
        const canvas = this.figure.canvas;
        const cssWidth = canvas.clientWidth || canvas.width || 0;
        const dpr = cssWidth > 0 ? (canvas.width / cssWidth) : (window.devicePixelRatio || 1);
        const entries = annotations.toGpuTextEntries(canvas.width, canvas.height, dpr);
        const entry = entries.find((e) => e.id === annotationId);

        if (!entry) {
            console.warn(`[TextboxCenter] Annotation "${annotationId}" not found in GPU text entries.`);
            return;
        }

        const shapes = annotations.toGpuShapes(dpr);
        const box = shapes.find((shape) =>
            shape.type === 'pixel-box' && (shape.id === `${annotationId}-bg` || shape.id === annotationId)
        );

        const payload: Record<string, number | string | null> = {
            source,
            id: annotationId,
            textCenterX: entry.x,
            textCenterY: entry.y,
            units: 'canvas-px',
            boxCenterX: null,
            boxCenterY: null,
            deltaX: null,
            deltaY: null,
            deltaDist: null,
            boxRef: null
        };

        if (box && box.type === 'pixel-box') {
            const dx = box.x - entry.x;
            const dy = box.y - entry.y;
            payload.boxCenterX = box.x;
            payload.boxCenterY = box.y;
            payload.deltaX = dx;
            payload.deltaY = dy;
            payload.deltaDist = Math.hypot(dx, dy);
            payload.boxRef = box.ref ?? 'data';
        }

        console.log('[TextboxCenter]', payload);
    }

    private logCreatedTextCenter(axis: Axis, annotationId: string): void {
        if (!this.isTextCenterDebugEnabled()) return;
        // Wait for post-layout pass so width/height/center are stable.
        requestAnimationFrame(() => requestAnimationFrame(() => this.emitTextCenterLog(axis, annotationId, 'create')));
    }

    private logDraggedTextCenter(axis: Axis, annotationId: string, finalDrop = false): void {
        if (!this.isTextCenterDebugEnabled()) return;
        const now = performance.now();
        const last = this.textCenterDragLastById.get(annotationId) ?? 0;
        if (!finalDrop && now - last < this.textCenterDragLogMinIntervalMs) return;
        this.textCenterDragLastById.set(annotationId, now);
        requestAnimationFrame(() => this.emitTextCenterLog(axis, annotationId, finalDrop ? 'drop' : 'drag'));
    }

    private logDraggedTextCenterFast(
        annotationId: string,
        centerLocalPx: { x: number; y: number }
    ): void {
        if (!this.isTextCenterDebugEnabled()) return;
        const now = performance.now();
        const last = this.textCenterDragLastById.get(annotationId) ?? 0;
        if (now - last < this.textCenterDragLogMinIntervalMs) return;
        this.textCenterDragLastById.set(annotationId, now);

        const canvas = this.figure.canvas;
        const cssWidth = canvas.clientWidth || canvas.width || 0;
        const dpr = cssWidth > 0 ? (canvas.width / cssWidth) : (window.devicePixelRatio || 1);
        const x = centerLocalPx.x * dpr;
        const y = centerLocalPx.y * dpr;

        console.log('[TextboxCenter]', {
            source: 'drag',
            id: annotationId,
            textCenterX: x,
            textCenterY: y,
            units: 'canvas-px',
            boxCenterX: x,
            boxCenterY: y,
            deltaX: 0,
            deltaY: 0,
            deltaDist: 0,
            boxRef: 'pixel',
            note: 'fast-drag'
        });
    }

    private isTextCenterDebugEnabled(): boolean {
        return (window as any).__textboxCenterDebug === true;
    }

    private scheduleFrame() {
        if (this.frameHandle === null) {
            this.frameHandle = requestAnimationFrame(this.flushFrame);
        }
    }

    private flushFrame = () => {
        if (this.disposed) return;
        this.frameHandle = null;
        if (!this.startCanvasRect) {
            this.cachedCanvasRect = this.figure.canvas.getBoundingClientRect();
        }

        if (this.pendingMove) {
            const move = this.pendingMove;
            this.pendingMove = null;
            this.handleMove(move);
        }

        if (this.pendingWheel) {
            const wheel = this.pendingWheel;
            this.pendingWheel = null;
            this.handleWheel(wheel);
        }
    };

    private snapshotMove(e: MouseEvent): MoveEventLike {
        return {
            clientX: e.clientX,
            clientY: e.clientY,
            shiftKey: e.shiftKey,
            ctrlKey: e.ctrlKey,
            altKey: e.altKey,
            metaKey: e.metaKey
        };
    }

    private snapshotWheel(e: WheelEvent): WheelEventLike {
        return {
            clientX: e.clientX,
            clientY: e.clientY,
            deltaX: e.deltaX,
            deltaY: e.deltaY,
            shiftKey: e.shiftKey,
            ctrlKey: e.ctrlKey,
            altKey: e.altKey,
            metaKey: e.metaKey
        };
    }

    private onUp(e: MouseEvent) {
        if (this.disposed) return;
        this.pendingMove = null;
        this.pendingWheel = null;
        this.endAllInteractionLod();
        if (this.tooltipPinned && this.tooltipPinnedPos) {
            this.showTooltip(this.tooltipEl.textContent || '', this.tooltipPinnedPos.x, this.tooltipPinnedPos.y);
        }

        if (this.brushActive || this.lassoActive) {
            this.finishSelection(e);
            this.removeGlobalListeners();
            return;
        }

        if (this.figure.annotationTool && this.figure.annotationTool.onMouseUp()) {
            this.requestRender();
            // Don't return, allow other cleanup
        }

        // Existing cleanup
        // 2. Existing Interaction Cleanup (Corrected)
        this.isDragging = false;
        this.isResizingViewport = false;
        this.isMovingViewport = false;
        this.viewportResizePart = null;
        document.body.style.cursor = 'default';

        // Finalize Placement on Up if mouse moved (Supporting Drag-to-Create)
        if (this.isPlacingBand || this.isPlacingLine || this.isPlacingBox) {
            const dx = Math.abs(e.clientX - (this.startMouse?.x ?? 0));
            const dy = Math.abs(e.clientY - (this.startMouse?.y ?? 0));
            if (dx > 5 || dy > 5) {
                this.onDown(e); // This hits the "Finalize Sticky Placement" block in onDown
                return;
            }
        }

        // Finalize modification on release (Hold-to-Modify)
        if (this.isRepositioning || this.isResizing) {
            const finalMove = this.snapshotMove(e);
            this.commitTextDragOnMove = true;
            this.handleMove(finalMove);
            this.commitTextDragOnMove = false;

            const axisForLog = this.activeAxis;
            const reselectTextId = (this.activeAnnotationId && this.startAnnotationState?.type === 'text')
                ? this.activeAnnotationId
                : null;
            const movedTextIds = new Set<string>();
            if (axisForLog) {
                if (this.startAnnotationStatesById && this.startAnnotationStatesById.size > 0) {
                    for (const [id, state] of this.startAnnotationStatesById.entries()) {
                        if (state?.type === 'text') movedTextIds.add(id);
                    }
                } else if (this.activeAnnotationId && this.startAnnotationState?.type === 'text') {
                    movedTextIds.add(this.activeAnnotationId);
                }
            }

            this.isRepositioning = false;
            this.isResizing = false;
            this.activeAnnotationId = null;
            this.activeAnnotationPart = null;
            if (this.onLayerChange) this.onLayerChange();

            this.startPoint = null;
            this.startMouse = null;
            this.startAnnotationState = null;
            this.startAnnotationStatesById = null;
            this.startAxisLimits = null;
            this.startCanvasRect = null;

            // Restore hover state immediately based on new mouse position
            this.handleMove(this.snapshotMove(e));
            if (axisForLog && movedTextIds.size > 0) {
                for (const id of movedTextIds) {
                    axisForLog.annotations?.setTextCenterOverride?.(id, null, true);
                    this.logDraggedTextCenter(axisForLog, id, true);
                }
                axisForLog.figure?.requestRender?.();
            }
            if (axisForLog && reselectTextId) {
                axisForLog.annotations?.selectText?.(reselectTextId);
            }
            return;
        }

        const sticky = this.isPlacingBand || this.isPlacingLine || this.isPlacingBox;
        if (!sticky) {
            this.activeAxis = null;
            this.activeAnnotationId = null;
            this.activeAnnotationPart = null;
            this.isResizing = false;
            this.isRepositioning = false;
            this.startPoint = null;
            this.startMouse = null;
            this.startAnnotationState = null;
            this.startAnnotationStatesById = null;
            this.startAxisLimits = null;
            this.startCanvasRect = null;
        }

        // Restore hover state immediately based on new mouse position
        this.handleMove(this.snapshotMove(e));

        // Only remove global listeners if we are NOT in a sticky state
        if (!this.isPlacingBand && !this.isPlacingLine && !this.isPlacingBox) {
            this.removeGlobalListeners();
        }
    }

    private ghostTextElement: HTMLDivElement;

    private onDblClick(e: MouseEvent) {
        const ndc = this.clientToNDC(e.clientX, e.clientY);
        const axis = this.getAxisAt(ndc.x, ndc.y);

        if (axis && axis.parentAxis) {
            const annotations = axis.parentAxis.annotations;
            const inset = annotations?.getInsetByAxis(axis);
            if (inset) {
                // User Request: Double clicking Inset activates Edit Mode for the Source Box
                if (annotations && annotations.startEditing) {
                    annotations.startEditing(inset.sourceBoxId);
                }
            }
        }
    }

    private getAxisParams(axis: Axis) {
        return {
            xmin: axis.limits.xmin.get(),
            xmax: axis.limits.xmax.get(),
            ymin: axis.limits.ymin.get(),
            ymax: axis.limits.ymax.get(),
        };
    }

    private buildTransformedRange(min: number, max: number, scale: Axis['xScale'], linearThresh: number) {
        const tMin = transformValue(min, scale, linearThresh);
        const tMax = transformValue(max, scale, linearThresh);
        const span = tMax - tMin;
        if (!Number.isFinite(tMin) || !Number.isFinite(tMax) || !Number.isFinite(span) || Math.abs(span) < 1e-12) {
            return null;
        }
        return { tMin, tMax, span };
    }

    private applyPanByPixels(
        axis: Axis,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number },
        pixelDx: number,
        pixelDy: number,
        rect: DOMRect
    ): { xmin: number; xmax: number; ymin: number; ymax: number } | null {
        const vp = axis.viewport;
        const axisPixelW = Math.max(1e-6, rect.width * vp.w);
        const axisPixelH = Math.max(1e-6, rect.height * vp.h);

        const xRange = this.buildTransformedRange(limits.xmin, limits.xmax, axis.xScale, axis.xLinearThresh);
        const yRange = this.buildTransformedRange(limits.ymin, limits.ymax, axis.yScale, axis.yLinearThresh);
        if (!xRange || !yRange) return null;

        const deltaTx = -(pixelDx / axisPixelW) * xRange.span;
        const deltaTy = (pixelDy / axisPixelH) * yRange.span;

        const xmin = inverseTransformValue(xRange.tMin + deltaTx, axis.xScale, axis.xLinearThresh);
        const xmax = inverseTransformValue(xRange.tMax + deltaTx, axis.xScale, axis.xLinearThresh);
        const ymin = inverseTransformValue(yRange.tMin + deltaTy, axis.yScale, axis.yLinearThresh);
        const ymax = inverseTransformValue(yRange.tMax + deltaTy, axis.yScale, axis.yLinearThresh);

        if (![xmin, xmax, ymin, ymax].every(Number.isFinite)) return null;
        return { xmin, xmax, ymin, ymax };
    }

    private applyZoomByFactor(
        axis: Axis,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number },
        rel: { x: number; y: number },
        factor: number
    ): { xmin: number; xmax: number; ymin: number; ymax: number } | null {
        const safeFactor = Number.isFinite(factor) && factor > 1e-6 ? factor : 1;
        const relX = Math.max(0, Math.min(1, rel.x));
        const relY = Math.max(0, Math.min(1, rel.y));

        const xRange = this.buildTransformedRange(limits.xmin, limits.xmax, axis.xScale, axis.xLinearThresh);
        const yRange = this.buildTransformedRange(limits.ymin, limits.ymax, axis.yScale, axis.yLinearThresh);
        if (!xRange || !yRange) return null;

        const mx = xRange.tMin + relX * xRange.span;
        const my = yRange.tMin + relY * yRange.span;
        const newW = xRange.span * (1 / safeFactor);
        const newH = yRange.span * (1 / safeFactor);

        const xmin = inverseTransformValue(mx - newW * relX, axis.xScale, axis.xLinearThresh);
        const xmax = inverseTransformValue(mx + newW * (1 - relX), axis.xScale, axis.xLinearThresh);
        const ymin = inverseTransformValue(my - newH * relY, axis.yScale, axis.yLinearThresh);
        const ymax = inverseTransformValue(my + newH * (1 - relY), axis.yScale, axis.yLinearThresh);
        if (![xmin, xmax, ymin, ymax].every(Number.isFinite)) return null;
        return { xmin, xmax, ymin, ymax };
    }

    private getPlotMetrics(axis: Axis, rect: DOMRect) {
        const vp = axis.viewport;
        const margins = axis.margins;
        const containerX = rect.width * vp.x;
        const containerY = rect.height * vp.y;
        const containerW = rect.width * vp.w;
        const containerH = rect.height * vp.h;
        const plotLeft = containerX + margins.left;
        const plotRight = containerX + containerW - margins.right;
        const plotTop = containerY + margins.top;
        const plotBottom = containerY + containerH - margins.bottom;
        return {
            plotLeft,
            plotRight,
            plotTop,
            plotBottom,
            plotW: Math.max(1e-6, plotRight - plotLeft),
            plotH: Math.max(1e-6, plotBottom - plotTop)
        };
    }

    private dataToClientWithLimits(
        axis: Axis,
        x: number,
        y: number,
        rect: DOMRect,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number } {
        const plot = this.getPlotMetrics(axis, rect);
        const txMin = transformValue(limits.xmin, axis.xScale, axis.xLinearThresh);
        const txMax = transformValue(limits.xmax, axis.xScale, axis.xLinearThresh);
        const tyMin = transformValue(limits.ymin, axis.yScale, axis.yLinearThresh);
        const tyMax = transformValue(limits.ymax, axis.yScale, axis.yLinearThresh);

        const tx = transformValue(x, axis.xScale, axis.xLinearThresh);
        const ty = transformValue(y, axis.yScale, axis.yLinearThresh);

        const dx = txMax - txMin;
        const dy = tyMax - tyMin;
        const relX = (!Number.isFinite(tx) || !Number.isFinite(dx) || Math.abs(dx) < 1e-12) ? 0.5 : (tx - txMin) / dx;
        const relY = (!Number.isFinite(ty) || !Number.isFinite(dy) || Math.abs(dy) < 1e-12) ? 0.5 : (ty - tyMin) / dy;

        return {
            x: rect.left + plot.plotLeft + relX * plot.plotW,
            y: rect.top + plot.plotBottom - relY * plot.plotH
        };
    }

    private clientToDataWithLimits(
        axis: Axis,
        clientX: number,
        clientY: number,
        rect: DOMRect,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number } {
        const plot = this.getPlotMetrics(axis, rect);
        const relX = (clientX - rect.left - plot.plotLeft) / plot.plotW;
        const relY = (plot.plotBottom - (clientY - rect.top)) / plot.plotH;

        const txMin = transformValue(limits.xmin, axis.xScale, axis.xLinearThresh);
        const txMax = transformValue(limits.xmax, axis.xScale, axis.xLinearThresh);
        const tyMin = transformValue(limits.ymin, axis.yScale, axis.yLinearThresh);
        const tyMax = transformValue(limits.ymax, axis.yScale, axis.yLinearThresh);

        const tx = txMin + relX * (txMax - txMin);
        const ty = tyMin + relY * (tyMax - tyMin);

        return {
            x: inverseTransformValue(tx, axis.xScale, axis.xLinearThresh),
            y: inverseTransformValue(ty, axis.yScale, axis.yLinearThresh)
        };
    }

    private clientToNDC(clientX: number, clientY: number, rect?: DOMRect) {
        const r = rect ?? this.getCanvasRect();
        // 0..1 in space
        const x = (clientX - r.left) / r.width;
        const y = 1.0 - (clientY - r.top) / r.height; // Y up
        return { x, y };
    }

    private clientToLocal(clientX: number, clientY: number, rect?: DOMRect): { x: number; y: number } {
        const r = rect ?? this.getCanvasRect();
        return {
            x: clientX - r.left,
            y: clientY - r.top
        };
    }

    private localToClient(localX: number, localY: number, rect?: DOMRect): { x: number; y: number } {
        const r = rect ?? this.getCanvasRect();
        return {
            x: r.left + localX,
            y: r.top + localY
        };
    }

    private setSelectionBoxFromClient(
        startClientX: number,
        startClientY: number,
        endClientX: number,
        endClientY: number,
        rect?: DOMRect
    ): void {
        const r = rect ?? this.getActiveRect();

        let x0 = startClientX;
        let y0 = startClientY;
        let x1 = endClientX;
        let y1 = endClientY;

        if (this.selectionBoxUsesLocalCoords) {
            const start = this.clientToLocal(startClientX, startClientY, r);
            const end = this.clientToLocal(endClientX, endClientY, r);
            x0 = start.x;
            y0 = start.y;
            x1 = end.x;
            y1 = end.y;
        }

        this.selectionBox.style.left = `${Math.min(x0, x1)}px`;
        this.selectionBox.style.top = `${Math.min(y0, y1)}px`;
        this.selectionBox.style.width = `${Math.abs(x1 - x0)}px`;
        this.selectionBox.style.height = `${Math.abs(y1 - y0)}px`;
    }

    private clientToData(axis: Axis, clientX: number, clientY: number, rect?: DOMRect): { x: number; y: number } | null {
        const ann = axis.annotations;
        if (ann?.pixelToData) {
            return ann.pixelToData(clientX, clientY, rect ?? this.getCanvasRect());
        }

        const r = rect ?? this.getCanvasRect();
        return this.clientToDataWithLimits(axis, clientX, clientY, r, this.getAxisParams(axis));
    }

    private get axes() { return this.figure.axes; }

    private getAxisAt(ndcx: number, ndcy: number): Axis | null {
        // Iterate in reverse render order (top on top)
        // ndcy is Y-up, vp.y is Y-down. Convert ndcy to Y-down for comparison.
        const ndcyDown = 1.0 - ndcy;

        for (let i = this.axes.length - 1; i >= 0; i--) {
            const ax = this.axes[i];
            // Insets are intentionally non-interactive for pan/zoom but still need hit-testing
            // for selection tools and inset move/resize affordances.
            if (ax.interactive === false && !ax.parentAxis) continue;
            const vp = ax.viewport;
            // Strict Viewport Check
            if (ndcx >= vp.x && ndcx <= vp.x + vp.w &&
                ndcyDown >= vp.y && ndcyDown <= vp.y + vp.h) {
                return ax;
            }
        }
        return null;
    }


    private toolListeners: ((tool: ToolType) => void)[] = [];

    public subscribeToolChange(cb: (tool: ToolType) => void): () => void {
        this.toolListeners.push(cb);
        return () => {
            const idx = this.toolListeners.indexOf(cb);
            if (idx >= 0) this.toolListeners.splice(idx, 1);
        };
    }

    private notifyToolChange() {
        this.toolListeners.forEach(cb => cb(this.currentTool));
    }

    public setTool(tool: ToolType) {
        if (this.disposed) return;
        // Cleanup if we were placing something
        if ((this.isPlacingBand || this.isPlacingLine) && this.activeAnnotationId && this.activeAxis) {
            this.activeAxis.annotations?.removeAnnotation(this.activeAnnotationId);
            this.removeFromAnnotationSelection(this.activeAnnotationId);
        }
        if (this.isPlacingBox) {
            this.selectionBox.style.display = 'none';
        }
        this.ghostTextElement.style.display = 'none';

        this.isPlacingBand = false;
        this.isPlacingLine = false;
        this.isPlacingBox = false;
        this.isRepositioning = false;
        this.activeAnnotationId = null;

        if (this.currentTool === tool) {
            this.currentTool = 'None';
        } else {
            this.currentTool = tool;
        }

        if (this.currentTool === 'SliceX') {
            this.setSliceMode('x');
            this.setCrosshairEnabled(true);
        } else if (this.currentTool === 'SliceY') {
            this.setSliceMode('y');
            this.setCrosshairEnabled(true);
        } else {
            if (this.sliceMode !== 'none') {
                this.setSliceMode('none');
            }
        }
        this.updateGhostForTool();
        this.notifyToolChange();
    }

    public getTool(): ToolType {
        return this.currentTool;
    }

    public setCrosshairEnabled(enabled: boolean): void {
        this.crosshairEnabled = enabled;
        if (!enabled) {
            this.hideCrosshair();
        }
    }

    public getCrosshairEnabled(): boolean {
        return this.crosshairEnabled;
    }

    public setTooltipEnabled(enabled: boolean): void {
        this.tooltipEnabled = enabled;
        if (!enabled) {
            this.tooltipPinned = false;
            this.tooltipPinnedPos = null;
            this.hideTooltip();
        }
    }

    public getTooltipEnabled(): boolean {
        return this.tooltipEnabled;
    }

    public setSelectionEnabled(enabled: boolean): void {
        this.selectionEnabled = enabled;
        if (!enabled) {
            this.tooltipPinned = false;
            this.tooltipPinnedPos = null;
            this.hideTooltip();
        }
    }

    public getSelectionEnabled(): boolean {
        return this.selectionEnabled;
    }

    public setSliceMode(mode: 'none' | 'x' | 'y') {
        this.sliceMode = mode;
        if (mode === 'none') {
            this.sliceReadout.style.display = 'none';
        }
    }

    public getSliceMode(): 'none' | 'x' | 'y' {
        return this.sliceMode;
    }

    public clearSelection(axis?: Axis): void {
        this.selectionManager.clear(axis);
        this.clearAnnotationSelection();
        this.requestRender();
    }

    private clearAnnotationSelection(): void {
        this.selectedAnnotationId = null;
        this.selectedAnnotationAxis = null;
        this.selectedAnnotationIds.clear();
    }

    private setSingleAnnotationSelection(axis: Axis, id: string): void {
        this.selectedAnnotationAxis = axis;
        this.selectedAnnotationIds.clear();
        this.selectedAnnotationIds.add(id);
        this.selectedAnnotationId = id;
    }

    private toggleAnnotationSelection(axis: Axis, id: string): void {
        if (this.selectedAnnotationAxis !== axis) {
            this.selectedAnnotationIds.clear();
        }
        this.selectedAnnotationAxis = axis;
        if (this.selectedAnnotationIds.has(id)) {
            this.selectedAnnotationIds.delete(id);
        } else {
            this.selectedAnnotationIds.add(id);
            this.selectedAnnotationId = id;
        }
        if (this.selectedAnnotationIds.size === 0) {
            this.selectedAnnotationId = null;
            this.selectedAnnotationAxis = null;
        } else if (!this.selectedAnnotationId || !this.selectedAnnotationIds.has(this.selectedAnnotationId)) {
            this.selectedAnnotationId = this.selectedAnnotationIds.values().next().value ?? null;
        }
    }

    private getSelectedAnnotationIds(axis: Axis | null): string[] {
        if (!axis || this.selectedAnnotationAxis !== axis) return [];
        return [...this.selectedAnnotationIds];
    }

    private removeFromAnnotationSelection(id: string): void {
        if (!this.selectedAnnotationIds.has(id)) return;
        this.selectedAnnotationIds.delete(id);
        if (this.selectedAnnotationId === id) {
            this.selectedAnnotationId = this.selectedAnnotationIds.values().next().value ?? null;
        }
        if (this.selectedAnnotationIds.size === 0) {
            this.selectedAnnotationAxis = null;
        }
    }

    public getSelection(): SelectionSummary | null {
        return this.selectionManager.getSelection();
    }

    public isInteracting(): boolean {
        return this.isDragging || this.isPlacingBand || this.isPlacingLine || this.isPlacingBox || this.isRepositioning || this.isResizing || this.brushActive || this.lassoActive;
    }

    private formatCoord(value: number, locale?: string | 'auto'): string {
        if (!isFinite(value)) return 'NaN';
        const abs = Math.abs(value);
        const normalized = this.resolveLocaleCode(locale);
        if (abs >= 1e4 || (abs > 0 && abs < 1e-3)) {
            if (!normalized) return value.toExponential(2);
            const fmt = this.getLocaleFormatter(normalized, 'scientific', 2);
            return fmt?.format(value) ?? value.toExponential(2);
        }
        const fixed = value.toFixed(3).replace(/\.?0+$/, '');
        if (!normalized) return fixed;
        const numeric = Number(fixed);
        if (!Number.isFinite(numeric)) return fixed;
        const decimals = fixed.includes('.') ? fixed.length - fixed.indexOf('.') - 1 : 0;
        const fmt = this.getLocaleFormatter(normalized, 'standard', decimals);
        return fmt?.format(numeric) ?? fixed;
    }

    private resolveAxisLocale(axis: Axis | null): string | 'auto' | undefined {
        if (!axis) return undefined;
        const xTypography = resolveTypography(axis.theme, axis.theme.xLabels || axis.theme.labels);
        const yTypography = resolveTypography(axis.theme, axis.theme.yLabels || axis.theme.labels);
        return xTypography.numeralLocale ?? yTypography.numeralLocale ?? axis.theme.typography?.numeralLocale;
    }

    private resolveLocaleCode(locale?: string | 'auto'): string | null {
        if (!locale) return null;
        if (locale === 'auto') {
            if (typeof navigator !== 'undefined' && navigator.language) {
                return navigator.language;
            }
            return null;
        }
        return locale;
    }

    private getLocaleFormatter(locale: string, notation: 'standard' | 'scientific', digits: number): Intl.NumberFormat | null {
        const safeDigits = Math.max(0, Math.floor(digits));
        const key = `${locale}|${notation}|${safeDigits}`;
        const hit = this.localeNumberFormatterCache.get(key);
        if (hit) return hit;

        try {
            const formatter = new Intl.NumberFormat(locale, {
                useGrouping: false,
                notation,
                minimumFractionDigits: safeDigits,
                maximumFractionDigits: safeDigits
            });
            this.localeNumberFormatterCache.set(key, formatter);
            return formatter;
        } catch {
            return null;
        }
    }

    private hideCrosshair(): void {
        this.crosshairX.style.display = 'none';
        this.crosshairY.style.display = 'none';
        this.crosshairLabel.style.display = 'none';
    }

    private hideTooltip(): void {
        this.tooltipEl.style.display = 'none';
        if (this.activeInspectorClear) {
            try {
                this.activeInspectorClear();
            } catch {
                // Keep overlay flow resilient if user callback throws.
            }
            this.activeInspectorClear = null;
        }
    }

    private showTooltip(text: string, clientX: number, clientY: number): void {
        const rect = this.getActiveRect();
        const localX = clientX - rect.left;
        const localY = clientY - rect.top;
        this.tooltipEl.textContent = this.normalizeOverlayText(text);
        this.tooltipEl.style.display = 'block';
        this.tooltipEl.style.left = `${localX + 10}px`;
        this.tooltipEl.style.top = `${localY + 10}px`;
    }

    private requestTooltip(e: MoveEventLike): void {
        if (this.disposed) return;
        if (!this.tooltipEnabled) {
            this.hideTooltip();
            return;
        }

        if (this.tooltipPinned) {
            if (this.tooltipPinnedPos) {
                this.showTooltip(this.tooltipEl.textContent || '', this.tooltipPinnedPos.x, this.tooltipPinnedPos.y);
            }
            return;
        }

        this.tooltipPending = e;
        if (this.tooltipInFlight) return;

        const now = performance.now();
        const wait = Math.max(0, this.tooltipMinInterval - (now - this.tooltipLastTs));
        this.tooltipInFlight = true;
        window.setTimeout(() => {
            void this.runTooltipPick();
        }, wait);
    }

    private async runTooltipPick(): Promise<void> {
        if (this.disposed) {
            this.tooltipInFlight = false;
            return;
        }
        const e = this.tooltipPending;
        this.tooltipPending = null;

        if (!e || !this.tooltipEnabled) {
            this.tooltipInFlight = false;
            return;
        }

        await this.pickAndShowTooltip(e, false);
        this.tooltipLastTs = performance.now();
        this.tooltipInFlight = false;

        if (this.tooltipPending) {
            this.requestTooltip(this.tooltipPending);
        }
    }

    private formatResolvedPickLabel(raw: unknown, locale?: string): string {
        const pick = (raw ?? {}) as {
            text?: unknown;
            name?: unknown;
            index?: unknown;
            primitiveIndex?: unknown;
            vertexIndices?: unknown;
            x?: unknown;
            y?: unknown;
            z?: unknown;
            worldX?: unknown;
            worldY?: unknown;
            worldZ?: unknown;
            plot?: { opts?: { tooltipFormatter?: unknown } };
        };
        if (typeof pick.text === 'string' && pick.text.trim()) {
            return pick.text;
        }

        const name = resolvePlotLabel(
            { name: pick.name, opts: getPlotOpts(pick.plot) },
            'Plot'
        );
        const index = typeof pick.index === 'number' && Number.isFinite(pick.index) ? pick.index : undefined;
        const primitiveIndex = typeof pick.primitiveIndex === 'number' && Number.isFinite(pick.primitiveIndex) ? pick.primitiveIndex : undefined;
        const x = typeof pick.x === 'number' && Number.isFinite(pick.x) ? pick.x : undefined;
        const y = typeof pick.y === 'number' && Number.isFinite(pick.y) ? pick.y : undefined;
        const z = typeof pick.z === 'number' && Number.isFinite(pick.z) ? pick.z : undefined;
        const worldX = typeof pick.worldX === 'number' && Number.isFinite(pick.worldX) ? pick.worldX : x;
        const worldY = typeof pick.worldY === 'number' && Number.isFinite(pick.worldY) ? pick.worldY : y;
        const worldZ = typeof pick.worldZ === 'number' && Number.isFinite(pick.worldZ) ? pick.worldZ : z;
        const ctx: PlotInspectorContext = {
            x: typeof x === 'number' ? x : Number.NaN,
            y: typeof y === 'number' ? y : Number.NaN,
            z,
            index: index ?? primitiveIndex ?? 0,
            name,
            data: raw
        };

        const formatter = pick.plot?.opts?.tooltipFormatter;
        if (typeof formatter === 'function' && typeof x === 'number' && typeof y === 'number') {
            const out = formatter({ x, y, z, index: index ?? primitiveIndex ?? 0, name, data: raw });
            return typeof out === 'string' ? out : String(out);
        }

        const inspectorLabel = resolveInspectorLabel(pick.plot, ctx);
        if (inspectorLabel) return inspectorLabel;

        const segments: string[] = [name];
        if (typeof x === 'number' || typeof y === 'number' || typeof z === 'number') {
            const coords: string[] = [];
            if (typeof x === 'number') coords.push(`x=${this.formatCoord(x, locale)}`);
            if (typeof y === 'number') coords.push(`y=${this.formatCoord(y, locale)}`);
            if (typeof z === 'number') coords.push(`z=${this.formatCoord(z, locale)}`);
            const joined = coords.join(', ');
            segments.push(`data(${joined})`);
            const worldCoords: string[] = [];
            if (typeof worldX === 'number') worldCoords.push(`x=${this.formatCoord(worldX, locale)}`);
            if (typeof worldY === 'number') worldCoords.push(`y=${this.formatCoord(worldY, locale)}`);
            if (typeof worldZ === 'number') worldCoords.push(`z=${this.formatCoord(worldZ, locale)}`);
            if (worldCoords.length > 0) {
                segments.push(`world(${worldCoords.join(', ')})`);
            }
        }
        if (typeof primitiveIndex === 'number') {
            segments.push(`tri=${primitiveIndex}`);
        } else if (typeof index === 'number') {
            segments.push(`index=${index}`);
        }

        if (Array.isArray(pick.vertexIndices) && pick.vertexIndices.length === 3) {
            const a = pick.vertexIndices[0];
            const b = pick.vertexIndices[1];
            const c = pick.vertexIndices[2];
            if (typeof a === 'number' && typeof b === 'number' && typeof c === 'number') {
                segments.push(`verts=[${a},${b},${c}]`);
            }
        }
        return segments.join('  ');
    }

    private async pickAndShowTooltip(e: MoveEventLike, pin: boolean): Promise<void> {
        if (this.disposed) return;
        const renderer = this.figure.renderer;
        if (!renderer) {
            this.hideTooltip();
            return;
        }

        const rect = this.getActiveRect();
        const scaleX = this.figure.canvas.width / rect.width;
        const scaleY = this.figure.canvas.height / rect.height;
        const px = (e.clientX - rect.left) * scaleX;
        const py = (e.clientY - rect.top) * scaleY;
        const ndc = this.clientToNDC(e.clientX, e.clientY, rect);
        const hoverAxis = this.getAxisAt(ndc.x, ndc.y);
        const locale = this.resolveAxisLocale(hoverAxis);

        const result = await renderer.pick(px, py);
        if (!result.hit || !result.id) {
            if (pin) {
                this.tooltipPinned = false;
                this.tooltipPinnedPos = null;
            }
            this.hideTooltip();
            return;
        }

        const meta = GlobalIdAllocator.resolve(result.id.objectId);
        if (!meta) {
            this.hideTooltip();
            return;
        }

        const opts = getPlotOpts(meta);
        if (!isPlotInspectable(opts)) {
            this.hideTooltip();
            return;
        }

        // Reset previous inspector session before rendering a new pick label.
        if (this.activeInspectorClear) {
            try {
                this.activeInspectorClear();
            } catch {
                // Keep overlay flow resilient if user callback throws.
            }
            this.activeInspectorClear = null;
        }

        let label = '';
        const idx = result.id.instanceId;
        const baseName = resolvePlotLabel(meta, 'Plot');

        if (typeof meta.resolvePick === 'function') {
            const resolvedPick = meta.resolvePick(result.id.instanceId);
            label = this.formatResolvedPickLabel(resolvedPick, locale);

            const resolved = (resolvedPick ?? {}) as Record<string, unknown>;
            const ix = typeof resolved.index === 'number' && Number.isFinite(resolved.index) ? resolved.index : idx;
            const ctx: PlotInspectorContext = {
                x: typeof resolved.x === 'number' ? resolved.x : Number.NaN,
                y: typeof resolved.y === 'number' ? resolved.y : Number.NaN,
                z: typeof resolved.z === 'number' ? resolved.z : undefined,
                index: ix,
                name: resolvePlotLabel({ name: resolved.name, opts }, baseName),
                data: resolvedPick
            };
            const inspectorLabel = resolveInspectorLabel(opts, ctx);
            if (inspectorLabel) label = inspectorLabel;
            const hover = opts.inspector_hover;
            if (typeof hover === 'function') hover(ctx);
        } else if (meta.data && typeof meta.data.get === 'function') {
            const data = meta.data.get();
            const hasX = Boolean(data?.x && idx < data.x.length);
            const hasY = Boolean(data?.y && idx < data.y.length);
            if (hasX || hasY) {
                const x = hasX ? data.x[idx] : undefined;
                const y = hasY ? data.y[idx] : undefined;
                const name = resolvePlotLabel(meta, 'Plot');
                const formatter = opts.tooltipFormatter;
                if (typeof formatter === 'function' && typeof x === 'number' && typeof y === 'number') {
                    const out = formatter({ x, y, index: idx, name, plot: meta, data });
                    label = typeof out === 'string' ? out : String(out);
                } else if (typeof opts.tooltipTemplate === 'string') {
                    const templateOptions = (opts.tooltipTemplateOptions ?? {}) as TooltipTemplateOptions;
                    label = formatTooltipTemplate(
                        opts.tooltipTemplate as TooltipTemplateName,
                        { x, y, index: idx, name, data },
                        {
                            ...templateOptions,
                            locale: templateOptions.locale ?? locale
                        }
                    );
                } else if (typeof x === 'number' && typeof y === 'number') {
                    label = `${name}  x=${this.formatCoord(x, locale)}  y=${this.formatCoord(y, locale)}`;
                } else if (typeof x === 'number') {
                    label = `${name}  x=${this.formatCoord(x, locale)}`;
                } else if (typeof y === 'number') {
                    label = `${name}  y=${this.formatCoord(y, locale)}`;
                }

                const ctx: PlotInspectorContext = {
                    x: typeof x === 'number' ? x : Number.NaN,
                    y: typeof y === 'number' ? y : Number.NaN,
                    index: idx,
                    name,
                    data
                };
                const inspectorLabel = resolveInspectorLabel(opts, ctx);
                if (inspectorLabel) label = inspectorLabel;
                const hover = opts.inspector_hover;
                if (typeof hover === 'function') hover(ctx);
            }
        } else if (meta.text) {
            label = meta.text;
        }

        if (!label) {
            this.hideTooltip();
            return;
        }

        const clear = opts.inspector_clear;
        this.activeInspectorClear = typeof clear === 'function' ? clear : null;

        this.showTooltip(label, e.clientX, e.clientY);
        if (pin) {
            this.tooltipPinned = true;
            this.tooltipPinnedPos = { x: e.clientX, y: e.clientY };
        }
    }

    private updateCrosshair(e: MoveEventLike): void {
        if (!this.crosshairEnabled) {
            this.hideCrosshair();
            return;
        }

        const rect = this.getActiveRect();
        const ndc = this.clientToNDC(e.clientX, e.clientY, rect);
        const axis = this.getAxisAt(ndc.x, ndc.y);
        if (!axis) {
            this.hideCrosshair();
            return;
        }

        const vp = axis.viewport;
        const margins = axis.margins;
        const plotLeft = rect.left + rect.width * vp.x + margins.left;
        const plotTop = rect.top + rect.height * vp.y + margins.top;
        const plotRight = rect.left + rect.width * (vp.x + vp.w) - margins.right;
        const plotBottom = rect.top + rect.height * (vp.y + vp.h) - margins.bottom;
        const plotWidth = plotRight - plotLeft;
        const plotHeight = plotBottom - plotTop;

        if (e.clientX < plotLeft || e.clientX > plotRight || e.clientY < plotTop || e.clientY > plotBottom) {
            this.hideCrosshair();
            return;
        }

        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        const plotLeftLocal = plotLeft - rect.left;
        const plotTopLocal = plotTop - rect.top;

        this.crosshairX.style.display = 'block';
        this.crosshairY.style.display = 'block';
        this.crosshairX.style.left = `${localX}px`;
        this.crosshairX.style.top = `${plotTopLocal}px`;
        this.crosshairX.style.height = `${plotHeight}px`;

        this.crosshairY.style.left = `${plotLeftLocal}px`;
        this.crosshairY.style.top = `${localY}px`;
        this.crosshairY.style.width = `${plotWidth}px`;

        const data = axis.annotations?.pixelToData(e.clientX, e.clientY, rect);
        if (data) {
            const locale = this.resolveAxisLocale(axis);
            this.crosshairLabel.textContent = `x: ${this.formatCoord(data.x, locale)}  y: ${this.formatCoord(data.y, locale)}`;
            this.crosshairLabel.style.display = 'block';
            const labelX = Math.min(localX + 12, plotLeftLocal + plotWidth - 80);
            const labelY = Math.min(localY + 12, plotTopLocal + plotHeight - 20);
            this.crosshairLabel.style.left = `${labelX}px`;
            this.crosshairLabel.style.top = `${labelY}px`;
        } else {
            this.crosshairLabel.style.display = 'none';
        }
    }

    private updateSliceReadout(e: MoveEventLike): void {
        if (this.sliceMode === 'none') {
            this.sliceReadout.style.display = 'none';
            return;
        }

        const rect = this.getActiveRect();
        const ndc = this.clientToNDC(e.clientX, e.clientY, rect);
        const axis = this.getAxisAt(ndc.x, ndc.y);
        if (!axis) {
            this.sliceReadout.style.display = 'none';
            return;
        }

        const data = this.clientToData(axis, e.clientX, e.clientY, rect);
        if (!data) {
            this.sliceReadout.style.display = 'none';
            return;
        }

        const sliceValue = this.sliceMode === 'x' ? data.x : data.y;
        const axisLocale = this.resolveAxisLocale(axis);

        const lines: string[] = [];
        const label = this.sliceMode === 'x' ? 'x' : 'y';
        lines.push(`${label} slice: ${this.formatCoord(sliceValue, axisLocale)}`);

        for (let i = 0; i < this.figure.axes.length; i++) {
            const ax = this.figure.axes[i];
            const axisLabel = ax.title || `Axis ${i + 1}`;
            const axisLines = this.buildAxisSliceReadout(ax, sliceValue);
            for (const l of axisLines) {
                lines.push(`${axisLabel}: ${l}`);
                if (lines.length >= 7) break;
            }
            if (lines.length >= 7) break;
        }

        if (lines.length <= 1) {
            this.sliceReadout.style.display = 'none';
            return;
        }

        this.setSliceReadoutLines(lines);
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        this.sliceReadout.style.display = 'block';
        this.sliceReadout.style.left = `${localX + 12}px`;
        this.sliceReadout.style.top = `${localY + 12}px`;
    }

    private buildAxisSliceReadout(axis: Axis, sliceValue: number): string[] {
        const plots = this.getSelectablePlots(axis);
        const lines: string[] = [];
        const maxPlots = 3;
        const locale = this.resolveAxisLocale(axis);

        for (let i = 0; i < plots.length && lines.length < maxPlots; i++) {
            const plot = plots[i];
            const { x, y } = plot;
            const xs = x.get();
            const ys = y.get();
            const len = Math.min(xs.length, ys.length);
            if (len === 0) continue;

            let bestIdx = -1;
            let bestDist = Infinity;
            const stride = Math.max(1, Math.floor(len / 5000));
            for (let j = 0; j < len; j += stride) {
                const dist = this.sliceMode === 'x'
                    ? Math.abs(xs[j] - sliceValue)
                    : Math.abs(ys[j] - sliceValue);
                if (dist < bestDist) {
                    bestDist = dist;
                    bestIdx = j;
                }
            }

            if (bestIdx >= 0) {
                const px = xs[bestIdx];
                const py = ys[bestIdx];
                const name = plot.name || plot.id;
                lines.push(`${name} -> x=${this.formatCoord(px, locale)} y=${this.formatCoord(py, locale)}`);
            }
        }

        return lines;
    }

    private setSliceReadoutLines(lines: string[]): void {
        this.sliceReadout.replaceChildren();
        const fragment = document.createDocumentFragment();
        for (const line of lines) {
            const row = document.createElement('div');
            row.textContent = this.normalizeOverlayText(line);
            fragment.appendChild(row);
        }
        this.sliceReadout.appendChild(fragment);
    }

    private normalizeOverlayText(text: string): string {
        // Keep overlay text single-line/safe and bounded.
        let out = text.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (out.length > this.tooltipMaxChars) {
            out = `${out.slice(0, this.tooltipMaxChars - 3)}...`;
        }
        return out;
    }

    private updateLassoPath(): void {
        if (this.lassoPoints.length === 0) return;
        const d = this.lassoPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        this.lassoPath.setAttribute('d', `${d} Z`);
    }

    private resetSelectionState(): void {
        this.brushActive = false;
        this.lassoActive = false;
        this.lassoPoints = [];
        this.selectionBox.style.display = 'none';
        this.lassoSvg.style.display = 'none';
        this.startMouse = null;
        this.startCanvasRect = null;
        this.activeAxis = null;
    }

    private finishSelection(e: MouseEvent): void {
        const axis = this.activeAxis ?? this.getAxisForShortcut();
        if (!axis || !this.startMouse) {
            this.resetSelectionState();
            return;
        }

        const rect = this.getActiveRect();
        let region: SelectionRegion | null = null;

        if (this.brushActive) {
            const start = this.clientToData(axis, this.startMouse.x, this.startMouse.y, rect);
            const end = this.clientToData(axis, e.clientX, e.clientY, rect);
            if (start && end) {
                const dx = Math.abs(e.clientX - this.startMouse.x);
                const dy = Math.abs(e.clientY - this.startMouse.y);
                if (dx > 4 && dy > 4) {
                    region = {
                        type: 'rect',
                        xmin: Math.min(start.x, end.x),
                        xmax: Math.max(start.x, end.x),
                        ymin: Math.min(start.y, end.y),
                        ymax: Math.max(start.y, end.y)
                    };
                }
            }
        } else if (this.lassoActive) {
            if (this.lassoPoints.length >= 3) {
                const polygon: { x: number; y: number }[] = [];
                for (const pt of this.lassoPoints) {
                    const client = this.localToClient(pt.x, pt.y, rect);
                    const data = this.clientToData(axis, client.x, client.y, rect);
                    if (data) polygon.push(data);
                }
                if (polygon.length >= 3) {
                    region = { type: 'lasso', polygon };
                }
            }
        }

        if (region) {
            const plots = this.getSelectablePlots(axis);
            const spatialIndex = this.getSpatialIndex(axis, plots);
            const results = plots.map(plot => ({
                plot,
                indices: this.computeSelectionIndices(plot, region, spatialIndex)
            }));
            this.selectionManager.applySelection(axis, region, results);
        } else {
            // A completed selection gesture with no valid region should clear stale highlights.
            this.selectionManager.clear(axis);
        }

        this.resetSelectionState();
        this.requestRender();
    }

    private getSelectablePlots(axis: Axis): Array<ScatterPlot | LinePlot> {
        const lm = axis.annotations?.layerManager ?? axis.parentAxis?.annotations?.layerManager ?? null;
        const plots: Array<ScatterPlot | LinePlot> = [];
        for (const plot of axis.plots) {
            const sourcePlot = ((plot as any).__insetSourcePlot ?? plot) as any;
            if (sourcePlot.internal) continue;
            const visibleId = sourcePlot.id ?? plot.id;
            if (lm && !lm.isVisible(visibleId)) continue;
            if (sourcePlot instanceof ScatterPlot || sourcePlot instanceof LinePlot) {
                plots.push(sourcePlot);
            }
        }
        return plots;
    }

    private getSpatialIndex(axis: Axis, plots: Array<ScatterPlot | LinePlot>): PlotSpatialIndex {
        let index = this.plotSpatialIndexes.get(axis);
        if (!index) {
            index = new PlotSpatialIndex();
            this.plotSpatialIndexes.set(axis, index);
        }
        index.sync(plots);
        return index;
    }

    public setSnapOptions(opts: Partial<{
        grid: boolean;
        data: boolean;
        angle: boolean;
        gridDivisions: number;
        dataThresholdPx: number;
        dataMaxPoints: number;
    }>): void {
        if (opts.grid !== undefined) this.snapGridEnabled = !!opts.grid;
        if (opts.data !== undefined) this.snapDataEnabled = !!opts.data;
        if (opts.angle !== undefined) this.snapAngleEnabled = !!opts.angle;
        if (opts.gridDivisions !== undefined && Number.isFinite(opts.gridDivisions)) {
            this.snapGridDivisions = Math.max(2, Math.floor(opts.gridDivisions));
        }
        if (opts.dataThresholdPx !== undefined && Number.isFinite(opts.dataThresholdPx)) {
            this.snapDataThresholdPx = Math.max(2, opts.dataThresholdPx);
        }
        if (opts.dataMaxPoints !== undefined && Number.isFinite(opts.dataMaxPoints)) {
            this.snapDataMaxPoints = Math.max(100, Math.floor(opts.dataMaxPoints));
        }
    }

    public getSnapOptions(): {
        grid: boolean;
        data: boolean;
        angle: boolean;
        gridDivisions: number;
        dataThresholdPx: number;
        dataMaxPoints: number;
    } {
        return {
            grid: this.snapGridEnabled,
            data: this.snapDataEnabled,
            angle: this.snapAngleEnabled,
            gridDivisions: this.snapGridDivisions,
            dataThresholdPx: this.snapDataThresholdPx,
            dataMaxPoints: this.snapDataMaxPoints
        };
    }

    public setAnnotationLodPolicy(partial: Partial<import('./annotations').AnnotationLodPolicy>): void {
        for (const axis of this.figure.axes) {
            axis.annotations?.setLodPolicy(partial);
        }
        this.requestRender();
    }

    public getAnnotationLodPolicy(): import('./annotations').AnnotationLodPolicy {
        const first = this.figure.axes.find(a => !!a.annotations)?.annotations;
        if (!first) {
            return {
                textThreshold: 80,
                hideLineHandles: true
            };
        }
        return first.getLodPolicy();
    }

    private snapAxisValueToGrid(
        value: number,
        min: number,
        max: number,
        scale: Axis['xScale'],
        linearThresh: number
    ): number {
        const tMin = transformValue(min, scale, linearThresh);
        const tMax = transformValue(max, scale, linearThresh);
        const tValue = transformValue(value, scale, linearThresh);
        const span = tMax - tMin;

        if (![tMin, tMax, tValue, span].every(Number.isFinite) || Math.abs(span) < 1e-12) {
            const step = Math.max(1e-12, Math.abs(max - min) / this.snapGridDivisions);
            return min + Math.round((value - min) / step) * step;
        }

        const tStep = Math.max(1e-12, Math.abs(span) / this.snapGridDivisions);
        const snappedT = tMin + Math.round((tValue - tMin) / tStep) * tStep;
        const snappedValue = inverseTransformValue(snappedT, scale, linearThresh);
        return Number.isFinite(snappedValue) ? snappedValue : value;
    }

    private snapToGrid(axis: Axis, x: number, y: number): { x: number; y: number } {
        const xmin = axis.limits.xmin.get();
        const xmax = axis.limits.xmax.get();
        const ymin = axis.limits.ymin.get();
        const ymax = axis.limits.ymax.get();

        return {
            x: this.snapAxisValueToGrid(x, xmin, xmax, axis.xScale, axis.xLinearThresh),
            y: this.snapAxisValueToGrid(y, ymin, ymax, axis.yScale, axis.yLinearThresh)
        };
    }

    private findNearestDataPoint(
        axis: Axis,
        clientX: number,
        clientY: number,
        rect: DOMRect,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number } | null {
        const plots = this.getSelectablePlots(axis);
        if (plots.length === 0) return null;

        const center = this.clientToDataWithLimits(axis, clientX, clientY, rect, limits);
        if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.y)) {
            return this.findNearestDataPointLinear(axis, clientX, clientY, rect, limits, plots);
        }

        const searchBounds = this.computeSnapSearchBounds(axis, clientX, clientY, rect, limits, center);
        if (!searchBounds) {
            return this.findNearestDataPointLinear(axis, clientX, clientY, rect, limits, plots);
        }

        const index = this.getSpatialIndex(axis, plots);
        let best: { x: number; y: number } | null = null;
        let bestDist2 = this.snapDataThresholdPx * this.snapDataThresholdPx;
        let hitAnyCandidate = false;

        for (const plot of plots) {
            index.forEachPointInBounds(plot, searchBounds, (_i, xi, yi) => {
                hitAnyCandidate = true;
                const client = this.dataToClientWithLimits(axis, xi, yi, rect, limits);
                const dx = client.x - clientX;
                const dy = client.y - clientY;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestDist2) {
                    bestDist2 = d2;
                    best = { x: xi, y: yi };
                }
            });
        }

        if (!hitAnyCandidate) {
            return this.findNearestDataPointLinear(axis, clientX, clientY, rect, limits, plots);
        }

        return best;
    }

    private computeSnapSearchBounds(
        axis: Axis,
        clientX: number,
        clientY: number,
        rect: DOMRect,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number },
        center: { x: number; y: number },
        radiusPx: number = this.snapDataThresholdPx
    ): Bounds2D | null {
        const safeRadiusPx = Math.max(1, radiusPx);
        const right = this.clientToDataWithLimits(axis, clientX + safeRadiusPx, clientY, rect, limits);
        const left = this.clientToDataWithLimits(axis, clientX - safeRadiusPx, clientY, rect, limits);
        const up = this.clientToDataWithLimits(axis, clientX, clientY - safeRadiusPx, rect, limits);
        const down = this.clientToDataWithLimits(axis, clientX, clientY + safeRadiusPx, rect, limits);

        const rx = Math.max(
            Math.abs((right?.x ?? center.x) - center.x),
            Math.abs((left?.x ?? center.x) - center.x)
        );
        const ry = Math.max(
            Math.abs((up?.y ?? center.y) - center.y),
            Math.abs((down?.y ?? center.y) - center.y)
        );

        if (!Number.isFinite(rx) || !Number.isFinite(ry) || rx <= 0 || ry <= 0) {
            const fallbackRx = Math.max(1e-9, Math.abs(limits.xmax - limits.xmin) * (safeRadiusPx / Math.max(1, rect.width)));
            const fallbackRy = Math.max(1e-9, Math.abs(limits.ymax - limits.ymin) * (safeRadiusPx / Math.max(1, rect.height)));
            if (!Number.isFinite(fallbackRx) || !Number.isFinite(fallbackRy)) return null;
            return {
                xmin: center.x - fallbackRx,
                xmax: center.x + fallbackRx,
                ymin: center.y - fallbackRy,
                ymax: center.y + fallbackRy
            };
        }

        return {
            xmin: center.x - rx,
            xmax: center.x + rx,
            ymin: center.y - ry,
            ymax: center.y + ry
        };
    }

    private findNearestDataPointLinear(
        axis: Axis,
        clientX: number,
        clientY: number,
        rect: DOMRect,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number },
        plots: Array<ScatterPlot | LinePlot>
    ): { x: number; y: number } | null {
        let best: { x: number; y: number } | null = null;
        let bestDist2 = this.snapDataThresholdPx * this.snapDataThresholdPx;

        for (const plot of plots) {
            const xs = plot.x.get();
            const ys = plot.y.get();
            const n = Math.min(xs.length, ys.length);
            if (n === 0) continue;
            const step = Math.max(1, Math.ceil(n / this.snapDataMaxPoints));

            for (let i = 0; i < n; i += step) {
                const xi = xs[i];
                const yi = ys[i];
                if (!Number.isFinite(xi) || !Number.isFinite(yi)) continue;
                const client = this.dataToClientWithLimits(axis, xi, yi, rect, limits);
                const dx = client.x - clientX;
                const dy = client.y - clientY;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestDist2) {
                    bestDist2 = d2;
                    best = { x: xi, y: yi };
                }
            }
        }

        return best;
    }

    private applyClickSelection(axis: Axis, clientX: number, clientY: number, rect: DOMRect): boolean {
        const plots = this.getSelectablePlots(axis);
        if (plots.length === 0) {
            this.selectionManager.clear(axis);
            return false;
        }

        const limits = this.getAxisParams(axis);
        const center = this.clientToDataWithLimits(axis, clientX, clientY, rect, limits);
        if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.y)) {
            this.selectionManager.clear(axis);
            return false;
        }

        const searchBounds = this.computeSnapSearchBounds(
            axis,
            clientX,
            clientY,
            rect,
            limits,
            center,
            this.selectClickThresholdPx
        );
        const index = this.getSpatialIndex(axis, plots);
        const threshold2 = this.selectClickThresholdPx * this.selectClickThresholdPx;
        let bestPlot: ScatterPlot | LinePlot | null = null;
        let bestIndex = -1;
        let bestX = Number.NaN;
        let bestY = Number.NaN;
        let bestDist2 = threshold2;
        let hasCandidate = false;

        const consider = (plot: ScatterPlot | LinePlot, i: number, xi: number, yi: number) => {
            if (!Number.isFinite(xi) || !Number.isFinite(yi)) return;
            hasCandidate = true;
            const client = this.dataToClientWithLimits(axis, xi, yi, rect, limits);
            const dx = client.x - clientX;
            const dy = client.y - clientY;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDist2) {
                bestDist2 = d2;
                bestPlot = plot;
                bestIndex = i;
                bestX = xi;
                bestY = yi;
            }
        };

        for (const plot of plots) {
            if (searchBounds) {
                index.forEachPointInBounds(plot, searchBounds, (i, xi, yi) => {
                    consider(plot, i, xi, yi);
                });
                continue;
            }

            const xs = plot.x.get();
            const ys = plot.y.get();
            const n = Math.min(xs.length, ys.length);
            for (let i = 0; i < n; i++) {
                consider(plot, i, xs[i], ys[i]);
            }
        }

        if (!hasCandidate || !bestPlot || bestIndex < 0 || !Number.isFinite(bestX) || !Number.isFinite(bestY)) {
            this.selectionManager.clear(axis);
            return false;
        }

        const region: SelectionRegion = {
            type: 'rect',
            xmin: bestX,
            xmax: bestX,
            ymin: bestY,
            ymax: bestY
        };
        const results = plots.map(plot => ({
            plot,
            indices: plot === bestPlot ? [bestIndex] : []
        }));
        this.selectionManager.applySelection(axis, region, results);
        return true;
    }

    private maybeSnapDataPoint(
        axis: Axis,
        x: number,
        y: number,
        e: MoveEventLike,
        rect: DOMRect,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { x: number; y: number } {
        if (!this.snapDataEnabled || !e.altKey) return { x, y };
        return this.findNearestDataPoint(axis, e.clientX, e.clientY, rect, limits) ?? { x, y };
    }

    private maybeSnapGrid(axis: Axis, x: number, y: number, useGrid: boolean): { x: number; y: number } {
        if (!useGrid || !this.snapGridEnabled) return { x, y };
        return this.snapToGrid(axis, x, y);
    }

    private maybeSnapPoint(
        axis: Axis,
        point: { x: number; y: number },
        e: MoveEventLike,
        rect: DOMRect,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number },
        useGrid: boolean
    ): { x: number; y: number } {
        const dataSnapped = this.maybeSnapDataPoint(axis, point.x, point.y, e, rect, limits);
        return this.maybeSnapGrid(axis, dataSnapped.x, dataSnapped.y, useGrid && e.shiftKey);
    }

    private computeSelectionIndices(
        plot: ScatterPlot | LinePlot,
        region: SelectionRegion,
        index?: PlotSpatialIndex
    ): number[] {
        const x = plot.x.get();
        const y = plot.y.get();
        const len = Math.min(x.length, y.length);
        if (len === 0) return [];

        const indices: number[] = [];

        if (region.type === 'rect') {
            const { xmin, xmax, ymin, ymax } = region;
            if (index) {
                index.forEachPointInBounds(plot, { xmin, xmax, ymin, ymax }, (i, xi, yi) => {
                    if (xi >= xmin && xi <= xmax && yi >= ymin && yi <= ymax) {
                        indices.push(i);
                    }
                });
                return this.normalizeSelectionIndices(indices);
            }

            for (let i = 0; i < len; i++) {
                const xi = x[i];
                const yi = y[i];
                if (xi >= xmin && xi <= xmax && yi >= ymin && yi <= ymax) {
                    indices.push(i);
                }
            }
            return this.normalizeSelectionIndices(indices);
        }

        const poly = region.polygon;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of poly) {
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y);
        }

        if (index) {
            index.forEachPointInBounds(plot, { xmin: minX, xmax: maxX, ymin: minY, ymax: maxY }, (i, xi, yi) => {
                if (this.pointInPolygon(xi, yi, poly)) {
                    indices.push(i);
                }
            });
            return this.normalizeSelectionIndices(indices);
        }

        for (let i = 0; i < len; i++) {
            const xi = x[i];
            const yi = y[i];
            if (xi < minX || xi > maxX || yi < minY || yi > maxY) continue;
            if (this.pointInPolygon(xi, yi, poly)) {
                indices.push(i);
            }
        }

        return this.normalizeSelectionIndices(indices);
    }

    private normalizeSelectionIndices(indices: number[]): number[] {
        if (indices.length <= 1) return indices;
        indices.sort((a, b) => a - b);
        let write = 1;
        for (let read = 1; read < indices.length; read++) {
            if (indices[read] !== indices[write - 1]) {
                indices[write++] = indices[read];
            }
        }
        indices.length = write;
        return indices;
    }

    private pointInPolygon(x: number, y: number, polygon: { x: number; y: number }[]): boolean {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x;
            const yi = polygon[i].y;
            const xj = polygon[j].x;
            const yj = polygon[j].y;

            if (this.pointOnSegment(x, y, xi, yi, xj, yj)) {
                return true;
            }

            const intersect = ((yi > y) !== (yj > y)) &&
                (x <= ((xj - xi) * (y - yi)) / (yj - yi) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    private pointOnSegment(
        x: number,
        y: number,
        x1: number,
        y1: number,
        x2: number,
        y2: number
    ): boolean {
        const eps = 1e-9;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const cross = (x - x1) * dy - (y - y1) * dx;
        if (Math.abs(cross) > eps) return false;

        const dot = (x - x1) * dx + (y - y1) * dy;
        if (dot < -eps) return false;

        const len2 = dx * dx + dy * dy;
        return dot <= len2 + eps;
    }

    private beginInteractionLod(axis: Axis | null) {
        if (!axis) return;
        if (!this.lodAxes.has(axis)) {
            this.lodAxes.add(axis);
            axis.annotations?.setInteractionLod(true);
        }
    }


    private endAllInteractionLod() {
        for (const ax of this.lodAxes) {
            ax.annotations?.setInteractionLod(false);
        }
        this.lodAxes.clear();
        if (this.lodTimer !== null) {
            window.clearTimeout(this.lodTimer);
            this.lodTimer = null;
        }
    }

    private scheduleInteractionLodClear() {
        if (this.lodTimer !== null) {
            window.clearTimeout(this.lodTimer);
        }
        this.lodTimer = window.setTimeout(() => {
            if (this.isInteracting()) {
                this.scheduleInteractionLodClear();
                return;
            }
            this.endAllInteractionLod();
        }, this.lodTimeoutMs);
    }

    private handleKeyDown(e: KeyboardEvent) {
        if (this.isTypingTarget(e)) return;

        const key = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && key === 'd') {
            e.preventDefault();
            this.duplicateSelectedAnnotations();
            return;
        }

        if ((key === 'delete' || key === 'backspace')) {
            this.deleteSelectedAnnotations();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && key === 'l') {
            e.preventDefault();
            this.toggleLockSelectedAnnotations();
            return;
        }

        if ((e.ctrlKey || e.metaKey) && key === 'h') {
            e.preventDefault();
            this.toggleVisibilitySelectedAnnotations();
            return;
        }

        if (key === '[' || key === ']') {
            e.preventDefault();
            this.reorderSelectedAnnotations(key === ']');
            return;
        }

        if (key === 'escape') {
            this.setTool('None');
            this.clearSelection();
            return;
        }

        const slot = key === '1' ? 1 : key === '2' ? 2 : key === '3' ? 3 : 0;
        if (slot) {
            if (e.ctrlKey || e.metaKey) {
                this.savePreset(slot);
            } else if (!e.altKey && !e.shiftKey) {
                this.applyPreset(slot);
            }
            return;
        }

        if (key === '0') {
            const axis = this.getAxisForShortcut();
            if (axis) {
                this.resetAxisViewHome(axis);
            }
            return;
        }

        if (key === 'p') {
            this.setTool('Pan');
        } else if (key === 'z') {
            this.setTool('Zoom');
        } else if (key === 's') {
            this.setTool('None');
        } else if (key === 'r') {
            this.setTool('Rect');
        } else if (key === 'e') {
            this.setTool('Erase');
        } else if (key === 'b') {
            this.setTool('Brush');
        } else if (key === 'l') {
            this.setTool('Lasso');
        } else if (key === 'x') {
            this.setTool('SliceX');
        } else if (key === 'y') {
            this.setTool('SliceY');
        } else if (key === 'c') {
            this.setCrosshairEnabled(!this.getCrosshairEnabled());
        }
    }

    private getSelectedContext(): { axis: Axis; ids: string[] } | null {
        const axis = this.selectedAnnotationAxis;
        if (!axis) return null;
        const ids = this.getSelectedAnnotationIds(axis);
        if (ids.length === 0) return null;
        return { axis, ids };
    }

    private deleteSelectedAnnotations(): void {
        const ctx = this.getSelectedContext();
        if (!ctx || !ctx.axis.annotations) return;
        for (const id of ctx.ids) {
            ctx.axis.annotations.removeAnnotation(id);
            this.lockedAnnotationIds.delete(id);
        }
        this.clearAnnotationSelection();
        if (this.onLayerChange) this.onLayerChange();
    }

    private duplicateSelectedAnnotations(): void {
        const ctx = this.getSelectedContext();
        if (!ctx || !ctx.axis.annotations) return;
        const annotations = ctx.axis.annotations;
        const dx = (ctx.axis.limits.xmax.get() - ctx.axis.limits.xmin.get()) * 0.03;
        const dy = (ctx.axis.limits.ymax.get() - ctx.axis.limits.ymin.get()) * 0.03;
        const duplicated: string[] = [];

        for (const id of ctx.ids) {
            const ann = annotations.getAnnotationById(id);
            if (!ann) continue;

            let newId: string | null = null;
            if (ann.type === 'text') {
                const ref = ann.ref ?? 'data';
                if (ref === 'data') {
                    newId = annotations.addText({ ...ann, id: undefined, x: ann.x + dx, y: ann.y + dy });
                } else {
                    const d = ref === 'pixel' ? 16 : 0.03;
                    newId = annotations.addText({ ...ann, id: undefined, x: ann.x + d, y: ann.y + d });
                }
            } else if (ann.type === 'line') {
                newId = annotations.addLine({
                    ...ann,
                    id: undefined,
                    x1: ann.x1 + dx,
                    y1: ann.y1 + dy,
                    x2: ann.x2 + dx,
                    y2: ann.y2 + dy
                });
            } else if (ann.type === 'band') {
                const delta = ann.axis === 'x' ? dx : dy;
                newId = annotations.addBand({
                    ...ann,
                    id: undefined,
                    min: ann.min + delta,
                    max: ann.max + delta
                });
            } else if (ann.type === 'box') {
                newId = annotations.addBox({
                    ...ann,
                    id: undefined,
                    insetId: undefined,
                    xmin: ann.xmin + dx,
                    xmax: ann.xmax + dx,
                    ymin: ann.ymin + dy,
                    ymax: ann.ymax + dy
                });
            } else if (ann.type === 'callout') {
                newId = annotations.addCallout({
                    ...ann,
                    id: undefined,
                    targetX: ann.targetX + dx,
                    targetY: ann.targetY + dy,
                    textX: ann.textX + dx,
                    textY: ann.textY + dy
                });
            } else if (ann.type === 'path') {
                const ref = ann.ref ?? 'data';
                const delta = ref === 'pixel' ? 16 : (ref === 'data' ? 0 : 0.03);
                const moveDx = ref === 'data' ? dx : delta;
                const moveDy = ref === 'data' ? dy : delta;
                newId = annotations.addPath({
                    ...ann,
                    id: undefined,
                    points: ann.points.map(pt => ({ x: pt.x + moveDx, y: pt.y + moveDy }))
                });
            }
            if (newId) duplicated.push(newId);
        }

        if (duplicated.length > 0) {
            this.selectedAnnotationAxis = ctx.axis;
            this.selectedAnnotationIds = new Set(duplicated);
            this.selectedAnnotationId = duplicated[duplicated.length - 1];
            if (this.onLayerChange) this.onLayerChange();
        }
    }

    private toggleLockSelectedAnnotations(): void {
        const ctx = this.getSelectedContext();
        if (!ctx) return;
        const shouldLock = ctx.ids.some(id => !this.lockedAnnotationIds.has(id));
        for (const id of ctx.ids) {
            if (shouldLock) this.lockedAnnotationIds.add(id);
            else this.lockedAnnotationIds.delete(id);
        }
    }

    private toggleVisibilitySelectedAnnotations(): void {
        const ctx = this.getSelectedContext();
        if (!ctx) return;
        const lm = ctx.axis.annotations?.layerManager;
        if (!lm) return;
        const shouldHide = ctx.ids.some(id => lm.isVisible(id));
        for (const id of ctx.ids) {
            if (lm.getItem(id)) lm.updateItem(id, { visible: !shouldHide });
        }
        ctx.axis.onRequestRender?.();
        if (this.onLayerChange) this.onLayerChange();
    }

    private reorderSelectedAnnotations(forward: boolean): void {
        const ctx = this.getSelectedContext();
        const annotations = ctx?.axis.annotations;
        if (!ctx || !annotations) return;
        const order = annotations.getOrderedIds();
        if (order.length < 2) return;

        const selected = new Set(ctx.ids);
        const entries = ctx.ids
            .map(id => ({ id, idx: order.indexOf(id) }))
            .filter(x => x.idx >= 0)
            .sort((a, b) => forward ? b.idx - a.idx : a.idx - b.idx);

        for (const { id, idx } of entries) {
            const neighborIdx = forward ? idx + 1 : idx - 1;
            if (neighborIdx < 0 || neighborIdx >= order.length) continue;
            const neighborId = order[neighborIdx];
            if (selected.has(neighborId)) continue;
            annotations.move(id, neighborId);
            const from = order.indexOf(id);
            const to = order.indexOf(neighborId);
            order.splice(from, 1);
            order.splice(forward ? to + 1 : to, 0, id);
        }

        if (this.onLayerChange) this.onLayerChange();
    }

    private lockDelta(dx: number, dy: number, e: MoveEventLike): { dx: number; dy: number } {
        if (!(e.ctrlKey || e.metaKey)) return { dx, dy };
        if (Math.abs(dx) >= Math.abs(dy)) return { dx, dy: 0 };
        return { dx: 0, dy };
    }

    private enforceFixedLength(
        fixed: { x: number; y: number },
        target: { x: number; y: number },
        length: number
    ): { x: number; y: number } {
        const dx = target.x - fixed.x;
        const dy = target.y - fixed.y;
        const dist = Math.hypot(dx, dy);
        if (!Number.isFinite(length) || length <= 1e-12) return target;
        if (dist <= 1e-12) return { x: fixed.x + length, y: fixed.y };
        const s = length / dist;
        return { x: fixed.x + dx * s, y: fixed.y + dy * s };
    }

    private applyBoxAspectConstraint(
        startAnn: { xmin: number; xmax: number; ymin: number; ymax: number },
        part: string,
        limits: { xmin: number; xmax: number; ymin: number; ymax: number }
    ): { xmin: number; xmax: number; ymin: number; ymax: number } {
        const isCorner = part === 'tl' || part === 'tr' || part === 'bl' || part === 'br';
        if (!isCorner) return limits;

        const w0 = Math.max(1e-12, Math.abs(startAnn.xmax - startAnn.xmin));
        const h0 = Math.max(1e-12, Math.abs(startAnn.ymax - startAnn.ymin));
        const ratio = w0 / h0;

        let w = Math.max(1e-12, Math.abs(limits.xmax - limits.xmin));
        let h = Math.max(1e-12, Math.abs(limits.ymax - limits.ymin));
        const relW = Math.abs((w - w0) / w0);
        const relH = Math.abs((h - h0) / h0);

        if (relW >= relH) h = w / ratio;
        else w = h * ratio;

        if (part === 'tl') {
            const anchorX = startAnn.xmax;
            const anchorY = startAnn.ymin;
            return { xmin: anchorX - w, xmax: anchorX, ymin: anchorY, ymax: anchorY + h };
        }
        if (part === 'tr') {
            const anchorX = startAnn.xmin;
            const anchorY = startAnn.ymin;
            return { xmin: anchorX, xmax: anchorX + w, ymin: anchorY, ymax: anchorY + h };
        }
        if (part === 'bl') {
            const anchorX = startAnn.xmax;
            const anchorY = startAnn.ymax;
            return { xmin: anchorX - w, xmax: anchorX, ymin: anchorY - h, ymax: anchorY };
        }

        const anchorX = startAnn.xmin;
        const anchorY = startAnn.ymax;
        return { xmin: anchorX, xmax: anchorX + w, ymin: anchorY - h, ymax: anchorY };
    }

    private applyAnnotationReposition(
        annotations: Axis['annotations'],
        id: string,
        startAnn: any,
        dataDx: number,
        dataDy: number,
        e: MoveEventLike
    ): void {
        if (!annotations || !startAnn || !this.startMouse) return;
        const dataLocked = this.lockDelta(dataDx, dataDy, e);

        if (startAnn.type === 'text') {
            const ref = startAnn.ref ?? 'data';
            const axis = this.activeAxis;
            if (axis) {
                const rect = this.getActiveRect();
                const startClient = this.annotationCoordToClient(axis, startAnn.x, startAnn.y, ref, rect);
                const deltaPx = this.lockDelta(e.clientX - this.startMouse.x, e.clientY - this.startMouse.y, e);
                const targetClientX = startClient.x + deltaPx.dx;
                const targetClientY = startClient.y + deltaPx.dy;
                const targetLocal = {
                    x: targetClientX - rect.left,
                    y: targetClientY - rect.top
                };
                annotations.setTextCenterOverride?.(id, {
                    x: targetLocal.x,
                    y: targetLocal.y
                }, true);
                const next = annotations.pixelToCoord(targetClientX, targetClientY, ref, rect);
                const previewOnly = this.isRepositioning && !this.commitTextDragOnMove;
                if (!previewOnly) {
                    annotations.updateText(id, { x: next.x, y: next.y });
                }
                this.logDraggedTextCenterFast(id, targetLocal);
            } else if (ref === 'data') {
                annotations.updateText(id, { x: startAnn.x + dataLocked.dx, y: startAnn.y + dataLocked.dy });
            } else {
                const rect = this.getActiveRect();
                const s = annotations.pixelToCoord(this.startMouse.x, this.startMouse.y, ref, rect);
                const c = annotations.pixelToCoord(e.clientX, e.clientY, ref, rect);
                const d = this.lockDelta(c.x - s.x, c.y - s.y, e);
                annotations.updateText(id, { x: startAnn.x + d.dx, y: startAnn.y + d.dy });
            }
            return;
        }

        if (startAnn.type === 'band') {
            const delta = startAnn.axis === 'x' ? dataLocked.dx : dataLocked.dy;
            annotations.updateBand(id, { min: startAnn.min + delta, max: startAnn.max + delta });
            return;
        }

        if (startAnn.type === 'box') {
            const newLimits = {
                xmin: startAnn.xmin + dataLocked.dx, xmax: startAnn.xmax + dataLocked.dx,
                ymin: startAnn.ymin + dataLocked.dy, ymax: startAnn.ymax + dataLocked.dy
            };
            annotations.updateBox(id, newLimits);
            this.syncInset(startAnn, newLimits);
            return;
        }

        if (startAnn.type === 'line') {
            annotations.updateLine(id, {
                x1: startAnn.x1 + dataLocked.dx,
                y1: startAnn.y1 + dataLocked.dy,
                x2: startAnn.x2 + dataLocked.dx,
                y2: startAnn.y2 + dataLocked.dy
            });
            return;
        }

        if (startAnn.type === 'callout') {
            const rect = this.getActiveRect();
            const targetRef = startAnn.targetRef ?? 'data';
            const textRef = startAnn.textRef ?? 'data';

            const sTarget = targetRef === 'data'
                ? { x: 0, y: 0 }
                : annotations.pixelToCoord(this.startMouse.x, this.startMouse.y, targetRef, rect);
            const cTarget = targetRef === 'data'
                ? { x: 0, y: 0 }
                : annotations.pixelToCoord(e.clientX, e.clientY, targetRef, rect);
            const targetDelta = targetRef === 'data'
                ? dataLocked
                : this.lockDelta(cTarget.x - sTarget.x, cTarget.y - sTarget.y, e);

            const sText = textRef === 'data'
                ? { x: 0, y: 0 }
                : annotations.pixelToCoord(this.startMouse.x, this.startMouse.y, textRef, rect);
            const cText = textRef === 'data'
                ? { x: 0, y: 0 }
                : annotations.pixelToCoord(e.clientX, e.clientY, textRef, rect);
            const textDelta = textRef === 'data'
                ? dataLocked
                : this.lockDelta(cText.x - sText.x, cText.y - sText.y, e);

            annotations.updateCallout(id, {
                targetX: startAnn.targetX + targetDelta.dx,
                targetY: startAnn.targetY + targetDelta.dy,
                textX: startAnn.textX + textDelta.dx,
                textY: startAnn.textY + textDelta.dy
            });
            return;
        }

        if (startAnn.type === 'path') {
            const ref = startAnn.ref ?? 'data';
            if (!Array.isArray(startAnn.points) || startAnn.points.length === 0) return;
            if (ref === 'data') {
                annotations.updatePath(id, {
                    points: startAnn.points.map((pt: { x: number; y: number }) => ({
                        x: pt.x + dataLocked.dx,
                        y: pt.y + dataLocked.dy
                    }))
                });
            } else {
                const rect = this.getActiveRect();
                const s = annotations.pixelToCoord(this.startMouse.x, this.startMouse.y, ref, rect);
                const c = annotations.pixelToCoord(e.clientX, e.clientY, ref, rect);
                const d = this.lockDelta(c.x - s.x, c.y - s.y, e);
                annotations.updatePath(id, {
                    points: startAnn.points.map((pt: { x: number; y: number }) => ({
                        x: pt.x + d.dx,
                        y: pt.y + d.dy
                    }))
                });
            }
        }
    }

    private annotationCoordToClient(
        axis: Axis,
        x: number,
        y: number,
        ref: 'data' | 'axes' | 'figure' | 'pixel',
        rect: DOMRect
    ): { x: number; y: number } {
        const vp = axis.viewport;
        const margins = axis.margins;

        const containerX = rect.width * vp.x;
        const containerY = rect.height * vp.y;
        const containerW = rect.width * vp.w;
        const containerH = rect.height * vp.h;

        const plotLeft = containerX + margins.left;
        const plotRight = containerX + containerW - margins.right;
        const plotTop = containerY + margins.top;
        const plotBottom = containerY + containerH - margins.bottom;
        const plotW = Math.max(1e-12, plotRight - plotLeft);
        const plotH = Math.max(1e-12, plotBottom - plotTop);

        let localX = 0;
        let localY = 0;

        if (ref === 'axes') {
            localX = plotLeft + x * plotW;
            localY = plotBottom - y * plotH;
        } else if (ref === 'figure') {
            localX = x * rect.width;
            localY = (1 - y) * rect.height;
        } else if (ref === 'pixel') {
            localX = x;
            localY = y;
        } else {
            const xmin = axis.limits.xmin.get();
            const xmax = axis.limits.xmax.get();
            const ymin = axis.limits.ymin.get();
            const ymax = axis.limits.ymax.get();

            const txMin = transformValue(xmin, axis.xScale, axis.xLinearThresh);
            const txMax = transformValue(xmax, axis.xScale, axis.xLinearThresh);
            const tyMin = transformValue(ymin, axis.yScale, axis.yLinearThresh);
            const tyMax = transformValue(ymax, axis.yScale, axis.yLinearThresh);

            const tx = transformValue(x, axis.xScale, axis.xLinearThresh);
            const ty = transformValue(y, axis.yScale, axis.yLinearThresh);

            const relX = Number.isFinite(tx) && Number.isFinite(txMax - txMin) && Math.abs(txMax - txMin) > 1e-12
                ? (tx - txMin) / (txMax - txMin)
                : 0.5;
            const relY = Number.isFinite(ty) && Number.isFinite(tyMax - tyMin) && Math.abs(tyMax - tyMin) > 1e-12
                ? (ty - tyMin) / (tyMax - tyMin)
                : 0.5;

            localX = plotLeft + relX * plotW;
            localY = plotBottom - relY * plotH;
        }

        return {
            x: rect.left + localX,
            y: rect.top + localY
        };
    }

    private isTypingTarget(e: KeyboardEvent): boolean {
        const target = e.target as HTMLElement | null;
        if (!target) return false;
        const tag = target.tagName?.toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
        if ((target as any).isContentEditable) return true;
        return false;
    }

    private savePreset(slot: number) {
        const axis = this.getAxisForShortcut();
        if (!axis) return;
        const preset: AxisViewPreset = {
            axisId: axis.id,
            xmin: axis.limits.xmin.get(),
            xmax: axis.limits.xmax.get(),
            ymin: axis.limits.ymin.get(),
            ymax: axis.limits.ymax.get()
        };
        const cam = axis.camera3D;
        if (cam) {
            preset.camera3d = {
                projection: cam.projection,
                target: [cam.target[0], cam.target[1], cam.target[2]],
                yaw: cam.yaw,
                pitch: cam.pitch,
                distance: cam.distance,
                fovDeg: cam.fovDeg,
                near: cam.near,
                far: cam.far,
                orthoSize: cam.orthoSize
            };
        }
        this.viewPresets.set(slot, preset);
    }

    private applyPreset(slot: number) {
        const preset = this.viewPresets.get(slot);
        if (!preset) return;
        const axis = this.figure.axes.find(a => a.id === preset.axisId) || this.getAxisForShortcut();
        if (!axis) return;
        const cam = axis.camera3D;
        if (cam && preset.camera3d) {
            cam.projection = preset.camera3d.projection;
            cam.target = [...preset.camera3d.target];
            cam.yaw = preset.camera3d.yaw;
            cam.pitch = preset.camera3d.pitch;
            cam.distance = preset.camera3d.distance;
            cam.fovDeg = preset.camera3d.fovDeg;
            cam.near = preset.camera3d.near;
            cam.far = preset.camera3d.far;
            cam.orthoSize = preset.camera3d.orthoSize;
            cam.version.set(cam.version.get() + 1);
        }
        batch(() => {
            axis.limits.xmin.set(preset.xmin);
            axis.limits.xmax.set(preset.xmax);
            axis.limits.ymin.set(preset.ymin);
            axis.limits.ymax.set(preset.ymax);
        });
        axis.onRequestRender?.();
    }

    private resetAxisViewHome(axis: Axis): void {
        if (axis.camera3D) {
            const bounds = this.getAxis3DBounds(axis);
            if (bounds) {
                axis.camera3D.fitBounds(bounds);
            } else {
                axis.enable3D({
                    projection: 'perspective',
                    target: [0, 0, 0],
                    yaw: 0.75,
                    pitch: 0.35,
                    distance: 24,
                    fovDeg: 45
                });
            }
            axis.onRequestRender?.();
            return;
        }
        axis.limits.xmin.set(0);
        axis.limits.xmax.set(10);
        axis.limits.ymin.set(0);
        axis.limits.ymax.set(10);
        axis.onRequestRender?.();
    }

    private getAxis3DBounds(axis: Axis): {
        xmin: number;
        xmax: number;
        ymin: number;
        ymax: number;
        zmin: number;
        zmax: number;
    } | null {
        return axis.get3DBounds();
    }

    private getAxisForShortcut(): Axis | null {
        if (this.lastMouse) {
            const rect = this.getCanvasRect();
            const ndc = this.clientToNDC(this.lastMouse.x, this.lastMouse.y, rect);
            const axis = this.getAxisAt(ndc.x, ndc.y);
            if (axis) return axis;
        }
        return this.figure.axes[0] ?? null;
    }



    private addGlobalListeners() {
        window.addEventListener('mousemove', this.onMoveBound);
        window.addEventListener('mouseup', this.onUpBound);
    }

    private removeGlobalListeners() {
        window.removeEventListener('mousemove', this.onMoveBound);
        window.removeEventListener('mouseup', this.onUpBound);
    }

    private SetupViewportDrag(e: MouseEvent) {
        this.startMouse = { x: e.clientX, y: e.clientY };
        this.startViewport = { ...this.activeAxis!.viewport };
        this.startCanvasRect = this.getCanvasRect();
        this.beginInteractionLod(this.activeAxis);
        this.addGlobalListeners();
        document.body.style.cursor = this.isMovingViewport ? 'move' : 'nwse-resize'; // Simplified cursor setting for start
    }

    private shouldEnableInsetFrameDragForCurrentTool(): boolean {
        // Box/selection tools should target inset data, not move/resize the inset frame.
        return this.currentTool === 'None' || this.currentTool === 'Pan' || this.currentTool === 'Erase';
    }

    private getInteractionTarget(clientX: number, clientY: number, includeInsetFrame: boolean = true) {
        // 1. Inset Borders (Resize) - Top-Down
        if (includeInsetFrame) {
            for (let i = this.axes.length - 1; i >= 0; i--) {
                const ax = this.axes[i];
                if (ax.parentAxis) {
                    const part = this.getViewportResizePart(ax, clientX, clientY);
                    if (part) return { type: 'inset-resize', axis: ax, part };
                }
            }
        }

        // 2. Annotations - Via AxisUnderMouse (NDC)
        // Note: getAxisAt is already Top-Down
        const ndc = this.clientToNDC(clientX, clientY);
        const axis = this.getAxisAt(ndc.x, ndc.y);

        if (axis?.annotations) {
            const hit = axis.annotations.getAnnotationsAt(clientX, clientY);
            if (hit) return { type: 'annotation', axis, hit };
        }

        // 3. Inset Body (Move) - Top-Down Check
        // If we hit an inset via getAxisAt (which is precise NDC check), treat as move
        if (includeInsetFrame && axis && axis.parentAxis) {
            return { type: 'inset-move', axis };
        }

        return null;
    }

    public onDown(e: MouseEvent, explicitAxis?: Axis, explicitId?: string) {
        if (this.disposed) return;
        // console.log('[Interaction] onDown', e.clientX, e.clientY, e.target);
        if (e.button === 0) e.preventDefault(); // Prevent browser selection

        // 1. Right Click Cancellation
        if (e.button === 2) {
            if (this.activeAxis && (this.isPlacingBand || this.isPlacingLine) && this.activeAnnotationId) {
                this.activeAxis.annotations?.removeAnnotation(this.activeAnnotationId);
                this.removeFromAnnotationSelection(this.activeAnnotationId);
            }
            this.isPlacingBand = false;
            this.isPlacingLine = false;
            this.isPlacingBox = false;
            this.isRepositioning = false;
            this.selectionBox.style.display = 'none';
            this.resetSelectionState();
            this.activeAnnotationId = null;
            if (this.onLayerChange) this.onLayerChange();
            return;
        }

        if (e.button !== 0) return;

        if (this.currentTool === 'Brush' || this.currentTool === 'Lasso') {
            const ndc = this.clientToNDC(e.clientX, e.clientY);
            const axis = this.getAxisAt(ndc.x, ndc.y);
            if (!axis) return;
            this.activeAxis = axis;
            this.startMouse = { x: e.clientX, y: e.clientY };
            this.startCanvasRect = this.getCanvasRect();

            if (this.currentTool === 'Brush') {
                this.brushActive = true;
                this.selectionBox.style.display = 'block';
                this.setSelectionBoxFromClient(e.clientX, e.clientY, e.clientX, e.clientY, this.getActiveRect());
            } else {
                this.lassoActive = true;
                this.lassoPoints = [this.clientToLocal(e.clientX, e.clientY, this.getActiveRect())];
                this.lassoSvg.style.display = 'block';
                this.updateLassoPath();
            }

            this.addGlobalListeners();
            return;
        }

        // 1.5 Delegate to GPU Annotation Tool
        const rect = this.getActiveRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        if (this.figure.annotationTool && this.figure.annotationTool.onMouseDown(localX, localY)) {
            this.requestRender();
            return;
        }


        // 2. Finalize Sticky Placement
        if (this.isPlacingBand || this.isPlacingLine || this.isPlacingBox) {
            // ... (keep existing sticky logic, it's lengthy but independent)
            if (this.isPlacingBox) {
                const activeAxis = this.activeAxis;
                const startPoint = this.startPoint;
                if (startPoint && activeAxis) {
                    this.selectionBox.style.display = 'none';
                    const annotations = activeAxis.annotations;
                    const rawDp = this.clientToData(activeAxis, e.clientX, e.clientY, this.getActiveRect());
                    const dp = (rawDp && this.currentTool === 'Rect')
                        ? this.maybeSnapPoint(
                            activeAxis,
                            rawDp,
                            this.snapshotMove(e),
                            this.getActiveRect(),
                            this.getAxisParams(activeAxis),
                            true
                        )
                        : rawDp;
                    if (dp) {
                        const dx = Math.abs(e.clientX - (this.startMouse?.x ?? 0));
                        const dy = Math.abs(e.clientY - (this.startMouse?.y ?? 0));
                        if (dx > 5 && dy > 5) {
                            if (this.currentTool === 'Zoom') {
                                batch(() => {
                                    activeAxis.limits.xmin.set(Math.min(startPoint.x, dp.x));
                                    activeAxis.limits.xmax.set(Math.max(startPoint.x, dp.x));
                                    activeAxis.limits.ymin.set(Math.min(startPoint.y, dp.y));
                                    activeAxis.limits.ymax.set(Math.max(startPoint.y, dp.y));
                                });
                            } else if (this.currentTool === 'Inset' && annotations) {
                                annotations.addInset({
                                    xmin: Math.min(startPoint.x, dp.x),
                                    xmax: Math.max(startPoint.x, dp.x),
                                    ymin: Math.min(startPoint.y, dp.y),
                                    ymax: Math.max(startPoint.y, dp.y)
                                });
                                if (this.onLayerChange) this.onLayerChange();
                            } else if (this.currentTool === 'Rect' && annotations) {
                                const id = annotations.addBox({
                                    xmin: Math.min(startPoint.x, dp.x),
                                    xmax: Math.max(startPoint.x, dp.x),
                                    ymin: Math.min(startPoint.y, dp.y),
                                    ymax: Math.max(startPoint.y, dp.y),
                                    color: 'rgba(255, 183, 0, 0.20)',
                                    edgeColor: '#c47f00',
                                    edgeWidth: 2
                                });
                                this.setSingleAnnotationSelection(activeAxis, id);
                                if (this.onLayerChange) this.onLayerChange();
                            }
                        }
                    }
                }
            } else if (this.isPlacingBand && this.activeAxis && this.activeAnnotationId) {
                const annotations = this.activeAxis.annotations;
                const ann = annotations?.getAnnotationById(this.activeAnnotationId);
                if (ann && ann.type === 'band') {
                    const min = ann.min;
                    const max = ann.max;
                    if (Math.abs(max - min) < 1e-9) {
                        const p = this.getAxisParams(this.activeAxis);
                        const defaultWidth = (ann.axis === 'x' ? (p.xmax - p.xmin) : (p.ymax - p.ymin)) * 0.1;
                        const center = min;
                        annotations?.updateBand(this.activeAnnotationId, {
                            min: center - defaultWidth / 2,
                            max: center + defaultWidth / 2
                        });
                    }
                }
            } else if (this.isPlacingLine && this.activeAxis && this.activeAnnotationId) {
                const annotations = this.activeAxis.annotations;
                const ann = annotations?.getAnnotationById(this.activeAnnotationId);
                if (ann && ann.type === 'line') {
                    const dx = ann.x2 - ann.x1;
                    const dy = ann.y2 - ann.y1;
                    const len2 = dx * dx + dy * dy;
                    if (len2 < 1e-12) {
                        const p = this.getAxisParams(this.activeAxis);
                        const d = (p.xmax - p.xmin) * 0.1;
                        annotations?.updateLine(this.activeAnnotationId, {
                            x2: ann.x1 + d,
                            y2: ann.y1
                        });
                    }
                }
            }

            this.isPlacingBand = false;
            this.isPlacingLine = false;
            this.isPlacingBox = false;
            this.activeAnnotationId = null;
            this.startPoint = null;
            this.startMouse = null;
            this.startAnnotationState = null;
            this.startAnnotationStatesById = null;
            this.startAxisLimits = null;

            if (this.currentTool !== 'Zoom') {
                this.setTool('None');
            }
            return;
        }

        // 3. Unified Interaction Target Check
        let target = null;
        if (explicitAxis && explicitId) {
            const hit = explicitAxis.annotations?.getAnnotationsAt(e.clientX, e.clientY);
            if (hit && hit.id === explicitId) {
                target = { type: 'annotation' as const, axis: explicitAxis, hit };
            }
        }

        if (!target) {
            target = this.getInteractionTarget(
                e.clientX,
                e.clientY,
                this.shouldEnableInsetFrameDragForCurrentTool()
            );
        }

        if (target) {
            this.activeAxis = target.axis;

            if (target.type === 'inset-resize') {
                this.isResizingViewport = true;
                this.viewportResizePart = target.part || null;
                this.SetupViewportDrag(e);
                return;
            }

            if (target.type === 'annotation') {
                const hit = target.hit!;
                const annotations = target.axis.annotations!;
                if (this.currentTool === 'Erase') {
                    if (this.lockedAnnotationIds.has(hit.id)) {
                        this.setSingleAnnotationSelection(target.axis, hit.id);
                        return;
                    }
                    annotations.removeAnnotation(hit.id);
                    this.lockedAnnotationIds.delete(hit.id);
                    this.removeFromAnnotationSelection(hit.id);
                    if (this.onLayerChange) this.onLayerChange();
                    this.requestRender();
                    return;
                }
                const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                if (additive) {
                    this.toggleAnnotationSelection(target.axis, hit.id);
                    return;
                }

                const existingSelected = this.getSelectedAnnotationIds(target.axis);
                const preserveGroupSelection = existingSelected.length > 1 && existingSelected.includes(hit.id);

                if (this.lockedAnnotationIds.has(hit.id)) {
                    if (!preserveGroupSelection) {
                        this.setSingleAnnotationSelection(target.axis, hit.id);
                    }
                    return;
                }

                this.activeAnnotationId = hit.id;
                if (!preserveGroupSelection) {
                    this.setSingleAnnotationSelection(target.axis, hit.id);
                }
                this.activeAnnotationPart = hit.part;
                this.isRepositioning = hit.part === 'center';
                this.isResizing = hit.part !== 'center';
                this.startMouse = { x: e.clientX, y: e.clientY };
                this.startPoint = annotations.pixelToData(e.clientX, e.clientY, this.getActiveRect());
                this.startAnnotationState = annotations.getAnnotationById(hit.id);
                this.startAnnotationStatesById = null;
                if (this.isRepositioning && this.startAnnotationState?.type === 'text') {
                    annotations.deselectText();
                }
                const selectedIds = this.getSelectedAnnotationIds(target.axis);
                if (this.isRepositioning && selectedIds.length > 1 && selectedIds.includes(hit.id)) {
                    const grouped = new Map<string, any>();
                    for (const id of selectedIds) {
                        if (id === hit.id) continue;
                        if (this.lockedAnnotationIds.has(id)) continue;
                        const st = annotations.getAnnotationById(id);
                        if (st) grouped.set(id, st);
                    }
                    if (grouped.size > 0) {
                        grouped.set(hit.id, this.startAnnotationState);
                        this.startAnnotationStatesById = grouped;
                    }
                }
                this.startCanvasRect = this.getCanvasRect();

                // Set cursor immediately
                if (hit.part === 'center') document.body.style.cursor = 'move';
                else if (hit.part === 'left' || hit.part === 'right') document.body.style.cursor = 'ew-resize';
                else if (hit.part === 'top' || hit.part === 'bottom') document.body.style.cursor = 'ns-resize';
                else if (hit.part === 'tl' || hit.part === 'br') document.body.style.cursor = 'nwse-resize';
                else if (hit.part === 'tr' || hit.part === 'bl') document.body.style.cursor = 'nesw-resize';
                else if (hit.part === 'start' || hit.part === 'end') document.body.style.cursor = 'crosshair';

                this.addGlobalListeners();
                return;
            }

            if (target.type === 'inset-move') {
                this.isMovingViewport = true;
                this.SetupViewportDrag(e);
                return;
            }
        }

        if (this.currentTool === 'None') {
            e.preventDefault();
            const ndc = this.clientToNDC(e.clientX, e.clientY);
            const axis = this.getAxisAt(ndc.x, ndc.y);
            this.clearAnnotationSelection();

            if (axis) {
                this.applyClickSelection(axis, e.clientX, e.clientY, this.getActiveRect());
            } else {
                this.selectionManager.clear();
            }
            this.requestRender();

            if (this.selectionEnabled) {
                if (this.tooltipPinned) {
                    this.tooltipPinned = false;
                    this.tooltipPinnedPos = null;
                    this.hideTooltip();
                } else {
                    void this.pickAndShowTooltip(this.snapshotMove(e), true);
                }
            }
            return;
        }

        // Fallback: Axis found but no specific interaction (e.g. Pan Main Plot)
        // Or if target was null but we clicked on Main Plot
        const ndc = this.clientToNDC(e.clientX, e.clientY);
        this.activeAxis = this.getAxisAt(ndc.x, ndc.y);

        if (!this.activeAxis) return;

        // Start new placement or Pan
        const annotations = this.activeAxis.annotations;
        if (annotations?.deselectText) annotations.deselectText();

        const activeRect = this.getActiveRect();
        const axisLimits = this.getAxisParams(this.activeAxis);
        const moveLike = this.snapshotMove(e);
        const rawDataPos = this.clientToData(this.activeAxis, e.clientX, e.clientY, activeRect);
        const dataPos = rawDataPos
            ? this.maybeSnapPoint(this.activeAxis, rawDataPos, moveLike, activeRect, axisLimits, true)
            : null;

        if (this.currentTool === 'Erase') {
            return;
        }

        if (this.currentTool === 'VBand' || this.currentTool === 'HBand') {
            if (dataPos && annotations) {
                this.isPlacingBand = true;
                this.startPoint = dataPos;
                this.startMouse = { x: e.clientX, y: e.clientY };
                this.startCanvasRect = this.getCanvasRect();
                const axis = this.currentTool === 'VBand' ? 'x' : 'y';
                this.activeAnnotationId = annotations.addBand({
                    axis,
                    min: axis === 'x' ? dataPos.x : dataPos.y,
                    max: axis === 'x' ? dataPos.x : dataPos.y,
                    color: 'rgba(0, 120, 255, 0.3)',
                    opacity: 0.5
                });
                this.setSingleAnnotationSelection(this.activeAxis, this.activeAnnotationId);
                if (this.onLayerChange) this.onLayerChange();
                this.addGlobalListeners(); // Start tracking globally
            }
            return;
        }

        if (this.currentTool === 'Zoom' || this.currentTool === 'Inset' || this.currentTool === 'Rect') {
            if (dataPos) {
                this.isPlacingBox = true;
                this.startPoint = dataPos;
                this.startMouse = { x: e.clientX, y: e.clientY };
                this.startCanvasRect = this.getCanvasRect();
                this.selectionBox.style.display = 'block';
                this.setSelectionBoxFromClient(e.clientX, e.clientY, e.clientX, e.clientY, this.getActiveRect());
                this.addGlobalListeners();
            }
            return;
        }

        // 4. Hold-to-Drag Navigation (Pan)
        if (this.currentTool === 'Pan') {
            this.isDragging = true;
            this.startMouse = { x: e.clientX, y: e.clientY };
            const p = this.getAxisParams(this.activeAxis);
            this.startAxisLimits = { xmin: p.xmin, xmax: p.xmax, ymin: p.ymin, ymax: p.ymax };
            this.startCanvasRect = this.getCanvasRect();
            this.beginInteractionLod(this.activeAxis);
            this.addGlobalListeners();
        } else if (this.currentTool === 'Text') {
            if (dataPos && annotations) {
                const id = annotations.addText({ x: dataPos.x, y: dataPos.y, text: 'Text Node' }); // Plain text
                this.setSingleAnnotationSelection(this.activeAxis, id);
                if (this.onLayerChange) this.onLayerChange();
                this.logCreatedTextCenter(this.activeAxis, id);
                this.ghostTextElement.style.display = 'none';
                this.setTool('None');
            }
        } else if (this.currentTool === 'FancyBox') {
            if (dataPos && annotations) {
                const id = annotations.addText({
                    x: dataPos.x,
                    y: dataPos.y,
                    text: 'Fancy Box',
                    boxStyle: 'square', // Default to square
                    bgColor: '#e6e6e6',
                    borderWidth: 1
                });
                this.setSingleAnnotationSelection(this.activeAxis, id);
                if (this.onLayerChange) this.onLayerChange();
                this.logCreatedTextCenter(this.activeAxis, id);
                this.ghostTextElement.style.display = 'none';
                this.setTool('None');
            }
        } else if (this.currentTool === 'Line') {
            if (dataPos && annotations) {
                // Drag Creation
                this.isPlacingLine = true;
                this.startPoint = dataPos;
                this.startMouse = { x: e.clientX, y: e.clientY };
                this.startCanvasRect = this.getCanvasRect();

                this.activeAnnotationId = annotations.addLine({
                    x1: dataPos.x, y1: dataPos.y,
                    x2: dataPos.x, y2: dataPos.y, // Initially zero length
                    color: '#333333',
                    width: 2,
                    arrowEnd: true // Default to arrow?
                });
                this.setSingleAnnotationSelection(this.activeAxis, this.activeAnnotationId);

                if (this.onLayerChange) this.onLayerChange();
                this.addGlobalListeners();
            }
        }

        // Ensure starting rect is captured for all interactions
        if (!this.startCanvasRect) {
            this.startCanvasRect = this.getCanvasRect();
        }
    }

    private getViewportResizePart(axis: Axis, clientX: number, clientY: number): string | null {
        if (!axis.parentAxis) return null; // Only Insets

        const rect = this.getActiveRect();
        const vp = axis.viewport;
        // Viewport in pixels
        const vx = rect.left + vp.x * rect.width;
        const vy = rect.top + vp.y * rect.height;
        const vw = vp.w * rect.width;
        const vh = vp.h * rect.height;

        const threshold = 15;
        const nearL = Math.abs(clientX - vx) < threshold;
        const nearR = Math.abs(clientX - (vx + vw)) < threshold;
        const nearT = Math.abs(clientY - vy) < threshold;
        const nearB = Math.abs(clientY - (vy + vh)) < threshold;

        // Check if inside generic rect (essential for filtering clicks far away)
        // If outside extended rect, quick fail
        if (clientX < vx - threshold || clientX > vx + vw + threshold ||
            clientY < vy - threshold || clientY > vy + vh + threshold) {
            return null;
        }

        if (nearL && nearT) return 'tl';
        if (nearR && nearT) return 'tr';
        if (nearL && nearB) return 'bl';
        if (nearR && nearB) return 'br';
        if (nearL) return 'left';
        if (nearR) return 'right';
        if (nearT) return 'top';
        if (nearB) return 'bottom';

        return null;
    }

    private onMove(e: MouseEvent) {
        if (this.disposed) return;
        this.pendingMove = this.snapshotMove(e);
        this.scheduleFrame();
    }

    private handleMove(e: MoveEventLike) {
        this.lastMouse = { x: e.clientX, y: e.clientY };

        if (this.brushActive && this.startMouse) {
            this.setSelectionBoxFromClient(this.startMouse.x, this.startMouse.y, e.clientX, e.clientY, this.getActiveRect());
            this.hideCrosshair();
            this.hideTooltip();
            return;
        }

        if (this.lassoActive) {
            const local = this.clientToLocal(e.clientX, e.clientY, this.getActiveRect());
            const last = this.lassoPoints[this.lassoPoints.length - 1];
            const dx = local.x - last.x;
            const dy = local.y - last.y;
            if (dx * dx + dy * dy > 16) {
                this.lassoPoints.push(local);
                this.updateLassoPath();
            }
            this.hideCrosshair();
            this.hideTooltip();
            return;
        }

        // Ghost Text Logic
        if (this.currentTool === 'Text' || this.currentTool === 'FancyBox') {
            this.ghostTextElement.style.display = 'block';
            this.ghostTextElement.style.left = `${e.clientX}px`;
            this.ghostTextElement.style.top = `${e.clientY}px`;
        } else {
            this.ghostTextElement.style.display = 'none';
        }

        // const ndc = this.clientToNDC(e.clientX, e.clientY);
        // const axisUnderMouse = this.getAxisAt(ndc.x, ndc.y); // Unused

        const isInteracting = this.isDragging || this.isPlacingBand || this.isPlacingBox ||
            this.isPlacingLine ||
            this.isRepositioning || this.isResizing ||
            this.isResizingViewport || this.isMovingViewport;

        if (!isInteracting) {
            this.updateCrosshair(e);
            this.updateSliceReadout(e);
            this.requestTooltip(e);
            const target = this.getInteractionTarget(
                e.clientX,
                e.clientY,
                this.shouldEnableInsetFrameDragForCurrentTool()
            );

            if (target) {
                if (target.type === 'inset-resize') {
                    const part = target.part;
                    if (part === 'left' || part === 'right') document.body.style.cursor = 'ew-resize';
                    else if (part === 'top' || part === 'bottom') document.body.style.cursor = 'ns-resize';
                    else if (part === 'tl' || part === 'br') document.body.style.cursor = 'nwse-resize';
                    else if (part === 'tr' || part === 'bl') document.body.style.cursor = 'nesw-resize';
                    return;
                }

                if (target.type === 'annotation') {
                    if (this.currentTool === 'Erase') {
                        document.body.style.cursor = 'not-allowed';
                        return;
                    }
                    const hit = target.hit!;
                    if (hit.part === 'center') document.body.style.cursor = 'move';
                    else if (hit.part === 'left' || hit.part === 'right') document.body.style.cursor = 'ew-resize';
                    else if (hit.part === 'top' || hit.part === 'bottom') document.body.style.cursor = 'ns-resize';
                    else if (hit.part === 'tl' || hit.part === 'br') document.body.style.cursor = 'nwse-resize';
                    else if (hit.part === 'tr' || hit.part === 'bl') document.body.style.cursor = 'nesw-resize';
                    else if (hit.part === 'start' || hit.part === 'end') document.body.style.cursor = 'crosshair';
                    return;
                }

                if (target.type === 'inset-move') {
                    document.body.style.cursor = 'move';
                    return;
                }
            }

            if (this.currentTool === 'Erase') {
                document.body.style.cursor = 'not-allowed';
                return;
            }
            if (this.currentTool === 'Rect' || this.currentTool === 'Line') {
                document.body.style.cursor = 'crosshair';
                return;
            }
            document.body.style.cursor = '';
            return;
        }

        this.hideCrosshair();
        this.hideTooltip();

        if (!this.activeAxis) {
            // Check GPU Annotation Tool Drag
            const rect = this.getActiveRect();
            const localX = e.clientX - rect.left;
            const localY = e.clientY - rect.top;
            if (this.figure.annotationTool && this.figure.annotationTool.onMouseMove(localX, localY)) {
                this.requestRender();
                return;
            }
            return;
        }

        // --- INTERACTION LOGIC --- 

        // 0. Viewport Resize/Move (High Priority, no data dependency required if moving frame)
        if (this.isResizingViewport || this.isMovingViewport) {
            if (!this.startMouse || !this.startViewport || !this.startCanvasRect) return;

            const dxPct = (e.clientX - this.startMouse.x) / this.startCanvasRect.width;
            const dyPct = (e.clientY - this.startMouse.y) / this.startCanvasRect.height;

            const newVp = { ...this.startViewport };

            if (this.isMovingViewport) {
                newVp.x += dxPct;
                newVp.y += dyPct;
            } else if (this.viewportResizePart) {
                const p = this.viewportResizePart;
                const isL = p === 'left' || p === 'tl' || p === 'bl';
                const isR = p === 'right' || p === 'tr' || p === 'br';
                const isT = p === 'top' || p === 'tl' || p === 'tr';
                const isB = p === 'bottom' || p === 'bl' || p === 'br';

                if (isL) { newVp.x += dxPct; newVp.w -= dxPct; }
                if (isR) { newVp.w += dxPct; }
                if (isT) { newVp.y += dyPct; newVp.h -= dyPct; }
                if (isB) { newVp.h += dyPct; }

                // Min Size Check
                if (newVp.w < 0.05) newVp.w = 0.05;
                if (newVp.h < 0.05) newVp.h = 0.05;
            }

            // Strict Clamping to Canvas Bounds [0, 1]
            if (newVp.x < 0) newVp.x = 0;
            if (newVp.y < 0) newVp.y = 0;
            if (newVp.x + newVp.w > 1) {
                if (this.isMovingViewport) newVp.x = 1 - newVp.w;
                else newVp.w = 1 - newVp.x;
            }
            if (newVp.y + newVp.h > 1) {
                if (this.isMovingViewport) newVp.y = 1 - newVp.h;
                else newVp.h = 1 - newVp.y;
            }

            this.activeAxis.setOpts({ viewport: newVp });
            return;
        }

        const annotations = this.activeAxis.annotations;
        const liveRect = this.getActiveRect();

        // 1. Sticky Annotation Interactions (Placement or Repositioning)
        if (this.activeAnnotationId) {
            if (!annotations) return;
            if (!annotations.pixelToData(e.clientX, e.clientY, liveRect)) return;
            const ann = annotations.getAnnotationById(this.activeAnnotationId);
            const startAnn = this.startAnnotationState;
            if (!ann || !this.startMouse || !this.startCanvasRect) return;

            const rect = this.startCanvasRect;
            const p = this.startAxisLimits ?? this.getAxisParams(this.activeAxis);
            const startData = this.clientToDataWithLimits(this.activeAxis, this.startMouse.x, this.startMouse.y, rect, p);
            const currentRaw = this.clientToDataWithLimits(this.activeAxis, e.clientX, e.clientY, rect, p);
            const currentData = this.maybeSnapPoint(this.activeAxis, currentRaw, e, rect, p, true);
            const dataDx = currentData.x - startData.x;
            const dataDy = currentData.y - startData.y;

            if (this.isPlacingBand && ann.type === 'band' && this.startPoint) {
                const val = ann.axis === 'x' ? this.startPoint.x + dataDx : this.startPoint.y + dataDy;
                const startVal = ann.axis === 'x' ? this.startPoint.x : this.startPoint.y;
                annotations.updateBand(this.activeAnnotationId, {
                    min: Math.min(startVal, val),
                    max: Math.max(startVal, val)
                });
            } else if (this.isResizing && this.activeAnnotationPart && startAnn) {
                const part = this.activeAnnotationPart;
                if (ann.type === 'band') {
                    if (part === 'left') annotations.updateBand(this.activeAnnotationId, { min: startAnn.min + dataDx });
                    else if (part === 'right') annotations.updateBand(this.activeAnnotationId, { max: startAnn.max + dataDx });
                    else if (part === 'top') annotations.updateBand(this.activeAnnotationId, { max: startAnn.max + dataDy });
                    else if (part === 'bottom') annotations.updateBand(this.activeAnnotationId, { min: startAnn.min + dataDy });
                } else if (ann.type === 'box') {
                    const limits = { xmin: startAnn.xmin, xmax: startAnn.xmax, ymin: startAnn.ymin, ymax: startAnn.ymax };
                    const isL = part === 'left' || part === 'tl' || part === 'bl';
                    const isR = part === 'right' || part === 'tr' || part === 'br';
                    const isT = part === 'top' || part === 'tl' || part === 'tr';
                    const isB = part === 'bottom' || part === 'bl' || part === 'br';

                    if (isL) limits.xmin = startAnn.xmin + dataDx;
                    if (isR) limits.xmax = startAnn.xmax + dataDx;
                    if (isT) limits.ymax = startAnn.ymax + dataDy;
                    if (isB) limits.ymin = startAnn.ymin + dataDy;

                    const finalLimits = {
                        xmin: Math.min(limits.xmin, limits.xmax),
                        xmax: Math.max(limits.xmin, limits.xmax),
                        ymin: Math.min(limits.ymin, limits.ymax),
                        ymax: Math.max(limits.ymin, limits.ymax)
                    };
                    const constrained = e.shiftKey
                        ? this.applyBoxAspectConstraint(startAnn, part, finalLimits)
                        : finalLimits;
                    annotations.updateBox(this.activeAnnotationId, constrained);
                    this.syncInset(ann, constrained);
                } else if (ann.type === 'line') {
                    // Line Endpoint Drag
                    const part = this.activeAnnotationPart;

                    let targetX = startAnn.x1 + dataDx;
                    let targetY = startAnn.y1 + dataDy;
                    let fixedX = startAnn.x2;
                    let fixedY = startAnn.y2;

                    if (part === 'start') {
                        // Start is moving, End is fixed
                        fixedX = startAnn.x2;
                        fixedY = startAnn.y2;
                        targetX = startAnn.x1 + dataDx;
                        targetY = startAnn.y1 + dataDy;
                    } else if (part === 'end') {
                        // End is moving, Start is fixed
                        fixedX = startAnn.x1;
                        fixedY = startAnn.y1;
                        targetX = startAnn.x2 + dataDx;
                        targetY = startAnn.y2 + dataDy;
                    }

                    // Angle Snapping (PowerPoint Style)
                    if (e.shiftKey && this.snapAngleEnabled) {
                        const axis = this.activeAxis;
                        if (axis) {
                            // Helper: Data to Pixel
                            const rect = this.getActiveRect();
                            const p = this.startAxisLimits ?? this.getAxisParams(axis); // Stable limits

                            // 1. Convert Fixed Point to Pixels
                            const fixedPx = this.dataToClientWithLimits(axis, fixedX, fixedY, rect, p);

                            // 2. Use Mouse Position as Target (Pixel Space)
                            let targetPxX = e.clientX;
                            let targetPxY = e.clientY;

                            // 3. Snap in Pixels
                            const dx = targetPxX - fixedPx.x;
                            const dy = targetPxY - fixedPx.y; // Screen Y Down
                            const angle = Math.atan2(dy, dx);
                            const dist = Math.sqrt(dx * dx + dy * dy);

                            const snapAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);

                            targetPxX = fixedPx.x + Math.cos(snapAngle) * dist;
                            targetPxY = fixedPx.y + Math.sin(snapAngle) * dist;

                            // 4. Convert Back to Data
                            const newData = this.clientToDataWithLimits(axis, targetPxX, targetPxY, rect, p);
                            targetX = newData.x;
                            targetY = newData.y;
                        } else {
                            // Fallback to Data Space if no axis context (unlikely)
                            const dx = targetX - fixedX;
                            const dy = targetY - fixedY;
                            const angle = Math.atan2(dy, dx);
                            const dist = Math.sqrt(dx * dx + dy * dy);
                            const snapAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
                            targetX = fixedX + Math.cos(snapAngle) * dist;
                            targetY = fixedY + Math.sin(snapAngle) * dist;
                        }
                    }

                    const snappedPoint = this.maybeSnapDataPoint(
                        this.activeAxis,
                        targetX,
                        targetY,
                        e,
                        rect,
                        p
                    );
                    targetX = snappedPoint.x;
                    targetY = snappedPoint.y;

                    if (e.ctrlKey || e.metaKey) {
                        const originalLen = Math.hypot(startAnn.x2 - startAnn.x1, startAnn.y2 - startAnn.y1);
                        const fixed = { x: fixedX, y: fixedY };
                        const constrained = this.enforceFixedLength(fixed, { x: targetX, y: targetY }, originalLen);
                        targetX = constrained.x;
                        targetY = constrained.y;
                    }

                    if (part === 'start') {
                        annotations.updateLine(this.activeAnnotationId, { x1: targetX, y1: targetY });
                    } else if (part === 'end') {
                        annotations.updateLine(this.activeAnnotationId, { x2: targetX, y2: targetY });
                    }
                } else if (ann.type === 'path' && (part === 'start' || part === 'end') && Array.isArray(startAnn.points) && startAnn.points.length > 0) {
                    const ref = startAnn.ref ?? 'data';
                    const nextPoints = startAnn.points.map((pt: { x: number; y: number }) => ({ x: pt.x, y: pt.y }));
                    const pointIndex = part === 'start' ? 0 : nextPoints.length - 1;
                    if (pointIndex < 0 || pointIndex >= nextPoints.length) return;

                    if (ref === 'data') {
                        let targetX = nextPoints[pointIndex].x + dataDx;
                        let targetY = nextPoints[pointIndex].y + dataDy;
                        const snappedPoint = this.maybeSnapDataPoint(
                            this.activeAxis,
                            targetX,
                            targetY,
                            e,
                            rect,
                            p
                        );
                        targetX = snappedPoint.x;
                        targetY = snappedPoint.y;
                        nextPoints[pointIndex] = { x: targetX, y: targetY };
                    } else {
                        const startRef = annotations.pixelToCoord(this.startMouse.x, this.startMouse.y, ref, rect);
                        const curRef = annotations.pixelToCoord(e.clientX, e.clientY, ref, rect);
                        const refDelta = this.lockDelta(curRef.x - startRef.x, curRef.y - startRef.y, e);
                        nextPoints[pointIndex] = {
                            x: startAnn.points[pointIndex].x + refDelta.dx,
                            y: startAnn.points[pointIndex].y + refDelta.dy
                        };
                    }
                    annotations.updatePath(this.activeAnnotationId, { points: nextPoints });
                }
            } else if (this.isRepositioning) {
                if (this.startAnnotationStatesById && this.startAnnotationStatesById.size > 0) {
                    for (const [id, state] of this.startAnnotationStatesById.entries()) {
                        this.applyAnnotationReposition(annotations, id, state, dataDx, dataDy, e);
                    }
                } else if (startAnn) {
                    this.applyAnnotationReposition(annotations, this.activeAnnotationId, startAnn, dataDx, dataDy, e);
                }
            } else if (this.isPlacingLine && ann.type === 'line' && this.startPoint) {
                // Creation Drag (Treat as dragging End point)
                let targetX = this.startPoint.x + dataDx;
                let targetY = this.startPoint.y + dataDy;
                const fixedX = this.startPoint.x;
                const fixedY = this.startPoint.y;

                if (e.shiftKey && this.snapAngleEnabled) {
                    const axis = this.activeAxis;
                    if (axis) {
                        // Helper: Data to Pixel (Copied from Resize logic)
                        const rect = this.getActiveRect();
                        const p = this.startAxisLimits ?? this.getAxisParams(axis); // Stable limits
                        const fixedPx = this.dataToClientWithLimits(axis, fixedX, fixedY, rect, p);
                        let targetPxX = e.clientX;
                        let targetPxY = e.clientY;

                        const dx = targetPxX - fixedPx.x;
                        const dy = targetPxY - fixedPx.y;
                        const angle = Math.atan2(dy, dx);
                        const dist = Math.sqrt(dx * dx + dy * dy);

                        const snapAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);

                        targetPxX = fixedPx.x + Math.cos(snapAngle) * dist;
                        targetPxY = fixedPx.y + Math.sin(snapAngle) * dist;

                        const newData = this.clientToDataWithLimits(axis, targetPxX, targetPxY, rect, p);
                        targetX = newData.x;
                        targetY = newData.y;
                    }
                }

                const snappedPoint = this.maybeSnapDataPoint(
                    this.activeAxis,
                    targetX,
                    targetY,
                    e,
                    rect,
                    p
                );
                targetX = snappedPoint.x;
                targetY = snappedPoint.y;

                annotations.updateLine(this.activeAnnotationId, {
                    x2: targetX,
                    y2: targetY
                });
            }
            return;
        }

        // 2. Sticky Box Zoom
        if (this.isPlacingBox && this.startMouse) {
            this.setSelectionBoxFromClient(this.startMouse.x, this.startMouse.y, e.clientX, e.clientY, this.getActiveRect());
            return;
        }

        // 3. Hold-to-Drag Interactions (Pan, Inset Preview)
        if (this.currentTool === 'Pan' && this.startMouse && this.startAxisLimits && this.startCanvasRect && this.activeAxis) {
            const pixelDx = e.clientX - this.startMouse.x;
            const pixelDy = e.clientY - this.startMouse.y;

            const rect = this.startCanvasRect;
            const p = this.startAxisLimits;
            const activeAxis = this.activeAxis;
            const next = this.applyPanByPixels(activeAxis, p, pixelDx, pixelDy, rect);
            if (!next) return;
            batch(() => {
                activeAxis.limits.xmin.set(next.xmin);
                activeAxis.limits.xmax.set(next.xmax);
                activeAxis.limits.ymin.set(next.ymin);
                activeAxis.limits.ymax.set(next.ymax);
            });
        }
    }

    private updateGhostForTool() {
        if (this.currentTool === 'FancyBox') {
            this.ghostTextElement.textContent = 'Fancy Box';
            this.ghostTextElement.style.backgroundColor = '#e6e6e6';
            this.ghostTextElement.style.border = '1px solid #ccc';
            this.ghostTextElement.style.borderRadius = '0';
            this.ghostTextElement.style.color = '#333';
        } else {
            this.ghostTextElement.textContent = 'New Annotation';
            this.ghostTextElement.style.backgroundColor = 'rgba(255, 255, 255, 0.8)';
            this.ghostTextElement.style.border = '1px solid #ccc';
            this.ghostTextElement.style.borderRadius = '4px';
            this.ghostTextElement.style.color = '#333';
        }
    }

    private syncInset(ann: any, limits: any) {
        if (ann.insetId) {
            const inset = this.activeAxis?.annotations?.getInsetById(ann.insetId);
            if (inset) {
                batch(() => {
                    inset.axis.limits.xmin.set(limits.xmin);
                    inset.axis.limits.xmax.set(limits.xmax);
                    inset.axis.limits.ymin.set(limits.ymin);
                    inset.axis.limits.ymax.set(limits.ymax);
                });
            }
        }
    }


    private onWheel(e: WheelEvent) {
        if (this.disposed) return;
        if (this.currentTool !== 'Zoom' && this.currentTool !== 'Pan') return;

        e.preventDefault();
        const snap = this.snapshotWheel(e);
        if (this.pendingWheel) {
            this.pendingWheel.deltaX += snap.deltaX;
            this.pendingWheel.deltaY += snap.deltaY;
            this.pendingWheel.clientX = snap.clientX;
            this.pendingWheel.clientY = snap.clientY;
            this.pendingWheel.shiftKey = snap.shiftKey;
            this.pendingWheel.ctrlKey = snap.ctrlKey;
            this.pendingWheel.altKey = snap.altKey;
            this.pendingWheel.metaKey = snap.metaKey;
        } else {
            this.pendingWheel = snap;
        }
        this.scheduleFrame();
    }

    private handleWheel(e: WheelEventLike) {
        const rect = this.getCanvasRect();
        const ndc = this.clientToNDC(e.clientX, e.clientY, rect);
        const axis = this.getAxisAt(ndc.x, ndc.y);
        if (!axis || !axis.interactive) return;

        this.beginInteractionLod(axis);
        this.scheduleInteractionLodClear();

        // Zoom factor
        const factor = Math.exp(e.deltaY * -0.001);
        const rel = this.getPlotRelative(axis, e.clientX, e.clientY, rect);
        this.handleZoom(axis, rel, factor);
    }

    private handleZoom(axis: Axis, rel: { x: number, y: number }, factor: number) {
        const p = this.getAxisParams(axis);
        const next = this.applyZoomByFactor(axis, p, rel, factor);
        if (!next) return;
        batch(() => {
            axis.limits.xmin.set(next.xmin);
            axis.limits.xmax.set(next.xmax);
            axis.limits.ymin.set(next.ymin);
            axis.limits.ymax.set(next.ymax);
        });
    }

    private getPlotRelative(axis: Axis, clientX: number, clientY: number, rect?: DOMRect): { x: number; y: number } {
        const r = rect ?? this.getCanvasRect();
        const vp = axis.viewport;
        const margins = axis.margins;

        const containerX = r.width * vp.x;
        const containerY = r.height * vp.y;
        const containerW = r.width * vp.w;
        const containerH = r.height * vp.h;

        const plotLeft = containerX + margins.left;
        const plotRight = containerX + containerW - margins.right;
        const plotTop = containerY + margins.top;
        const plotBottom = containerY + containerH - margins.bottom;

        const plotW = Math.max(1e-6, plotRight - plotLeft);
        const plotH = Math.max(1e-6, plotBottom - plotTop);

        const localX = clientX - r.left;
        const localY = clientY - r.top;

        let relX = (localX - plotLeft) / plotW;
        let relY = (plotBottom - localY) / plotH; // 0..1, 0 is bottom

        relX = Math.max(0, Math.min(1, relX));
        relY = Math.max(0, Math.min(1, relY));

        return { x: relX, y: relY };
    }

    private requestRender() {
        if (this.figure.renderer) {
            this.figure.renderer.requestRender(1);
        } else {
            this.figure.requestRender();
        }
    }

    public dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        this.removeGlobalListeners();
        this.endAllInteractionLod();
        this.pendingMove = null;
        this.pendingWheel = null;
        this.tooltipPending = null;
        this.tooltipInFlight = false;

        if (this.frameHandle !== null) {
            cancelAnimationFrame(this.frameHandle);
            this.frameHandle = null;
        }

        window.removeEventListener('keydown', this.onWindowKeyDownBound);
        window.removeEventListener('resize', this.onWindowResizeBound);

        this.canvas.removeEventListener('mousedown', this.onDownBound);
        this.canvas.removeEventListener('mousemove', this.onMoveBound);
        this.canvas.removeEventListener('mouseup', this.onUpBound);
        this.canvas.removeEventListener('wheel', this.onWheelBound);
        this.canvas.removeEventListener('dblclick', this.onDblClickBound);
        this.canvas.removeEventListener('mouseleave', this.onMouseLeaveBound);
        this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);

        this.selectionManager.onSelection = () => { };
        this.onSelection = undefined;
        this.onLayerChange = undefined;
        this.toolListeners = [];
        this.plotSpatialIndexes.clear();
        this.localeNumberFormatterCache.clear();
        this.camera3DController?.dispose();
        this.camera3DController = null;

        this.selectionBox.remove();
        this.crosshairX.remove();
        this.crosshairY.remove();
        this.crosshairLabel.remove();
        this.tooltipEl.remove();
        this.lassoSvg.remove();
        this.sliceReadout.remove();
        this.ghostTextElement.remove();

        if ((this.figure as any).interaction === this) {
            (this.figure as any).interaction = undefined;
        }
    }
}
