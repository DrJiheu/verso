/**
 * DrawPacket - Core abstraction for the scene graph → render pipeline
 * 
 * Plots and scene elements produce DrawPackets instead of calling WebGPU directly.
 * The Renderer collects, sorts, and submits these packets.
 */

// === Types ===

export type BlendMode = 'opaque' | 'alpha' | 'add' | 'multiply';
export type PassTag = 'main' | 'overlay' | 'picking';

// === Interfaces ===

/**
 * A DrawPacket represents a single draw call with all GPU state needed.
 * Packets are sorted by sortKey and submitted in order.
 */
export interface DrawPacket {
    /** Unique item ID if this packet belongs to a specific scene item */
    id?: string;

    /** Which render pass this packet belongs to */
    pass: PassTag;

    /** Sort key for ordering (lower = drawn first). Use for z-order / layers. */
    sortKey: number;

    /** Optional scissor rect (pixel coords) for clipping */
    scissor?: { x: number; y: number; w: number; h: number };

    /** Optional viewport (pixel coords) */
    viewport?: { x: number; y: number; w: number; h: number };

    /** The render pipeline to use */
    pipeline: GPURenderPipeline;

    /** Bind groups in order (group 0, 1, ...) */
    bindGroups: GPUBindGroup[];

    /** Vertex buffers with slot assignments */
    vertexBuffers: { slot: number; buffer: GPUBuffer; offset?: number }[];

    /** Optional index buffer for indexed drawing */
    indexBuffer?: {
        buffer: GPUBuffer;
        format: GPUIndexFormat;
        offset?: number;
        count: number;
    };

    /** Vertex count for non-indexed drawing */
    vertexCount?: number;

    /** Instance count (default 1) */
    instanceCount?: number;

    /** 
     * Optional preparation hook called before draw.
     * Use for last-moment uniform updates, buffer writes, etc.
     */
    prepare?: (device: GPUDevice) => void;

    /**
     * Optional list of GPU buffers owned by this packet and safe to destroy
     * when the packet is replaced/evicted from caches.
     */
    ownedBuffers?: GPUBuffer[];
}

/**
 * Context passed to compile() methods.
 * Contains all info needed to produce DrawPackets.
 */
export interface CompileContext {
    device: GPUDevice;
    format: GPUTextureFormat;
    sampleCount: number;
    width: number;
    height: number;
    frameId: number;
}

/**
 * Interface for objects that can produce DrawPackets.
 * This is the new rendering interface that replaces direct render() calls.
 */
export interface Compilable {
    /** Unique identifier */
    id: string;

    /** Compile this object into draw packets */
    compile(ctx: CompileContext): DrawPacket[];
}

/**
 * Type guard to check if an object implements Compilable
 */
export function isCompilable(obj: unknown): obj is Compilable {
    return (
        typeof obj === 'object' &&
        obj !== null &&
        'compile' in obj &&
        typeof (obj as Compilable).compile === 'function'
    );
}

/**
 * Render plan containing packets organized by pass.
 * The renderer executes passes in order: main → overlay → picking
 */
export interface RenderPlan {
    main: DrawPacket[];
    overlay: DrawPacket[];
    picking?: DrawPacket[];
}

/**
 * Create an empty render plan
 */
export function createRenderPlan(): RenderPlan {
    return {
        main: [],
        overlay: [],
        picking: undefined
    };
}

/**
 * Clear packet lists in-place so the plan object can be reused across frames.
 */
export function clearRenderPlan(plan: RenderPlan): void {
    plan.main.length = 0;
    plan.overlay.length = 0;
    if (plan.picking) {
        plan.picking.length = 0;
    }
}

/**
 * Add a packet to the appropriate pass in a render plan
 */
export function addPacketToPlan(plan: RenderPlan, packet: DrawPacket): void {
    switch (packet.pass) {
        case 'main':
            plan.main.push(packet);
            break;
        case 'overlay':
            plan.overlay.push(packet);
            break;
        case 'picking':
            if (!plan.picking) plan.picking = [];
            plan.picking.push(packet);
            break;
    }
}

/**
 * Sort packets within a render plan by sortKey
 */
export function sortRenderPlan(plan: RenderPlan): void {
    const sortFn = (a: DrawPacket, b: DrawPacket) => a.sortKey - b.sortKey;
    plan.main.sort(sortFn);
    plan.overlay.sort(sortFn);
    if (plan.picking) plan.picking.sort(sortFn);
}
