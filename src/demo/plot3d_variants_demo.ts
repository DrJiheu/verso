import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import type { Camera3DOptions } from '../scene/camera3d';
import { Interaction } from '../ui/interaction';
import { Toolbar } from '../ui/toolbar';
import { scatter3d } from '../plots/scatter3d';
import { line3d } from '../plots/line3d';
import { mesh3d } from '../plots/mesh3d';
import { surface3d } from '../plots/surface3d';
import { volume3d } from '../plots/volume3d';
import { isosurface3d } from '../plots/isosurface3d';
import { meshInstances3d, buildMeshInstanceData } from '../plots/mesh_instances3d';
import { pointMarker3d, segmentDistance3d, planeNote3d } from '../plots/annotation3d';

type SceneBuilder = (axis: Axis) => void;

function seededRng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

function launchOverlay(title: string, start: (container: HTMLElement) => { dispose: () => void }): void {
    const container = document.createElement('div');
    Object.assign(container.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        background: '#fff',
        zIndex: '99999'
    });
    document.body.appendChild(container);

    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Close Demo';
    Object.assign(closeBtn.style, {
        position: 'absolute',
        top: '10px',
        right: '10px',
        zIndex: '100000'
    });
    container.appendChild(closeBtn);

    const header = document.createElement('div');
    header.textContent = title;
    Object.assign(header.style, {
        position: 'absolute',
        top: '10px',
        left: '12px',
        padding: '6px 10px',
        borderRadius: '6px',
        background: 'rgba(255,255,255,0.9)',
        border: '1px solid rgba(0,0,0,0.12)',
        fontSize: '12px',
        fontWeight: '600',
        zIndex: '100000'
    });
    container.appendChild(header);

    const demo = start(container);
    closeBtn.onclick = () => {
        demo.dispose();
        container.remove();
    };
}

class Plot3DVariantDemo {
    private fig: Figure;
    private container: HTMLElement;
    private title: string;
    private scene: SceneBuilder;
    private cameraOpts: Camera3DOptions;
    private fitToBounds: boolean;

    constructor(container: HTMLElement, title: string, scene: SceneBuilder, cameraOpts: Camera3DOptions = {}, fitToBounds = true) {
        this.container = container;
        this.title = title;
        this.scene = scene;
        this.cameraOpts = cameraOpts;
        this.fitToBounds = fitToBounds;
        if (!container.id) {
            container.id = `plot3d-variant-${Math.random().toString(36).slice(2, 6)}`;
        }
        if (!container.querySelector('canvas')) {
            const canvas = document.createElement('canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
            container.appendChild(canvas);
        }
        this.fig = new Figure(container.id);
        void this.init();
    }

    private async init(): Promise<void> {
        await this.fig.ready();
        const interaction = new Interaction(this.fig);
        new Toolbar(this.fig, this.container, {}, interaction);

        const axis = new Axis({ margins: { left: 56, right: 20, top: 28, bottom: 44 } });
        axis.title = this.title;
        axis.xTitle = 'X';
        axis.yTitle = 'Y';
        axis.enable3D({
            projection: 'perspective',
            target: [0, 0, 0],
            distance: 22,
            yaw: 0.78,
            pitch: 0.36,
            ...this.cameraOpts
        });
        axis.set3DAxisBoxOptions({
            visible: true,
            showSpines: true,
            showTicks: true,
            showLabels: true,
            zTitle: 'Z'
        });
        this.fig.addAxis(axis);
        this.scene(axis);

        if (this.fitToBounds) {
            const bounds = axis.get3DBounds();
            if (bounds && axis.camera3D) {
                axis.camera3D.fitBounds(bounds);
            }
        }
        axis.onRequestRender?.();
    }

    public dispose(): void {
        this.fig.dispose();
    }
}

function buildTorusMesh(majorSteps: number, minorSteps: number, majorRadius: number, minorRadius: number): { vertices: Float32Array; indices: Uint32Array } {
    const verts = new Float32Array(majorSteps * minorSteps * 3);
    const indices = new Uint32Array(majorSteps * minorSteps * 6);
    let vp = 0;
    for (let i = 0; i < majorSteps; i++) {
        const u = (i / majorSteps) * Math.PI * 2;
        const cu = Math.cos(u);
        const su = Math.sin(u);
        for (let j = 0; j < minorSteps; j++) {
            const v = (j / minorSteps) * Math.PI * 2;
            const cv = Math.cos(v);
            const sv = Math.sin(v);
            const r = majorRadius + minorRadius * cv;
            verts[vp++] = r * cu;
            verts[vp++] = minorRadius * sv;
            verts[vp++] = r * su;
        }
    }
    let ip = 0;
    for (let i = 0; i < majorSteps; i++) {
        const ni = (i + 1) % majorSteps;
        for (let j = 0; j < minorSteps; j++) {
            const nj = (j + 1) % minorSteps;
            const i00 = i * minorSteps + j;
            const i01 = i * minorSteps + nj;
            const i10 = ni * minorSteps + j;
            const i11 = ni * minorSteps + nj;
            indices[ip++] = i00;
            indices[ip++] = i10;
            indices[ip++] = i01;
            indices[ip++] = i01;
            indices[ip++] = i10;
            indices[ip++] = i11;
        }
    }
    return { vertices: verts, indices };
}

function buildUnitCubeMesh(): { vertices: Float32Array; indices: Uint32Array } {
    const vertices = new Float32Array([
        -0.5, -0.5, -0.5,
        0.5, -0.5, -0.5,
        0.5, 0.5, -0.5,
        -0.5, 0.5, -0.5,
        -0.5, -0.5, 0.5,
        0.5, -0.5, 0.5,
        0.5, 0.5, 0.5,
        -0.5, 0.5, 0.5
    ]);
    const indices = new Uint32Array([
        0, 1, 2, 0, 2, 3,
        4, 6, 5, 4, 7, 6,
        0, 4, 5, 0, 5, 1,
        1, 5, 6, 1, 6, 2,
        2, 6, 7, 2, 7, 3,
        3, 7, 4, 3, 4, 0
    ]);
    return { vertices, indices };
}

function buildScatterLineScene(axis: Axis): void {
    const n = 14_000;
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const z = new Float32Array(n);
    const sizes = new Float32Array(n);
    const colors = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
        const t = (i / Math.max(1, n - 1)) * Math.PI * 28;
        const r = 4 + 0.7 * Math.sin(t * 0.4);
        x[i] = Math.cos(t) * r;
        y[i] = Math.sin(t * 0.98) * r;
        z[i] = -8 + 16 * (i / Math.max(1, n - 1));
        sizes[i] = 1.4 + 1.2 * (0.5 + 0.5 * Math.sin(t * 0.9));
        const o = i * 4;
        colors[o + 0] = 0.12 + 0.76 * (i / n);
        colors[o + 1] = 0.28 + 0.52 * (1 - i / n);
        colors[o + 2] = 0.92;
        colors[o + 3] = 0.78;
    }
    scatter3d(axis, x, y, z, {
        name: 'scatter-cloud',
        size: sizes,
        color: colors,
        softAA: true,
        shape: 'circle'
    });

