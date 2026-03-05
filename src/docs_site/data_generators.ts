export function seededRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0x100000000;
    };
}

export function gaussian(rng: () => number, mean: number, std: number): number {
    const u1 = Math.max(1e-9, rng());
    const u2 = rng();
    const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return mean + z * std;
}

export function buildSpiralCloud(n: number): { x: Float32Array; y: Float32Array } {
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    const rng = seededRng(1234);
    for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1);
        const a = t * Math.PI * 18;
        const r = 0.25 + t * 2.8;
        x[i] = Math.cos(a) * r + (rng() - 0.5) * 0.45;
        y[i] = Math.sin(a * 1.05) * r + (rng() - 0.5) * 0.4;
    }
    return { x, y };
}

export function buildContourField(width: number, height: number, variant: 'swirl' | 'ridge' | 'saddle' = 'swirl'): Float32Array {
    const values = new Float32Array(width * height);
    for (let j = 0; j < height; j++) {
        const y = -2.2 + (j / Math.max(1, height - 1)) * 4.4;
        for (let i = 0; i < width; i++) {
            const x = -2.4 + (i / Math.max(1, width - 1)) * 4.8;
            const r = Math.sqrt(x * x + y * y) + 1e-6;
            let v = 0;
            if (variant === 'ridge') {
                v = Math.exp(-((x - 0.9) ** 2 + (y + 0.4) ** 2) * 1.3) - Math.exp(-((x + 1.0) ** 2 + (y - 0.6) ** 2) * 1.1);
                v += 0.24 * Math.sin(x * 3.1) * Math.cos(y * 2.2);
            } else if (variant === 'saddle') {
                v = 0.35 * (x * x - y * y) + 0.55 * Math.sin(x * 1.8) * Math.cos(y * 1.7);
            } else {
                v = Math.sin(r * 4.1) + 0.4 * Math.cos(x * 2.2) - 0.25 * Math.sin(y * 1.8);
            }
            values[j * width + i] = v;
        }
    }
    return values;
}

export function buildVectorField(width: number, height: number, extent: { xmin: number; xmax: number; ymin: number; ymax: number }): { u: Float32Array; v: Float32Array } {
    const u = new Float32Array(width * height);
    const v = new Float32Array(width * height);
    for (let j = 0; j < height; j++) {
        const y = extent.ymin + (extent.ymax - extent.ymin) * (j / Math.max(1, height - 1));
        for (let i = 0; i < width; i++) {
            const x = extent.xmin + (extent.xmax - extent.xmin) * (i / Math.max(1, width - 1));
            const idx = j * width + i;
            const r2 = x * x + y * y + 0.35;
            u[idx] = -y / r2 + 0.2 * x + 0.16 * Math.sin(y * 1.8);
            v[idx] = x / r2 + 0.2 * y + 0.12 * Math.cos(x * 1.6);
        }
    }
    return { u, v };
}

export function buildCubeMesh(): { vertices: Float32Array; indices: Uint32Array } {
    const vertices = new Float32Array([
        -1, -1, -1,
        1, -1, -1,
        1, 1, -1,
        -1, 1, -1,
        -1, -1, 1,
        1, -1, 1,
        1, 1, 1,
        -1, 1, 1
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
