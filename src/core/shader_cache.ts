/**
 * Shader module cache — deduplicates `device.createShaderModule()` calls
 * using the WGSL source string as the cache key.
 *
 * Follows the same WeakMap-per-device pattern used by `gpu_cache.ts`.
 */

const moduleCache = new WeakMap<GPUDevice, Map<string, GPUShaderModule>>();

function getDeviceModuleCache(device: GPUDevice): Map<string, GPUShaderModule> {
    let map = moduleCache.get(device);
    if (!map) {
        map = new Map<string, GPUShaderModule>();
        moduleCache.set(device, map);
    }
    return map;
}

/**
 * Get or create a `GPUShaderModule` for the given WGSL source.
 * Modules are cached per-device; identical source strings share the same module.
 *
 * @param device - The GPU device to create the module on.
 * @param code - WGSL shader source string.
 * @param label - Optional debug label for the shader module.
 * @returns A cached or newly created `GPUShaderModule`.
 */
export function getOrCreateShaderModule(
    device: GPUDevice,
    code: string,
    label?: string
): GPUShaderModule {
    const cache = getDeviceModuleCache(device);
    const existing = cache.get(code);
    if (existing) return existing;

    const module = device.createShaderModule({ code, label });
    cache.set(code, module);
    return module;
}

/**
 * Clear cached shader modules for a specific device.
 * Useful during device recovery or testing.
 */
export function clearShaderCache(device: GPUDevice): void {
    moduleCache.delete(device);
}
