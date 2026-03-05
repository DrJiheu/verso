import { getDebugConfig } from './config';

type CacheEntry<T> = {
    value: T;
    fingerprint: string;
};

function getDeviceCache<T>(cache: WeakMap<GPUDevice, Map<string, CacheEntry<T>>>, device: GPUDevice): Map<string, CacheEntry<T>> {
    let map = cache.get(device);
    if (!map) {
        map = new Map<string, CacheEntry<T>>();
        cache.set(device, map);
    }
    return map;
}

const bindGroupLayoutCache = new WeakMap<GPUDevice, Map<string, CacheEntry<GPUBindGroupLayout>>>();
const pipelineCache = new WeakMap<GPUDevice, Map<string, CacheEntry<GPURenderPipeline>>>();

export function getOrCreateBindGroupLayout(
    device: GPUDevice,
    key: string,
    fingerprint: string,
    create: () => GPUBindGroupLayout
): GPUBindGroupLayout {
    const map = getDeviceCache(bindGroupLayoutCache, device);
    const existing = map.get(key);
    if (existing) {
        const debug = getDebugConfig();
        if (debug.validation && existing.fingerprint !== fingerprint) {
            throw new Error(`[GpuCache] BindGroupLayout key collision: ${key}`);
        }
        return existing.value;
    }

    const value = create();
    map.set(key, { value, fingerprint });
    return value;
}

export function getOrCreateRenderPipeline(
    device: GPUDevice,
    key: string,
    fingerprint: string,
    create: () => GPURenderPipeline
): GPURenderPipeline {
    const map = getDeviceCache(pipelineCache, device);
    const existing = map.get(key);
    if (existing) {
        const debug = getDebugConfig();
        if (debug.validation && existing.fingerprint !== fingerprint) {
            throw new Error(`[GpuCache] RenderPipeline key collision: ${key}`);
        }
        return existing.value;
    }

    const value = create();
    map.set(key, { value, fingerprint });
    return value;
}
