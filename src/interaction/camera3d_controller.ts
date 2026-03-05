import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';

type DragMode = 'orbit' | 'pan';

export class Camera3DController {
    private figure: Figure;
    private canvas: HTMLCanvasElement;
    private disposed = false;
    private dragging = false;
    private dragMode: DragMode = 'orbit';
    private activeAxis: Axis | null = null;
    private lastX = 0;
    private lastY = 0;

    private readonly onPointerDownBound = (e: PointerEvent) => this.onPointerDown(e);
    private readonly onPointerMoveBound = (e: PointerEvent) => this.onPointerMove(e);
    private readonly onPointerUpBound = (e: PointerEvent) => this.onPointerUp(e);
    private readonly onWheelBound = (e: WheelEvent) => this.onWheel(e);

    constructor(figure: Figure) {
        this.figure = figure;
        this.canvas = figure.canvas;
        this.canvas.addEventListener('pointerdown', this.onPointerDownBound, true);
        window.addEventListener('pointermove', this.onPointerMoveBound, true);
        window.addEventListener('pointerup', this.onPointerUpBound, true);
        this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false, capture: true });
    }

    private axisAtClient(clientX: number, clientY: number): Axis | null {
        const rect = this.canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        const nx = (clientX - rect.left) / rect.width;
        const ny = (clientY - rect.top) / rect.height;
        if (!isFinite(nx) || !isFinite(ny)) return null;

        for (let i = this.figure.axes.length - 1; i >= 0; i--) {
            const axis = this.figure.axes[i];
            if (!axis.is3D || !axis.camera3D) continue;
            const vp = axis.viewport;
            if (nx >= vp.x && nx <= vp.x + vp.w && ny >= vp.y && ny <= vp.y + vp.h) {
                return axis;
            }
        }
        return null;
    }

    private onPointerDown(e: PointerEvent): void {
        if (this.disposed) return;
        const axis = this.axisAtClient(e.clientX, e.clientY);
        if (!axis || !axis.camera3D) return;

        this.activeAxis = axis;
        this.dragging = true;
        this.dragMode = (e.button === 1 || e.button === 2 || e.shiftKey) ? 'pan' : 'orbit';
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        e.preventDefault();
        e.stopPropagation();
    }

    private onPointerMove(e: PointerEvent): void {
        if (!this.dragging || !this.activeAxis || !this.activeAxis.camera3D) return;
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        const cam = this.activeAxis.camera3D;
        if (this.dragMode === 'orbit') {
            cam.orbit(-dx, -dy);
        } else {
            const rect = this.canvas.getBoundingClientRect();
            cam.pan(dx, dy, rect.height);
        }
        this.activeAxis.onRequestRender?.();
        e.preventDefault();
        e.stopPropagation();
    }

    private onPointerUp(e: PointerEvent): void {
        if (!this.dragging) return;
        this.dragging = false;
        this.activeAxis = null;
        e.preventDefault();
        e.stopPropagation();
    }

    private onWheel(e: WheelEvent): void {
        if (this.disposed) return;
        const axis = this.axisAtClient(e.clientX, e.clientY);
        if (!axis || !axis.camera3D) return;
        axis.camera3D.dolly(e.deltaY);
        axis.onRequestRender?.();
        e.preventDefault();
        e.stopPropagation();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;
        this.dragging = false;
        this.activeAxis = null;
        this.canvas.removeEventListener('pointerdown', this.onPointerDownBound, true);
        window.removeEventListener('pointermove', this.onPointerMoveBound, true);
        window.removeEventListener('pointerup', this.onPointerUpBound, true);
        this.canvas.removeEventListener('wheel', this.onWheelBound, true);
    }
}
