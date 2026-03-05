import { Color } from '../core/color';
import { createDebugTexture } from '../core/gpu_debug';

export type ColormapName = 'viridis' | 'turbo' | 'plasma' | 'magma' | 'gray';

type Stop = { t: number; rgb: [number, number, number] };

const VIRIDIS_STOPS: Stop[] = [
    { t: 0.0, rgb: [0.267, 0.004, 0.329] },
    { t: 0.25, rgb: [0.227, 0.322, 0.545] },
    { t: 0.5, rgb: [0.128, 0.567, 0.551] },
    { t: 0.75, rgb: [0.369, 0.788, 0.382] },
    { t: 1.0, rgb: [0.993, 0.906, 0.144] }
];

const TURBO_STOPS: Stop[] = [
    { t: 0.0, rgb: [0.189, 0.071, 0.232] },
    { t: 0.25, rgb: [0.251, 0.603, 0.788] },
    { t: 0.5, rgb: [0.984, 0.788, 0.196] },
    { t: 0.75, rgb: [0.905, 0.235, 0.200] },
    { t: 1.0, rgb: [0.478, 0.008, 0.004] }
];

const PLASMA_STOPS: Stop[] = [
    { t: 0.0, rgb: [0.050, 0.030, 0.527] },
    { t: 0.25, rgb: [0.466, 0.172, 0.737] },
    { t: 0.5, rgb: [0.798, 0.280, 0.469] },
    { t: 0.75, rgb: [0.973, 0.585, 0.200] },
    { t: 1.0, rgb: [0.940, 0.975, 0.131] }
];

const MAGMA_STOPS: Stop[] = [
    { t: 0.0, rgb: [0.001, 0.000, 0.014] },
    { t: 0.25, rgb: [0.325, 0.055, 0.404] },
    { t: 0.5, rgb: [0.695, 0.216, 0.370] },
    { t: 0.75, rgb: [0.980, 0.544, 0.258] },
    { t: 1.0, rgb: [0.988, 0.998, 0.645] }
];

const GRAY_STOPS: Stop[] = [
    { t: 0.0, rgb: [0.0, 0.0, 0.0] },
    { t: 1.0, rgb: [1.0, 1.0, 1.0] }
];

const STOP_MAP: Record<ColormapName, Stop[]> = {
    viridis: VIRIDIS_STOPS,
    turbo: TURBO_STOPS,
    plasma: PLASMA_STOPS,
    magma: MAGMA_STOPS,
    gray: GRAY_STOPS
};

const LUT_CACHE = new Map<string, Uint8Array>();
const LUT_TEXTURE_CACHE = new WeakMap<GPUDevice, Map<string, GPUTexture>>();

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

function sampleStops(stops: Stop[], t: number): [number, number, number] {
    if (t <= stops[0].t) return stops[0].rgb;
    if (t >= stops[stops.length - 1].t) return stops[stops.length - 1].rgb;

    for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i];
        const b = stops[i + 1];
        if (t >= a.t && t <= b.t) {
            const localT = (t - a.t) / (b.t - a.t || 1);
            return [
                lerp(a.rgb[0], b.rgb[0], localT),
                lerp(a.rgb[1], b.rgb[1], localT),
                lerp(a.rgb[2], b.rgb[2], localT)
            ];
        }
    }
    return stops[stops.length - 1].rgb;
}

export function buildColormapLut(name: ColormapName, size = 256): Uint8Array {
    const key = `${name}:${size}`;
    const cached = LUT_CACHE.get(key);
    if (cached) return cached;

    const stops = STOP_MAP[name] || VIRIDIS_STOPS;
    const lut = new Uint8Array(size * 4);

    for (let i = 0; i < size; i++) {
        const t = size === 1 ? 0 : i / (size - 1);
        const rgb = sampleStops(stops, t);
        const off = i * 4;
        lut[off] = Math.round(rgb[0] * 255);
        lut[off + 1] = Math.round(rgb[1] * 255);
        lut[off + 2] = Math.round(rgb[2] * 255);
        lut[off + 3] = 255;
    }

    LUT_CACHE.set(key, lut);
    return lut;
}

export function getColormapLutTexture(device: GPUDevice, name: ColormapName, size = 256): GPUTexture {
    let deviceCache = LUT_TEXTURE_CACHE.get(device);
    if (!deviceCache) {
        deviceCache = new Map();
        LUT_TEXTURE_CACHE.set(device, deviceCache);
    }

    const key = `${name}:${size}`;
    const existing = deviceCache.get(key);
    if (existing) return existing;

    const lut = buildColormapLut(name, size);
    const texture = createDebugTexture(device, {
        size: [size, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    }, 'Colormap.LutTexture');
    device.queue.writeTexture(
        { texture },
        lut.buffer as ArrayBuffer,
        { bytesPerRow: size * 4 },
        { width: size, height: 1 }
    );
    deviceCache.set(key, texture);
    return texture;
}

export function parseColorToRgba(color: number[] | string): [number, number, number, number] {
    if (Array.isArray(color)) {
        const r = color[0] ?? 0;
        const g = color[1] ?? 0;
        const b = color[2] ?? 0;
        const a = color.length > 3 ? color[3] : 1;
        return [r, g, b, a];
    }
    return Color.parse(color).toArray() as [number, number, number, number];
}
