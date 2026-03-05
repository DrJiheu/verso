/**
 * Transient Texture Pool
 *
 * Manages a pool of GPUTexture objects that can be acquired and released
 * on a per-frame basis. Textures with matching dimensions and format are
 * reused across frames to minimize peak VRAM usage and allocation churn.
 */

export interface TransientTextureDesc {
    width: number;
    height: number;
    format: GPUTextureFormat;
    sampleCount?: number;
    usage: GPUBufferUsageFlags;
    label?: string;
}

interface PoolEntry {
    texture: GPUTexture;
    desc: TransientTextureDesc;
    /** Frame ID when this texture was last released. */
    lastReleasedFrame: number;
    /** Whether currently in use. */
    inUse: boolean;
}

/**
 * Pool of transient GPUTextures reused across frames when dimensions match.
 */
export class TransientPool {
    private entries: PoolEntry[] = [];
    private currentFrame = 0;
    private device: GPUDevice;

    /** Max frames a texture can sit unused before being destroyed. */
    private maxIdleFrames: number;

    constructor(device: GPUDevice, maxIdleFrames = 4) {
        this.device = device;
        this.maxIdleFrames = maxIdleFrames;
    }

    /**
     * Start a new frame. Must be called at the beginning of each render loop.
     */
    beginFrame(): void {
        this.currentFrame++;
    }

    /**
     * Acquire a transient texture matching the given descriptor.
     * Returns a pooled texture if available, otherwise creates a new one.
     */
    acquire(desc: TransientTextureDesc): GPUTexture {
        // Search for a matching unused texture
        for (const entry of this.entries) {
            if (
                !entry.inUse &&
                entry.desc.width === desc.width &&
                entry.desc.height === desc.height &&
                entry.desc.format === desc.format &&
                (entry.desc.sampleCount ?? 1) === (desc.sampleCount ?? 1) &&
                (entry.desc.usage & desc.usage) === desc.usage
            ) {
                entry.inUse = true;
                return entry.texture;
            }
        }

        // Create a new texture
        const texture = this.device.createTexture({
            label: desc.label ?? 'TransientPool.texture',
            size: [desc.width, desc.height],
            format: desc.format,
            sampleCount: desc.sampleCount ?? 1,
            usage: desc.usage as number
        });

        this.entries.push({
            texture,
            desc,
            lastReleasedFrame: this.currentFrame,
            inUse: true
        });

        return texture;
    }

    /**
     * Release a transient texture back to the pool.
     */
    release(texture: GPUTexture): void {
        for (const entry of this.entries) {
            if (entry.texture === texture) {
                entry.inUse = false;
                entry.lastReleasedFrame = this.currentFrame;
                return;
            }
        }
    }

    /**
     * End the frame — destroy textures that have been idle too long.
     */
    endFrame(): void {
        const toKeep: PoolEntry[] = [];
        for (const entry of this.entries) {
            if (
                !entry.inUse &&
                this.currentFrame - entry.lastReleasedFrame > this.maxIdleFrames
            ) {
                entry.texture.destroy();
            } else {
                toKeep.push(entry);
            }
        }
        this.entries = toKeep;
    }

    /**
     * Destroy all pooled textures.
     */
    dispose(): void {
        for (const entry of this.entries) {
            entry.texture.destroy();
        }
        this.entries = [];
    }

    /**
     * Number of textures currently in the pool.
     */
    get size(): number {
        return this.entries.length;
    }

    /**
     * Number of textures currently in use.
     */
    get activeCount(): number {
        return this.entries.filter(e => e.inUse).length;
    }
}
