/**
 * TextCompiler - Generates DrawPackets for text rendering
 * 
 * Integrates with the scene graph to compile TextEntry objects
 * into DrawPackets using the TextAtlas system.
 */

import { type DrawPacket, type CompileContext } from '../renderer/draw_packet';
import { GlobalIdAllocator } from '../renderer/picking';
import { TextAtlas, type TextEntry, type TextStyle, type GlyphInfo, TEXT_WGSL } from './text_atlas';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline, createDebugSampler, createDebugShaderModule } from '../core/gpu_debug';
import { snapDevicePixel } from '../core/config';
import { createLogger } from '../core/log';

// === TextModel ===

export interface TextModel {
    id: string;
    entries: TextEntry[];
}

// === TextCompiler ===

const DEFAULT_ATLAS_SIZE = 1024;
const DEFAULT_MAX_ATLASES = 4;
const log = createLogger('TextCompiler');

export class TextCompiler {
    private atlases: TextAtlas[] = [];
    private atlasStates: { bindGroup: GPUBindGroup | null; lastAtlasVersion: number }[] = [];
    private atlasUsage: number[] = [];
    private atlasWidth = DEFAULT_ATLAS_SIZE;
    private atlasHeight = DEFAULT_ATLAS_SIZE;
    private atlasRenderScale = 1;
    private maxAtlases = DEFAULT_MAX_ATLASES;
    private frameCounter = 0;
    private shaderModule: GPUShaderModule | null = null;

    // GPU resources
    private pipeline: GPURenderPipeline | null = null;
    private pickingPipeline: GPURenderPipeline | null = null;
    private sampler: GPUSampler | null = null;
    private uniformBuffer: GPUBuffer | null = null;
    private bindGroupLayout: GPUBindGroupLayout | null = null;
    private lastDevice: GPUDevice | null = null;
    private lastFormat: GPUTextureFormat | null = null;
    private lastUniformKey = '';

    constructor(atlas?: TextAtlas, renderScale?: number, options?: { maxAtlases?: number; atlasSize?: number }) {
        if (options?.maxAtlases !== undefined) {
            this.maxAtlases = Math.max(1, Math.floor(options.maxAtlases));
        }

        if (atlas) {
            this.atlasWidth = atlas.width;
            this.atlasHeight = atlas.height;
            this.atlasRenderScale = atlas.renderScale || 1;
            this.atlases = [atlas];
        } else {
            const scale = renderScale ?? 2; // Always 2x for crisp text on all DPR screens
            const size = options?.atlasSize ?? DEFAULT_ATLAS_SIZE;
            this.atlasWidth = size;
            this.atlasHeight = size;
            this.atlasRenderScale = scale;
            this.atlases = [new TextAtlas(size, size, scale)];
        }

        this.atlasStates = this.atlases.map(() => ({ bindGroup: null, lastAtlasVersion: -1 }));
        this.atlasUsage = this.atlases.map(() => 0);
    }

    /**
     * Initialize GPU resources.
     */
    initialize(device: GPUDevice, sampleCount: number = 1): void {
        const format = navigator.gpu.getPreferredCanvasFormat();
        this.createResources(device, format, sampleCount);
    }

