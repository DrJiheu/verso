export type ResourceType = 'buffer' | 'texture' | 'bindGroup' | 'pipeline' | 'sampler' | 'shaderModule';

export interface ResourceEntry {
    id: string;
    type: ResourceType;
    label: string;
    sizeBytes: number;
    createdAt: number;
    destroyedAt?: number;
}

export interface ResourceSummary {
    live: Record<ResourceType, number>;
    created: Record<ResourceType, number>;
    destroyed: Record<ResourceType, number>;
    liveBytes: number;
    liveBytesByType: Record<ResourceType, number>;
}

const DEFAULT_COUNTS: Record<ResourceType, number> = {
    buffer: 0,
    texture: 0,
    bindGroup: 0,
    pipeline: 0,
    sampler: 0,
    shaderModule: 0
};

const BYTES_PER_TEXEL: Record<string, number> = {
    r8unorm: 1,
    r8snorm: 1,
    r8uint: 1,
    r8sint: 1,
    r16uint: 2,
    r16sint: 2,
    r16float: 2,
    rg8unorm: 2,
    rg8snorm: 2,
    rg8uint: 2,
    rg8sint: 2,
    rg16uint: 4,
    rg16sint: 4,
    rg16float: 4,
    r32float: 4,
    r32uint: 4,
    r32sint: 4,
    rg32float: 8,
    rg32uint: 8,
    rg32sint: 8,
    rgba8unorm: 4,
    'rgba8unorm-srgb': 4,
    bgra8unorm: 4,
    'bgra8unorm-srgb': 4,
    rgba16float: 8,
    rgba16uint: 8,
    rgba16sint: 8,
    rgba32float: 16,
    rgba32uint: 16,
    rgba32sint: 16,
    depth24plus: 4,
    'depth24plus-stencil8': 4,
    depth32float: 4
};

function nowMs(): number {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}

function estimateTextureBytes(desc: GPUTextureDescriptor): number {
    const sizeValue = desc.size as any;
    let width = 1;
    let height = 1;
    let depth = 1;
    if (typeof sizeValue === 'number') {
        width = sizeValue;
    } else if (Array.isArray(sizeValue)) {
        width = sizeValue[0] ?? 1;
        height = sizeValue[1] ?? 1;
        depth = sizeValue[2] ?? 1;
    } else if (sizeValue && typeof sizeValue === 'object') {
        if ('width' in sizeValue) {
            width = sizeValue.width ?? 1;
            height = sizeValue.height ?? 1;
            depth = sizeValue.depthOrArrayLayers ?? 1;
        } else {
            const iter = Array.from(sizeValue as Iterable<number>);
            width = iter[0] ?? 1;
            height = iter[1] ?? 1;
            depth = iter[2] ?? 1;
        }
    }

    const sampleCount = desc.sampleCount ?? 1;
    const bytesPerTexel = BYTES_PER_TEXEL[desc.format] ?? 4;
    let bytes = width * height * depth * bytesPerTexel * sampleCount;

    const mipLevels = desc.mipLevelCount ?? 1;
    if (mipLevels > 1) {
        bytes = Math.round(bytes * 1.333);
    }

    return bytes;
}

export function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let value = bytes;
    let idx = 0;
    while (value >= 1024 && idx < units.length - 1) {
        value /= 1024;
        idx++;
    }
    return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export class ResourceTracker {
    private nextId = 1;
    private live = new Map<string, ResourceEntry>();
    private created: Record<ResourceType, number> = { ...DEFAULT_COUNTS };
    private destroyed: Record<ResourceType, number> = { ...DEFAULT_COUNTS };
    private liveBytesByType: Record<ResourceType, number> = { ...DEFAULT_COUNTS };

    trackBuffer(buffer: GPUBuffer, desc: GPUBufferDescriptor, label?: string): GPUBuffer {
        const id = this.register('buffer', label ?? desc.label ?? 'buffer', desc.size ?? 0);
        this.wrapDestroy(buffer, id);
        return buffer;
    }

    trackTexture(texture: GPUTexture, desc: GPUTextureDescriptor, label?: string): GPUTexture {
        const bytes = estimateTextureBytes(desc);
        const id = this.register('texture', label ?? desc.label ?? 'texture', bytes);
        this.wrapDestroy(texture, id);
        return texture;
    }

    trackBindGroup(): void {
        this.created.bindGroup += 1;
        this.liveBytesByType.bindGroup += 0;
    }

    trackPipeline(): void {
        this.created.pipeline += 1;
        this.liveBytesByType.pipeline += 0;
    }

    trackSampler(): void {
        this.created.sampler += 1;
        this.liveBytesByType.sampler += 0;
    }

    trackShaderModule(): void {
        this.created.shaderModule += 1;
        this.liveBytesByType.shaderModule += 0;
    }

    getSummary(): ResourceSummary {
        const liveCounts: Record<ResourceType, number> = { ...DEFAULT_COUNTS };
        const liveBytesByType: Record<ResourceType, number> = { ...DEFAULT_COUNTS };
        let liveBytes = 0;

        for (const entry of this.live.values()) {
            liveCounts[entry.type] += 1;
            liveBytesByType[entry.type] += entry.sizeBytes;
            liveBytes += entry.sizeBytes;
        }

        return {
            live: liveCounts,
            created: { ...this.created },
            destroyed: { ...this.destroyed },
            liveBytes,
            liveBytesByType
        };
    }

    getLiveEntries(limit: number = 20): ResourceEntry[] {
        const entries = Array.from(this.live.values());
        entries.sort((a, b) => b.sizeBytes - a.sizeBytes);
        return entries.slice(0, Math.max(0, limit));
    }

    reset(): void {
        this.live.clear();
        this.created = { ...DEFAULT_COUNTS };
        this.destroyed = { ...DEFAULT_COUNTS };
        this.liveBytesByType = { ...DEFAULT_COUNTS };
    }

    private register(type: ResourceType, label: string, sizeBytes: number): string {
        const id = `${type}-${this.nextId++}`;
        const entry: ResourceEntry = {
            id,
            type,
            label,
            sizeBytes,
            createdAt: nowMs()
        };
        this.created[type] += 1;
        this.live.set(id, entry);
        this.liveBytesByType[type] += sizeBytes;
        return id;
    }

    private markDestroyed(id: string): void {
        const entry = this.live.get(id);
        if (!entry) return;
        entry.destroyedAt = nowMs();
        this.live.delete(id);
        this.destroyed[entry.type] += 1;
        this.liveBytesByType[entry.type] -= entry.sizeBytes;
    }

    private wrapDestroy(resource: GPUBuffer | GPUTexture, id: string): void {
        const anyResource = resource as any;
        const originalDestroy = anyResource.destroy?.bind(resource);
        if (!originalDestroy) return;
        if (anyResource.__trackedDestroyWrapped) return;
        anyResource.__trackedDestroyWrapped = true;
        try {
            anyResource.destroy = () => {
                this.markDestroyed(id);
                originalDestroy();
            };
        } catch {
            // If destroy is non-writable, fall back to tracking creation only.
        }
    }
}

export const resourceTracker = new ResourceTracker();