    const ln = 2600;
    const lx = new Float32Array(ln);
    const ly = new Float32Array(ln);
    const lz = new Float32Array(ln);
    for (let i = 0; i < ln; i++) {
        const t = (i / Math.max(1, ln - 1)) * Math.PI * 12;
        lx[i] = 5.8 * Math.cos(1.4 * t);
        ly[i] = 3.2 * Math.sin(0.8 * t);
        lz[i] = 4.4 * Math.sin(1.1 * t);
    }
    line3d(axis, lx, ly, lz, {
        name: 'reference-line',
        color: [0.97, 0.23, 0.3, 0.95]
    });
}

function buildMeshSurfaceScene(axis: Axis): void {
    const torus = buildTorusMesh(72, 28, 4.3, 1.25);
    mesh3d(axis, torus.vertices, torus.indices, {
        name: 'torus-mesh',
        color: [0.32, 0.78, 0.94, 0.86],
        shading: 'phong',
        shininess: 48,
        wireframe: true,
        wireColor: [0.02, 0.08, 0.14, 0.42],
        ambient: 0.22,
        pointLightPosition: [6, 5, 3],
        pointLightColor: [1, 0.96, 0.9, 1],
        pointLightIntensity: 0.9
    });

    const w = 84;
    const h = 56;
    const values = new Float32Array(w * h);
    for (let row = 0; row < h; row++) {
        const yy = (row / Math.max(1, h - 1)) * 2 - 1;
        for (let col = 0; col < w; col++) {
            const xx = (col / Math.max(1, w - 1)) * 2 - 1;
            values[row * w + col] = 0.62 * Math.sin(xx * 5.2) * Math.cos(yy * 4.7);
        }
    }
    surface3d(axis, values, {
        name: 'wave-surface',
        width: w,
        height: h,
        xRange: [-8, 8],
        yRange: [-6, 6],
        zScale: 2.6,
        zOffset: -5.8,
        color: [0.9, 0.74, 0.2, 0.62],
        shading: 'lambert',
        wireframe: true,
        wireColor: [0.08, 0.1, 0.15, 0.44],
        ambient: 0.3
    });
}

