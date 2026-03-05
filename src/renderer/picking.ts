/**
 * GPU Picking System
 * 
 * Enables hover and selection interactions using an ID buffer pass.
 * Objects render their IDs to an R32Uint texture, which is read back
 * to determine what's under the cursor.
 * 
 * Architecture:
 * - PickingTexture: R32Uint render target for IDs
 * - PickingController: Manages texture lifecycle and readback
 * - PlotCompilers: Generate picking pass DrawPackets with ID shaders
 */

import { createDebugBindGroupLayout, createDebugBuffer, createDebugTexture } from '../core/gpu_debug';

// === Types ===

/**
 * Unique identifier for a pickable object.
 * High bits = object ID (plot), low bits = instance/point ID
 */
export interface PickingId {
    /** Object ID (plot or element type) */
    objectId: number;
    /** Instance/point index within the object */
    instanceId: number;
}

/**
 * Result of a picking query
 */
export interface PickResult {
    /** Whether something was hit */
    hit: boolean;
    /** The picking ID if hit */
    id?: PickingId;
    /** Raw 32-bit value from texture */
    rawValue: number;
}

/**
 * Encode object ID and instance ID into a single 32-bit value.
 * Format: [12-bit objectId][20-bit instanceId]
 * Limits:
 * - Object ID: 4095 (12 bits)
 * - Instance ID: 1,048,575 (20 bits)
 */
export function encodePickingId(objectId: number, instanceId: number): number {
    return ((objectId & 0xFFF) << 20) | (instanceId & 0xFFFFF);
}

/**
 * Decode a 32-bit picking value into object and instance IDs
 */
export function decodePickingId(value: number): PickingId {
    return {
        objectId: (value >> 20) & 0xFFF,
        instanceId: value & 0xFFFFF
    };
}

/**
 * Special value indicating no hit (background)
 */
export const PICKING_NONE = 0;

// === Shader Helpers ===

/**
 * Common WGSL code for picking shaders.
 * Use these snippets in plot-specific picking shaders.
 */
export const PICKING_WGSL = {
    /** Uniform structure for picking ID */
    uniforms: `
struct PickingUniforms {
    objectId: u32,
    padding: vec3<u32>,
}
@group(2) @binding(0) var<uniform> pickingUniforms: PickingUniforms;
`,

    /** Fragment output for picking */
    fragmentOutput: `
struct PickingOutput {
    @location(0) id: u32,
}
`,

    /** Encode object + instance into single ID */
    encodeId: `
fn encodePickingId(objectId: u32, instanceId: u32) -> u32 {
    // 12 bits object, 20 bits instance
    return (objectId << 20u) | (instanceId & 0xFFFFFu);
}
`
};

// === Picking Texture ===

/**
 * Manages the ID texture and staging buffer for GPU picking
 */
export class PickingTexture {
    private texture: GPUTexture | null = null;
    private textureView: GPUTextureView | null = null;
    private stagingBuffer: GPUBuffer | null = null;
    private width = 0;
    private height = 0;
    private device: GPUDevice | null = null;

    /**
     * Ensure texture exists and matches dimensions
     */
    ensureTexture(device: GPUDevice, width: number, height: number): GPUTextureView {
        if (this.texture && this.width === width && this.height === height && this.device === device) {
            return this.textureView!;
        }

        this.dispose();
        this.device = device;
        this.width = width;
        this.height = height;

        // Create R32Uint texture for picking IDs
        this.texture = createDebugTexture(device, {
            label: 'Picking ID Texture',
            size: { width, height },
            format: 'r32uint',
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC
        }, 'Picking ID Texture');

        this.textureView = this.texture.createView({
            label: 'Picking ID View'
        });

        // Create staging buffer for readback (single pixel)
        // Size = 256 bytes minimum for buffer mapping alignment
        this.stagingBuffer = createDebugBuffer(device, {
            label: 'Picking.StagingBuffer',
            // Need at least 256 bytes, we read 4 bytes (1 uint32)
            size: 256,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
        }, 'Picking.StagingBuffer');

        return this.textureView;
    }

    /**
     * Get the texture view
     */
    getView(): GPUTextureView | null {
        return this.textureView;
    }

    /**
     * Get the texture format
     */
    getFormat(): GPUTextureFormat {
        return 'r32uint';
    }

    /**
     * Read back a single pixel value at the given coordinates
     */
    async readPixel(device: GPUDevice, queue: GPUQueue, x: number, y: number): Promise<number> {
        if (!this.texture || !this.stagingBuffer) {
            return PICKING_NONE;
        }

        // Clamp coordinates
        x = Math.max(0, Math.min(x, this.width - 1));
        y = Math.max(0, Math.min(y, this.height - 1));

        // Wait for staging buffer to be free
        await this.stagingBuffer.mapAsync(GPUMapMode.READ).catch(() => { });
        this.stagingBuffer.unmap();

        // Copy pixel from texture to staging buffer
        const encoder = device.createCommandEncoder({ label: 'Picking Readback' });
        encoder.copyTextureToBuffer(
            { texture: this.texture, origin: { x, y, z: 0 } },
            { buffer: this.stagingBuffer, bytesPerRow: 256 },
            { width: 1, height: 1 }
        );
        queue.submit([encoder.finish()]);

        // Map and read
        await this.stagingBuffer.mapAsync(GPUMapMode.READ);
        const data = new Uint32Array(this.stagingBuffer.getMappedRange(0, 4));
        const value = data[0];
        this.stagingBuffer.unmap();

        return value;
    }

