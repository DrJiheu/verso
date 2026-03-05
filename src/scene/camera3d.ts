import { Observable } from '../reactive/observable';
import { mat4LookAt, mat4Multiply, mat4Ortho, mat4Perspective, type Mat4 } from '../math/mat4';

export type CameraProjection = 'perspective' | 'orthographic';

export interface Camera3DOptions {
    target?: [number, number, number];
    yaw?: number;
    pitch?: number;
    distance?: number;
    fovDeg?: number;
    near?: number;
    far?: number;
    projection?: CameraProjection;
    orthoSize?: number;
    orbitSensitivity?: number;
    zoomSensitivity?: number;
    panSensitivity?: number;
}

export class Camera3D {
    public target: [number, number, number];
    public yaw: number;
    public pitch: number;
    public distance: number;
    public fovDeg: number;
    public near: number;
    public far: number;
    public projection: CameraProjection;
    public orthoSize: number;
    public orbitSensitivity: number;
    public zoomSensitivity: number;
    public panSensitivity: number;
    public readonly version = new Observable(0);
    public onChange?: () => void;

    constructor(options: Camera3DOptions = {}) {
        this.target = options.target ?? [0, 0, 0];
        this.yaw = options.yaw ?? 0.75;
        this.pitch = options.pitch ?? 0.35;
        this.distance = Math.max(1e-3, options.distance ?? 24);
        this.fovDeg = options.fovDeg ?? 45;
        this.near = Math.max(1e-5, options.near ?? 0.01);
        this.far = Math.max(this.near + 1e-5, options.far ?? 5000);
        this.projection = options.projection ?? 'perspective';
        this.orthoSize = Math.max(1e-5, options.orthoSize ?? 12);
        this.orbitSensitivity = options.orbitSensitivity ?? 0.005;
        this.zoomSensitivity = options.zoomSensitivity ?? 0.0018;
        this.panSensitivity = options.panSensitivity ?? 1.0;
    }

    private emitChanged(): void {
        this.version.set(this.version.get() + 1);
        this.onChange?.();
    }

    private clampPitch(pitch: number): number {
        const maxPitch = Math.PI * 0.495;
        return Math.max(-maxPitch, Math.min(maxPitch, pitch));
    }

    getPosition(): [number, number, number] {
        const cosPitch = Math.cos(this.pitch);
        const sinPitch = Math.sin(this.pitch);
        const sinYaw = Math.sin(this.yaw);
        const cosYaw = Math.cos(this.yaw);

        return [
            this.target[0] + this.distance * sinYaw * cosPitch,
            this.target[1] + this.distance * sinPitch,
            this.target[2] + this.distance * cosYaw * cosPitch
        ];
    }

    getViewMatrix(): Mat4 {
        const eye = this.getPosition();
        return mat4LookAt(eye, this.target, [0, 1, 0]);
    }

    getProjectionMatrix(aspect: number): Mat4 {
        const safeAspect = Math.max(1e-6, aspect);
        if (this.projection === 'orthographic') {
            const halfH = this.orthoSize;
            const halfW = halfH * safeAspect;
            return mat4Ortho(-halfW, halfW, -halfH, halfH, this.near, this.far);
        }
        const fovRad = (this.fovDeg * Math.PI) / 180.0;
        return mat4Perspective(fovRad, safeAspect, this.near, this.far);
    }

    getViewProjectionMatrix(aspect: number): Mat4 {
        return mat4Multiply(this.getProjectionMatrix(aspect), this.getViewMatrix());
    }

    orbit(deltaX: number, deltaY: number): void {
        this.yaw += deltaX * this.orbitSensitivity;
        this.pitch = this.clampPitch(this.pitch + deltaY * this.orbitSensitivity);
        this.emitChanged();
    }

    dolly(delta: number): void {
        const zoom = Math.exp(delta * this.zoomSensitivity);
        this.distance = Math.max(1e-3, this.distance * zoom);
        if (this.projection === 'orthographic') {
            this.orthoSize = Math.max(1e-5, this.orthoSize * zoom);
        }
        this.emitChanged();
    }

    pan(deltaX: number, deltaY: number, viewportHeightPx: number): void {
        const eye = this.getPosition();
        const fx = this.target[0] - eye[0];
        const fy = this.target[1] - eye[1];
        const fz = this.target[2] - eye[2];
        const fLen = Math.hypot(fx, fy, fz) || 1;
        const fnx = fx / fLen;
        const fny = fy / fLen;
        const fnz = fz / fLen;

        let rx = fny * 0 - fnz * 1;
        let ry = fnz * 0 - fnx * 0;
        let rz = fnx * 1 - fny * 0;
        const rLen = Math.hypot(rx, ry, rz) || 1;
        rx /= rLen;
        ry /= rLen;
        rz /= rLen;

        let ux = ry * fnz - rz * fny;
        let uy = rz * fnx - rx * fnz;
        let uz = rx * fny - ry * fnx;
        const uLen = Math.hypot(ux, uy, uz) || 1;
        ux /= uLen;
        uy /= uLen;
        uz /= uLen;

        const viewH = Math.max(1, viewportHeightPx);
        const worldPerPixel = this.projection === 'orthographic'
            ? (2 * this.orthoSize) / viewH
            : (2 * this.distance * Math.tan((this.fovDeg * Math.PI) / 360.0)) / viewH;
        const panScale = worldPerPixel * this.panSensitivity;
        const tx = (-deltaX * rx + deltaY * ux) * panScale;
        const ty = (-deltaX * ry + deltaY * uy) * panScale;
        const tz = (-deltaX * rz + deltaY * uz) * panScale;

        this.target = [this.target[0] + tx, this.target[1] + ty, this.target[2] + tz];
        this.emitChanged();
    }

    fitBounds(bounds: {
        xmin: number;
        xmax: number;
        ymin: number;
        ymax: number;
        zmin: number;
        zmax: number;
    }): void {
        const cx = (bounds.xmin + bounds.xmax) * 0.5;
        const cy = (bounds.ymin + bounds.ymax) * 0.5;
        const cz = (bounds.zmin + bounds.zmax) * 0.5;
        const dx = bounds.xmax - bounds.xmin;
        const dy = bounds.ymax - bounds.ymin;
        const dz = bounds.zmax - bounds.zmin;
        const radius = Math.max(1e-3, Math.hypot(dx, dy, dz) * 0.5);
        this.target = [cx, cy, cz];
        this.distance = Math.max(2 * radius, this.distance * 0.1);
        this.orthoSize = Math.max(1e-3, radius * 1.2);
        this.emitChanged();
    }
}