    /**
     * Compile text entries into DrawPackets
     */
    compile(entries: TextEntry[], ctx: CompileContext): DrawPacket[] {
        if (entries.length === 0) return [];

        const device = ctx.device;
        const format = ctx.format;

        // Rebuild resources if device changed
        if (this.lastDevice !== device || this.lastFormat !== format) {
            this.createResources(device, format, ctx.sampleCount);
        }

        let build = this.buildVertexBuffers(entries, true);
        if (build.evicted) {
            build = this.buildVertexBuffers(entries, false);
        }
        if (build.full) {
            log.warn('TextAtlas full, clearing and retrying frame');
            this.clearAtlas();
            build = this.buildVertexBuffers(entries, false);
        }

        if (build.full || build.items.length === 0) {
            return [];
        }

        const uniformKey = `${ctx.width}|${ctx.height}|${this.atlasWidth}|${this.atlasHeight}`;
        if (uniformKey !== this.lastUniformKey && this.uniformBuffer) {
            const uniformData = new Float32Array([
                ctx.width,
                ctx.height,
                this.atlasWidth,
                this.atlasHeight
            ]);
            device.queue.writeBuffer(this.uniformBuffer, 0, uniformData);
            this.lastUniformKey = uniformKey;
        }

        const packets: DrawPacket[] = [];

        for (const item of build.items) {
            if (item.count === 0) continue;
            const buffer = createDebugBuffer(device, {
                label: `TextCompiler.VertexBuffer.${item.atlasIndex}`,
                size: item.data.byteLength,
                usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
                mappedAtCreation: true
            }, `TextCompiler.VertexBuffer.${item.atlasIndex}`);
            new Float32Array(buffer.getMappedRange()).set(item.data);
            buffer.unmap();

            const atlas = this.atlases[item.atlasIndex];
            const texture = atlas.uploadToGPU(device);
            const state = this.atlasStates[item.atlasIndex];

            if (!state.bindGroup || state.lastAtlasVersion !== atlas.version) {
                state.bindGroup = createDebugBindGroup(device, {
                    label: `TextCompiler.BindGroup.${item.atlasIndex}`,
                    layout: this.bindGroupLayout!,
                    entries: [
                        { binding: 0, resource: { buffer: this.uniformBuffer! } },
                        { binding: 1, resource: this.sampler! },
                        { binding: 2, resource: texture.createView() }
                    ]
                }, `TextCompiler.BindGroup.${item.atlasIndex}`);
                state.lastAtlasVersion = atlas.version;
            }

            packets.push({
                pass: 'main',
                sortKey: 1000,
                pipeline: this.pipeline!,
                bindGroups: [state.bindGroup!],
                vertexBuffers: [{ slot: 0, buffer }],
                vertexCount: item.count
            });

            if (item.hasPickable && this.pickingPipeline) {
                packets.push({
                    pass: 'picking',
                    sortKey: 1000,
                    pipeline: this.pickingPipeline,
                    bindGroups: [state.bindGroup!],
                    vertexBuffers: [{ slot: 0, buffer }],
                    vertexCount: item.count
                });
            }
        }

        this.frameCounter += 1;
        return packets;
    }

    /**
     * Get the atlas for direct manipulation
     */
    getAtlas(index: number = 0): TextAtlas {
        return this.atlases[Math.max(0, Math.min(index, this.atlases.length - 1))];
    }

    /**
     * Get all atlases
     */
    getAtlases(): TextAtlas[] {
        return this.atlases.slice();
    }

    /**
     * Clear the atlas
     */
    clearAtlas(): void {
        for (const atlas of this.atlases) {
            atlas.clear();
        }
        for (const state of this.atlasStates) {
            state.bindGroup = null;
            state.lastAtlasVersion = -1;
        }
    }

    /**
     * Dispose resources
     */
    dispose(): void {
        for (const atlas of this.atlases) {
            atlas.dispose();
        }
        this.uniformBuffer?.destroy();
        this.pipeline = null;
        this.pickingPipeline = null;
        this.bindGroupLayout = null;
        this.atlasStates = [];
        this.atlasUsage = [];
        this.lastUniformKey = '';
    }

    // === Private Methods ===

