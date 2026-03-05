/**
 * Frame Graph
 *
 * Declarative render/compute pass scheduler with automatic ordering,
 * transient texture management, and user-extensible pass registration.
 * Replaces the manual pass scheduling in renderLoop().
 *
 * Usage pattern:
 *   const graph = new FrameGraph(device, format);
 *   graph.addPass({ name: 'main', ... });
 *   graph.addPass({ name: 'post', execute: ... });
 *   graph.execute(encoder);   // sorts and runs all passes
 *   graph.clear();            // reset for next frame
 */

import { TransientPool, type TransientTextureDesc } from './transient_pool';

/** Resource handle for a transient texture managed by the frame graph. */
export interface FrameResource {
    /** Unique name for this resource. */
    name: string;
    /** Texture descriptor. */
    desc: TransientTextureDesc;
}

/** A single render or compute pass in the frame graph. */
export interface FramePass {
    /** Unique name for this pass. */
    name: string;
    /** Priority for ordering (lower runs first). Same priority preserves insertion order. */
    order?: number;
    /** Names of passes that this pass depends on. */
    dependencies?: string[];
    /** Resources that this pass reads from. */
    reads?: string[];
    /** Resources that this pass writes to. */
    writes?: string[];
    /** Execute the pass. The graph provides resolved textures. */
    execute: (ctx: FramePassContext) => void;
    /** Whether this pass is enabled for the current frame. */
    enabled?: boolean;
}

/** Context provided to each pass during execution. */
export interface FramePassContext {
    /** The GPU command encoder for this frame. */
    encoder: GPUCommandEncoder;
    /** The GPU device. */
    device: GPUDevice;
    /** Resolve a resource name to its GPU texture (acquired from pool). */
    getTexture(name: string): GPUTexture;
    /** Canvas width. */
    width: number;
    /** Canvas height. */
    height: number;
}

/**
 * Frame Graph — declarative render pass scheduler.
 */
export class FrameGraph {
    private device: GPUDevice;
    private pool: TransientPool;
    private passes: FramePass[] = [];
    private resources = new Map<string, FrameResource>();
    private resolvedTextures = new Map<string, GPUTexture>();

    constructor(device: GPUDevice, maxIdleFrames = 4) {
        this.device = device;
        this.pool = new TransientPool(device, maxIdleFrames);
    }

    /**
     * Declare a transient resource (texture) managed by the frame graph.
     */
    declareResource(resource: FrameResource): void {
        this.resources.set(resource.name, resource);
    }

    /**
     * Register a render or compute pass.
     */
    addPass(pass: FramePass): void {
        this.passes.push(pass);
    }

    /**
     * Remove a pass by name.
     */
    removePass(name: string): void {
        this.passes = this.passes.filter(p => p.name !== name);
    }

    /**
     * Sort passes by dependency order and priority, then execute them.
     */
    execute(encoder: GPUCommandEncoder, width: number, height: number): void {
        this.pool.beginFrame();

        // Filter to enabled passes
        const active = this.passes.filter(p => p.enabled !== false);

        // Topological sort by dependencies + priority
        const sorted = this.topologicalSort(active);

        // Acquire transient textures
        this.resolvedTextures.clear();
        for (const [name, resource] of this.resources) {
            // Only acquire if any active pass reads or writes this resource
            const needed = sorted.some(
                p => p.reads?.includes(name) || p.writes?.includes(name)
            );
            if (needed) {
                const tex = this.pool.acquire({
                    ...resource.desc,
                    width: resource.desc.width || width,
                    height: resource.desc.height || height
                });
                this.resolvedTextures.set(name, tex);
            }
        }

        // Execute passes in order
        const ctx: FramePassContext = {
            encoder,
            device: this.device,
            width,
            height,
            getTexture: (name: string) => {
                const tex = this.resolvedTextures.get(name);
                if (!tex) {
                    throw new Error(`FrameGraph: resource '${name}' not found. Declare it with declareResource().`);
                }
                return tex;
            }
        };

        for (const pass of sorted) {
            pass.execute(ctx);
        }

        // Release transient textures
        for (const tex of this.resolvedTextures.values()) {
            this.pool.release(tex);
        }

        this.pool.endFrame();
    }

    /**
     * Clear all passes for the next frame. Resources persist for reuse.
     */
    clearPasses(): void {
        this.passes = [];
    }

    /**
     * Dispose all pooled resources.
     */
    dispose(): void {
        this.pool.dispose();
        this.resolvedTextures.clear();
        this.resources.clear();
        this.passes = [];
    }

    /**
     * Topological sort with priority tiebreaking.
     */
    private topologicalSort(passes: FramePass[]): FramePass[] {
        const byName = new Map<string, FramePass>();
        for (const p of passes) {
            byName.set(p.name, p);
        }

        const visited = new Set<string>();
        const result: FramePass[] = [];

        const visit = (pass: FramePass) => {
            if (visited.has(pass.name)) return;
            visited.add(pass.name);

            for (const depName of pass.dependencies ?? []) {
                const dep = byName.get(depName);
                if (dep) visit(dep);
            }

            result.push(pass);
        };

        // Sort by order before visiting to ensure stable ordering
        const sorted = [...passes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        for (const pass of sorted) {
            visit(pass);
        }

        return result;
    }

    /**
     * Get the current transient pool stats.
     */
    get poolSize(): number {
        return this.pool.size;
    }

    get activeTextures(): number {
        return this.pool.activeCount;
    }
}