    /**
     * Dispose GPU resources
     */
    dispose(): void {
        this.texture?.destroy();
        this.stagingBuffer?.destroy();
        this.texture = null;
        this.textureView = null;
        this.stagingBuffer = null;
    }
}

// === Picking Controller ===

/**
 * Coordinates GPU picking operations
 */
export class PickingController {
    private pickingTexture = new PickingTexture();
    private depthTexture: GPUTexture | null = null;
    private depthView: GPUTextureView | null = null;
    private width = 0;
    private height = 0;
    private device: GPUDevice | null = null;

    /**
     * Enabled state - can be disabled for performance
     */
    enabled = true;

    /**
     * Begin picking pass - returns render pass descriptor
     */
    beginPickingPass(
        device: GPUDevice,
        encoder: GPUCommandEncoder,
        width: number,
        height: number
    ): GPURenderPassEncoder | null {
        if (!this.enabled) return null;

        // Ensure picking texture
        const pickingView = this.pickingTexture.ensureTexture(device, width, height);

        // Ensure depth texture for picking pass
        if (!this.depthTexture || this.width !== width || this.height !== height || this.device !== device) {
            this.depthTexture?.destroy();
            this.depthTexture = createDebugTexture(device, {
                label: 'Picking Depth Texture',
                size: { width, height },
                format: 'depth24plus',
                usage: GPUTextureUsage.RENDER_ATTACHMENT
            }, 'Picking Depth Texture');
            this.depthView = this.depthTexture.createView({ label: 'Picking Depth View' });
            this.width = width;
            this.height = height;
            this.device = device;
        }

        // Create render pass
        const pass = encoder.beginRenderPass({
            label: 'Picking Pass',
            colorAttachments: [{
                view: pickingView,
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: 'clear',
                storeOp: 'store'
            }],
            depthStencilAttachment: {
                view: this.depthView!,
                depthClearValue: 1.0,
                depthLoadOp: 'clear',
                depthStoreOp: 'discard'
            }
        });

        return pass;
    }

    /**
     * Query what's at the given pixel coordinates
     */
    async pick(device: GPUDevice, queue: GPUQueue, x: number, y: number): Promise<PickResult> {
        if (!this.enabled) {
            return { hit: false, rawValue: PICKING_NONE };
        }

        const rawValue = await this.pickingTexture.readPixel(device, queue, Math.floor(x), Math.floor(y));

        if (rawValue === PICKING_NONE) {
            return { hit: false, rawValue };
        }

        return {
            hit: true,
            id: decodePickingId(rawValue),
            rawValue
        };
    }

    /**
     * Get the picking texture format
     */
    getFormat(): GPUTextureFormat {
        return this.pickingTexture.getFormat();
    }

    /**
     * Dispose all resources
     */
    dispose(): void {
        this.pickingTexture.dispose();
        this.depthTexture?.destroy();
        this.depthTexture = null;
        this.depthView = null;
    }
}



/**
 * Create a picking pipeline layout with picking uniforms
 */
export function createPickingBindGroupLayout(device: GPUDevice): GPUBindGroupLayout {
    return createDebugBindGroupLayout(device, {
        label: 'Picking.BindGroupLayout',
        entries: [{
            binding: 0,
            visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
            buffer: { type: 'uniform' }
        }]
    }, 'Picking.BindGroupLayout');
}

// === IdAllocator ===

/**
 * Manages stable ID assignment for picking.
 * Maps string keys to unique 32-bit integer IDs.
 */
export class IdAllocator {
    private nextId = 1;
    private keyToId = new Map<string, number>();
    private idToMetadata = new Map<number, any>();

    /**
     * Get or create a stable ID for the given key.
     * Updates the metadata associated with the ID.
     */
    allocate(key: string, metadata: any): number {
        let id = this.keyToId.get(key);
        if (id === undefined) {
            id = this.nextId++;
            this.keyToId.set(key, id);
        }
        // Update metadata (e.g. if object reference changed)
        this.idToMetadata.set(id, metadata);
        return id;
    }

    /**
     * Resolve an ID back to metadata
     */
    resolve(id: number): any {
        return this.idToMetadata.get(id);
    }

    /**
     * Reset the allocator (use with caution, invalidates all IDs)
     */
    reset() {
        this.nextId = 1;
        this.keyToId.clear();
        this.idToMetadata.clear();
    }
}

export const GlobalIdAllocator = new IdAllocator();

// === Factory ===

/**
 * Create a new PickingController instance
 */
export function createPickingController(): PickingController {
    return new PickingController();
}