function buildVolumeIsoScene(axis: Axis): void {
    const vw = 24;
    const vh = 20;
    const vd = 18;
    const voxels = new Float32Array(vw * vh * vd);
    for (let z = 0; z < vd; z++) {
        const zz = (z / Math.max(1, vd - 1)) * 2 - 1;
        for (let y = 0; y < vh; y++) {
            const yy = (y / Math.max(1, vh - 1)) * 2 - 1;
            for (let x = 0; x < vw; x++) {
                const xx = (x / Math.max(1, vw - 1)) * 2 - 1;
                const r2 = xx * xx + yy * yy + zz * zz;
                const wave = Math.sin((xx + yy * 0.7 + zz * 1.2) * 7.1) * 0.1;
                voxels[z * vw * vh + y * vw + x] = Math.exp(-r2 * 3.1) + wave;
            }
        }
    }

    volume3d(axis, voxels, {
        name: 'slice-volume',
        width: vw,
        height: vh,
        depth: vd,
        xRange: [-6, 6],
        yRange: [-5, 5],
        zRange: [-4.5, 4.5],
        mode: 'maxip',
        pointSize: 4.8,
        colormap: 'plasma',
        opacityScale: 1,
        threshold: -1
    });

    isosurface3d(axis, voxels, {
        name: 'iso-shell',
        width: vw,
        height: vh,
        depth: vd,
        xRange: [-6, 6],
        yRange: [-5, 5],
        zRange: [-4.5, 4.5],
        isoLevel: 0.34,
        maxFaces: 26_000,
        color: [0.1, 0.9, 0.72, 0.95],
        shading: 'unlit',
        wireframe: true,
        wireColor: [0.03, 0.12, 0.1, 0.55],
        ambient: 0.45,
        pointLightPosition: [5, 4, 6],
        pointLightColor: [1, 0.98, 0.9, 1],
        pointLightIntensity: 0.85
    });
}

function buildInstancingAnnotationScene(axis: Axis): void {
    const cube = buildUnitCubeMesh();
    const rng = seededRng(7);
    const n = 700;
    const positions = new Float32Array(n * 3);
    const scales = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        const radius = 2.2 + 3.4 * (i / n);
        positions[i * 3 + 0] = Math.cos(t * 3.2) * radius;
        positions[i * 3 + 1] = (rng() * 2 - 1) * 4.4;
        positions[i * 3 + 2] = Math.sin(t * 3.2) * radius;
        scales[i] = 0.12 + 0.18 * rng();
    }
    const instances = buildMeshInstanceData(positions, scales);
    meshInstances3d(axis, cube.vertices, cube.indices, instances, {
        name: 'cube-instances',
        color: [0.22, 0.66, 0.98, 0.8],
        opacity: 0.82
    });

    pointMarker3d(axis, [0, 0, 0], {
        name: 'origin',
        size: 11,
        color: [0.98, 0.2, 0.18, 0.98],
        shape: 'square'
    });
    segmentDistance3d(axis, [-4, -3, -4], [4, 3, 4], {
        name: 'diag-distance',
        color: [0.95, 0.3, 0.22, 0.95]
    });
    planeNote3d(axis, [-4.5, -3, 0], [9, 0, 0], [0, 6, 0], {
        name: 'reference-plane',
        color: [0.25, 0.78, 0.95, 0.2],
        wireframe: true,
        wireColor: [0.07, 0.14, 0.22, 0.36]
    });
}

export function launch3DScatterLineDemo(): void {
    launchOverlay('3D Scatter + Line Demo', (container) =>
        new Plot3DVariantDemo(container, '3D Scatter + Line', buildScatterLineScene)
    );
}

export function launch3DMeshSurfaceDemo(): void {
    launchOverlay('3D Mesh + Surface Demo', (container) =>
        new Plot3DVariantDemo(container, '3D Mesh + Surface Materials', buildMeshSurfaceScene)
    );
}

export function launch3DVolumeIsoDemo(): void {
    launchOverlay('3D Volume + Isosurface Demo', (container) =>
        new Plot3DVariantDemo(container, '3D Volume + Isosurface', buildVolumeIsoScene, {
            projection: 'perspective',
            target: [0, 0, 0],
            distance: 18,
            yaw: 0.82,
            pitch: 0.42
        }, false)
    );
}

export function launch3DInstancingAnnotationsDemo(): void {
    launchOverlay('3D Instancing + Annotation Demo', (container) =>
        new Plot3DVariantDemo(container, '3D Instancing + Measurement Primitives', buildInstancingAnnotationScene)
    );
}