    private createResources(device: GPUDevice, format: GPUTextureFormat, sampleCount: number): void {
        this.lastDevice = device;
        this.lastFormat = format;
        this.lastUniformKey = '';
        for (const state of this.atlasStates) {
            state.bindGroup = null;
            state.lastAtlasVersion = -1;
        }

        // Create shader module
        this.shaderModule = createDebugShaderModule(device, {
            label: 'TextCompiler.Shader',
            code: TEXT_WGSL
        }, 'TextCompiler.Shader');

        // Create sampler
        this.sampler = createDebugSampler(device, {
            label: 'TextAtlas.Sampler',
            magFilter: 'linear',
            minFilter: 'linear',
            mipmapFilter: 'nearest'
        }, 'TextAtlas.Sampler');

        // Create uniform buffer
        this.uniformBuffer = createDebugBuffer(device, {
            label: 'TextCompiler.Uniforms',
            size: 16,  // 4 floats
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, 'TextCompiler.Uniforms');

        // Bind group layout
        this.bindGroupLayout = createDebugBindGroupLayout(device, {
            label: 'TextCompiler.BindGroupLayout',
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
                { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }
            ]
        }, 'TextCompiler.BindGroupLayout');

        // Create main pipeline
        this.pipeline = createDebugRenderPipeline(device, {
            label: 'TextCompiler.Pipeline',
            layout: device.createPipelineLayout({
                bindGroupLayouts: [this.bindGroupLayout]
            }),
            vertex: {
                module: this.shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 52,  // 13 floats * 4 bytes (pos:2, uv:2, rot:2, pick:1, off:2, col:4)
                    stepMode: 'vertex',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },   // position
                        { shaderLocation: 1, offset: 8, format: 'float32x2' },   // uv
                        { shaderLocation: 2, offset: 16, format: 'float32x2' },  // rotation (cos, sin)
                        { shaderLocation: 3, offset: 24, format: 'float32' },    // pickingId
                        { shaderLocation: 4, offset: 28, format: 'float32x2' },  // offset
                        { shaderLocation: 5, offset: 36, format: 'float32x4' }   // color
                    ]
                }]
            },
            fragment: {
                module: this.shaderModule,
                entryPoint: 'fs_main',
                targets: [{
                    format,
                    blend: {
                        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' },
            multisample: { count: sampleCount }
        }, 'TextCompiler.Pipeline');

        // Create picking pipeline
        this.pickingPipeline = createDebugRenderPipeline(device, {
            label: 'TextCompiler.PickingPipeline',
            layout: device.createPipelineLayout({
                bindGroupLayouts: [this.bindGroupLayout]
            }),
            vertex: {
                module: this.shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 52,
                    stepMode: 'vertex',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32x2' },
                        { shaderLocation: 2, offset: 16, format: 'float32x2' },
                        { shaderLocation: 3, offset: 24, format: 'float32' },
                        { shaderLocation: 4, offset: 28, format: 'float32x2' },
                        { shaderLocation: 5, offset: 36, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: this.shaderModule,
                entryPoint: 'fs_picking',
                targets: [{ format: 'r32uint' }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus',
            },
            primitive: { topology: 'triangle-list' }
        }, 'TextCompiler.PickingPipeline');
    }

    private buildVertexBuffers(entries: TextEntry[], allowEvict: boolean): {
        items: { atlasIndex: number; data: Float32Array; count: number; hasPickable: boolean }[];
        full: boolean;
        evicted: boolean;
    } {
        const quadsByAtlas: number[][] = this.atlases.map(() => []);
        const pickableByAtlas: boolean[] = this.atlases.map(() => false);

        const ensureAtlasSlots = () => {
            while (quadsByAtlas.length < this.atlases.length) {
                quadsByAtlas.push([]);
                pickableByAtlas.push(false);
            }
        };

        ensureAtlasSlots();

        for (const entry of entries) {
            if (entry.visible === false) continue;

            const addResult = this.addTextToAtlas(entry.text, entry.style, allowEvict);
            if (addResult === 'evicted') {
                return { items: [], full: true, evicted: true };
            }
            if (!addResult) {
                return { items: [], full: true, evicted: false };
            }

            ensureAtlasSlots();

            const { atlasIndex, glyphs } = addResult;
            const atlas = this.atlases[atlasIndex];
            this.atlasUsage[atlasIndex] = this.frameCounter;

            const pickingId = entry.pickable && entry.id
                ? GlobalIdAllocator.allocate(entry.id, entry)
                : 0;
            entry.pickingId = pickingId;
            if (pickingId !== 0) pickableByAtlas[atlasIndex] = true;

            const [r, g, b, a] = entry.style.color ?? [0, 0, 0, 1];

            for (const glyph of glyphs) {
                const rotation = entry.rotation ?? 0;
                const entryScale = entry.scale ?? 1;
                const snap = Math.abs(rotation) < 1e-4 && Math.abs(entryScale - 1) < 1e-4;

                const x = snap ? snapDevicePixel(entry.x) : entry.x;
                const y = snap ? snapDevicePixel(entry.y) : entry.y;

                const u0 = glyph.x / atlas.width;
                const v0 = glyph.y / atlas.height;
                const u1 = (glyph.x + glyph.width) / atlas.width;
                const v1 = (glyph.y + glyph.height) / atlas.height;

                const atlasScale = atlas.renderScale || 1;
                const w = (glyph.width / atlasScale) * entryScale;
                const h = (glyph.height / atlasScale) * entryScale;

                let ox = 0;
                const align = entry.style.align ?? 'left';
                if (align === 'center') ox = -w / 2;
                else if (align === 'right') ox = -w;

                let oy = (glyph.yOffset / atlasScale) * entryScale;
                const baseline = entry.style.baseline ?? 'top';

                if (baseline === 'top') {
                    oy = 0;
                } else if (baseline === 'middle') {
                    oy = -h / 2;
                } else if (baseline === 'bottom') {
                    oy = -h;
                }

                if (snap) {
                    ox = snapDevicePixel(ox);
                    oy = snapDevicePixel(oy);
                }

                const cos = Math.cos(rotation);
                const sin = Math.sin(rotation);

                const quads = quadsByAtlas[atlasIndex];
                quads.push(x, y, u0, v0, cos, sin, pickingId, ox, oy, r, g, b, a);
                quads.push(x, y, u1, v0, cos, sin, pickingId, ox + w, oy, r, g, b, a);
                quads.push(x, y, u0, v1, cos, sin, pickingId, ox, oy + h, r, g, b, a);
                quads.push(x, y, u1, v0, cos, sin, pickingId, ox + w, oy, r, g, b, a);
                quads.push(x, y, u1, v1, cos, sin, pickingId, ox + w, oy + h, r, g, b, a);
                quads.push(x, y, u0, v1, cos, sin, pickingId, ox, oy + h, r, g, b, a);
            }
        }

        const items: { atlasIndex: number; data: Float32Array; count: number; hasPickable: boolean }[] = [];
        for (let i = 0; i < quadsByAtlas.length; i++) {
            const quads = quadsByAtlas[i];
            if (quads.length === 0) continue;
            const data = new Float32Array(quads);
            items.push({
                atlasIndex: i,
                data,
                count: quads.length / 13,
                hasPickable: pickableByAtlas[i]
            });
        }

        return { items, full: false, evicted: false };
    }

    private addTextToAtlas(
        text: string,
        style: TextStyle,
        allowEvict: boolean
    ): { atlasIndex: number; glyphs: GlyphInfo[] } | 'evicted' | null {
        for (let i = 0; i < this.atlases.length; i++) {
            const glyphs = this.atlases[i].addText(text, style);
            if (glyphs) {
                return { atlasIndex: i, glyphs };
            }
        }

        if (this.atlases.length < this.maxAtlases) {
            const atlas = this.createAtlas();
            this.atlases.push(atlas);
            this.atlasStates.push({ bindGroup: null, lastAtlasVersion: -1 });
            this.atlasUsage.push(this.frameCounter);
            const glyphs = atlas.addText(text, style);
            if (glyphs) {
                return { atlasIndex: this.atlases.length - 1, glyphs };
            }
            return null;
        }

        if (allowEvict && this.atlases.length > 0) {
            this.evictLeastUsedAtlas();
            return 'evicted';
        }

        return null;
    }

    private evictLeastUsedAtlas(): void {
        let oldest = Infinity;
        let index = 0;
        for (let i = 0; i < this.atlasUsage.length; i++) {
            if (this.atlasUsage[i] < oldest) {
                oldest = this.atlasUsage[i];
                index = i;
            }
        }
        const atlas = this.atlases[index];
        atlas.clear();
        this.atlasStates[index] = { bindGroup: null, lastAtlasVersion: -1 };
    }

    private createAtlas(): TextAtlas {
        return new TextAtlas(this.atlasWidth, this.atlasHeight, this.atlasRenderScale);
    }
}

// === Factory ===

export function createTextCompiler(atlas?: TextAtlas, renderScale?: number, options?: { maxAtlases?: number; atlasSize?: number }): TextCompiler {
    return new TextCompiler(atlas, renderScale, options);
}

// Re-export types from text_atlas
export type { TextEntry, TextStyle };
