import type { DrawPacket, CompileContext } from '../renderer/draw_packet';
import { GlobalIdAllocator } from '../renderer/picking';
import type { TextEntry, TextShaper, GlyphAtlas, TextStyle } from './types';
import { FontManager } from './font_manager';
import msdfShaderSrc from './shaders/msdf_text_compiler.wgsl?raw';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline, createDebugSampler, createDebugShaderModule } from '../core/gpu_debug';
import { GrowableBuffer } from '../core/buffer_pool';
import { snapDevicePixel } from '../core/config';

const DEFAULT_FACE_ID = 'inter-regular';
const VERTEX_FLOATS = 18;
const VERTEX_STRIDE_BYTES = VERTEX_FLOATS * 4;

export class MsdfTextCompiler {
    private fontManager: FontManager;
    private shaper: TextShaper;

    private pipeline: GPURenderPipeline | null = null;
    private pickingPipeline: GPURenderPipeline | null = null;
    private sampler: GPUSampler | null = null;
    private bindGroupLayout: GPUBindGroupLayout | null = null;

    private lastDevice: GPUDevice | null = null;
    private lastFormat: GPUTextureFormat | null = null;
    private lastSampleCount = 1;
    private faceCache = new Map<string, {
        uniformBuffer: GPUBuffer;
        bindGroup: GPUBindGroup | null;
        vertexBuffers: GrowableBuffer[];
        lastTexture: GPUTexture | null;
        frameId: number;
        frameCursor: number;
    }>();

    constructor(fontManager: FontManager, shaper: TextShaper) {
        this.fontManager = fontManager;
        this.shaper = shaper;
    }

    initialize(device: GPUDevice, sampleCount: number = 1): void {
        const format = navigator.gpu.getPreferredCanvasFormat();
        this.createResources(device, format, sampleCount);
    }

    compile(entries: TextEntry[], ctx: CompileContext): DrawPacket[] {
        if (entries.length === 0) return [];

        const device = ctx.device;
        const format = ctx.format;

        if (this.lastDevice !== device || this.lastFormat !== format || this.lastSampleCount !== ctx.sampleCount) {
            this.createResources(device, format, ctx.sampleCount);
        }

        const packets: DrawPacket[] = [];
        const groups = this.groupEntries(entries);

        for (const group of groups) {
            const { data, count, hasPickable } = this.buildVertexData(group.entries, group.atlas, group.faceId);
            if (!data || count === 0) continue;

            const cache = this.getFaceCache(group.faceId, device);
            const vertexBuffer = this.acquireVertexBuffer(cache, ctx.frameId, group.faceId);
            vertexBuffer.write(device, data);
            const buffer = vertexBuffer.getBuffer();
            if (!buffer) continue;

            const uniformData = new Float32Array([
                ctx.width,
                ctx.height,
                group.atlas.atlasWidth,
                group.atlas.atlasHeight,
                group.atlas.distanceRange || 4,
                1.0, // gamma
                1.0, // opacity
                0.0
            ]);
            device.queue.writeBuffer(cache.uniformBuffer, 0, uniformData);

            if (!cache.bindGroup || cache.lastTexture !== group.atlas.texture) {
                cache.bindGroup = createDebugBindGroup(device, {
                    label: `MsdfTextCompiler.BindGroup.${group.faceId}`,
                    layout: this.bindGroupLayout!,
                    entries: [
                        { binding: 0, resource: { buffer: cache.uniformBuffer } },
                        { binding: 1, resource: this.sampler! },
                        { binding: 2, resource: group.atlas.texture!.createView() }
                    ]
                }, `MsdfTextCompiler.BindGroup.${group.faceId}`);
                cache.lastTexture = group.atlas.texture!;
            }

            packets.push({
                pass: 'main',
                sortKey: 1000,
                pipeline: this.pipeline!,
                bindGroups: [cache.bindGroup!],
                vertexBuffers: [{ slot: 0, buffer }],
                vertexCount: count
            });

            if (hasPickable && this.pickingPipeline) {
                packets.push({
                    pass: 'picking',
                    sortKey: 1000,
                    pipeline: this.pickingPipeline,
                    bindGroups: [cache.bindGroup!],
                    vertexBuffers: [{ slot: 0, buffer }],
                    vertexCount: count
                });
            }
        }

        return packets;
    }

    dispose(): void {
        for (const cache of this.faceCache.values()) {
            for (const vb of cache.vertexBuffers) {
                vb.destroy();
            }
            cache.uniformBuffer.destroy();
        }
        this.faceCache.clear();
        this.pipeline = null;
        this.pickingPipeline = null;
        this.sampler = null;
        this.bindGroupLayout = null;
        this.lastDevice = null;
        this.lastFormat = null;
        this.lastSampleCount = 1;
    }

    private createResources(device: GPUDevice, format: GPUTextureFormat, sampleCount: number): void {
        this.lastDevice = device;
        this.lastFormat = format;
        this.lastSampleCount = sampleCount;

        for (const cache of this.faceCache.values()) {
            for (const vb of cache.vertexBuffers) {
                vb.destroy();
            }
            cache.uniformBuffer.destroy();
        }
        this.faceCache.clear();

        const shaderModule = createDebugShaderModule(device, {
            label: 'MsdfTextCompiler.Shader',
            code: msdfShaderSrc
        }, 'MsdfTextCompiler.Shader');

        this.sampler = createDebugSampler(device, {
            label: 'MsdfTextCompiler.Sampler',
            magFilter: 'linear',
            minFilter: 'linear',
            mipmapFilter: 'nearest'
        }, 'MsdfTextCompiler.Sampler');

        this.bindGroupLayout = createDebugBindGroupLayout(device, {
            label: 'MsdfTextCompiler.BindGroupLayout',
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
                { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float' } }
            ]
        }, 'MsdfTextCompiler.BindGroupLayout');

        this.pipeline = createDebugRenderPipeline(device, {
            label: 'MsdfTextCompiler.Pipeline',
            layout: device.createPipelineLayout({ bindGroupLayouts: [this.bindGroupLayout] }),
            vertex: {
                module: shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: VERTEX_STRIDE_BYTES,
                    stepMode: 'vertex',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32x2' },
                        { shaderLocation: 2, offset: 16, format: 'float32x2' },
                        { shaderLocation: 3, offset: 24, format: 'float32' },
                        { shaderLocation: 4, offset: 28, format: 'float32x2' },
                        { shaderLocation: 5, offset: 36, format: 'float32x4' },
                        { shaderLocation: 6, offset: 52, format: 'float32' },
                        { shaderLocation: 7, offset: 56, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: shaderModule,
                entryPoint: 'fs_main',
                targets: [{
                    format,
                    blend: {
                        color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus'
            },
            primitive: { topology: 'triangle-list' },
            multisample: { count: sampleCount }
        }, 'MsdfTextCompiler.Pipeline');

        this.pickingPipeline = createDebugRenderPipeline(device, {
            label: 'MsdfTextCompiler.PickingPipeline',
            layout: device.createPipelineLayout({ bindGroupLayouts: [this.bindGroupLayout] }),
            vertex: {
                module: shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: VERTEX_STRIDE_BYTES,
                    stepMode: 'vertex',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32x2' },
                        { shaderLocation: 2, offset: 16, format: 'float32x2' },
                        { shaderLocation: 3, offset: 24, format: 'float32' },
                        { shaderLocation: 4, offset: 28, format: 'float32x2' },
                        { shaderLocation: 5, offset: 36, format: 'float32x4' },
                        { shaderLocation: 6, offset: 52, format: 'float32' },
                        { shaderLocation: 7, offset: 56, format: 'float32x4' }
                    ]
                }]
            },
            fragment: {
                module: shaderModule,
                entryPoint: 'fs_picking',
                targets: [{ format: 'r32uint' }]
            },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus'
            },
            primitive: { topology: 'triangle-list' }
        }, 'MsdfTextCompiler.PickingPipeline');
    }

    private groupEntries(entries: TextEntry[]): { faceId: string; atlas: GlyphAtlas; entries: TextEntry[] }[] {
        const groups = new Map<string, { faceId: string; atlas: GlyphAtlas; entries: TextEntry[] }>();

        for (const entry of entries) {
            if ((entry as any).visible === false) continue;
            if (!entry.text) continue;

            const style = entry.style ?? {};
            let faceId = this.fontManager.resolveFace(style);
            if (!faceId) {
                faceId = style.faceId || DEFAULT_FACE_ID;
            }
            faceId = this.resolveFaceIdForText(entry.text, faceId);
            let atlas = this.fontManager.getAtlas(faceId);

            if (!atlas) {
                faceId = DEFAULT_FACE_ID;
                atlas = this.fontManager.getAtlas(faceId);
            }

            if (!atlas || !atlas.texture) continue;

            if (!groups.has(faceId)) {
                groups.set(faceId, { faceId, atlas, entries: [] });
            }
            groups.get(faceId)!.entries.push(entry);
        }

        return [...groups.values()];
    }

    private resolveFaceIdForText(text: string, preferredFaceId: string): string {
        const candidates = [
            preferredFaceId,
            ...this.fontManager.getFallbackChain(),
            DEFAULT_FACE_ID
        ].filter(Boolean);
        const seen = new Set<string>();
        for (const faceId of candidates) {
            if (seen.has(faceId)) continue;
            seen.add(faceId);
            const atlas = this.fontManager.getAtlas(faceId);
            if (!atlas || !atlas.texture) continue;
            const run = this.shaper.shape(text, faceId);
            const glyphs = run?.glyphs ?? [];
            if (glyphs.length === 0) continue;
            let ok = true;
            for (const g of glyphs) {
                if (!atlas.getGlyph(g.glyphId)) {
                    ok = false;
                    break;
                }
            }
            if (ok) return faceId;
        }
        return preferredFaceId || DEFAULT_FACE_ID;
    }

    private buildVertexData(entries: TextEntry[], atlas: GlyphAtlas, faceId: string): { data: Float32Array | null; count: number; hasPickable: boolean } {
        type PreparedEntry = {
            glyphs: ReturnType<TextShaper['shape']>['glyphs'];
            anchorX: number;
            anchorY: number;
            baseX: number;
            baseY: number;
            cos: number;
            sin: number;
            fontScale: number;
            color: [number, number, number, number];
            haloWidthPx: number;
            haloColor: [number, number, number, number];
            pickingId: number;
        };

        let hasPickable = false;

        const unitsPerEm = atlas.unitsPerEm || 1000;
        const emSize = atlas.emSize || unitsPerEm;
        const planeToFont = unitsPerEm / emSize;
        const baselinePx = atlas.ascender || 0;

        const atlasW = atlas.atlasWidth;
        const atlasH = atlas.atlasHeight;

        const resolveGlyph = (glyphId: number) => atlas.getGlyph(glyphId) || null;
        const normalizeColor = (input: number[] | undefined, fallback: [number, number, number, number]): [number, number, number, number] => {
            if (!input || input.length === 0) return fallback;
            const r = Number.isFinite(input[0]) ? input[0]! : fallback[0];
            const g = Number.isFinite(input[1]) ? input[1]! : fallback[1];
            const b = Number.isFinite(input[2]) ? input[2]! : fallback[2];
            const a = Number.isFinite(input[3]) ? input[3]! : fallback[3];
            return [r, g, b, a];
        };

        const preparedEntries: PreparedEntry[] = [];
        let totalVertices = 0;

        for (const entry of entries) {
            const style: TextStyle = entry.style ?? {};
            const fontSize = style.fontSize ?? 12;
            const entryScale = entry.scale ?? 1;
            const fontScale = (fontSize * entryScale) / unitsPerEm;

            const rotation = entry.rotation ?? 0;
            const snap = Math.abs(rotation) < 1e-4 && Math.abs(entryScale - 1) < 1e-4;
            const anchorX = snap ? snapDevicePixel(entry.x) : entry.x;
            const anchorY = snap ? snapDevicePixel(entry.y) : entry.y;

            const color = normalizeColor(style.color, [0, 0, 0, 1]);
            const haloColor = normalizeColor(style.haloColor, [1, 1, 1, 0]);
            const haloWidthPx = Math.max(0, style.haloWidthPx ?? 0);

            const run = this.shaper.shape(entry.text, faceId);
            const glyphs = run?.glyphs ?? [];
            if (glyphs.length === 0) continue;

            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            let penX = 0;

            for (const g of glyphs) {
                const info = resolveGlyph(g.glyphId);
                if (!info || !info.planeBounds) {
                    penX += g.xAdvance;
                    continue;
                }

                const [pb0, pb1, pb2, pb3] = info.planeBounds;
                const pb1b = pb1 - baselinePx;
                const pb3b = pb3 - baselinePx;
                const gMinX = pb0 * planeToFont;
                const gMinY = pb1b * planeToFont;
                const gMaxX = pb2 * planeToFont;
                const gMaxY = pb3b * planeToFont;

                const gx0 = penX + g.xOffset + gMinX;
                const gx1 = penX + g.xOffset + gMaxX;
                const gy0 = g.yOffset + gMinY;
                const gy1 = g.yOffset + gMaxY;

                minX = Math.min(minX, gx0);
                maxX = Math.max(maxX, gx1);
                minY = Math.min(minY, gy0);
                maxY = Math.max(maxY, gy1);

                penX += g.xAdvance;
            }

            if (minX === Infinity) {
                minX = 0;
                maxX = penX;
                minY = -(atlas.ascender || 0) * planeToFont;
                maxY = -(atlas.descender || 0) * planeToFont;
            }

            const halign = style.halign || style.align || 'left';
            const valign = style.valign || style.baseline || 'baseline';

            const width = maxX - minX;
            const height = maxY - minY;

            let anchorOffsetX = 0;
            if (halign === 'center') anchorOffsetX = minX + width / 2;
            else if (halign === 'right') anchorOffsetX = maxX;
            else anchorOffsetX = minX;

            let anchorOffsetY = 0;
            if (valign === 'top') anchorOffsetY = minY;
            else if (valign === 'middle') anchorOffsetY = minY + height / 2;
            else if (valign === 'bottom') anchorOffsetY = maxY;
            else anchorOffsetY = 0; // baseline

            const baseX = anchorX - anchorOffsetX * fontScale;
            const baseY = anchorY - anchorOffsetY * fontScale;

            const cos = Math.cos(rotation);
            const sin = Math.sin(rotation);

            const pickingId = entry.pickable && entry.id
                ? GlobalIdAllocator.allocate(entry.id, entry)
                : 0;

            if (pickingId) {
                hasPickable = true;
            }

            let visibleGlyphs = 0;
            for (const g of glyphs) {
                const info = resolveGlyph(g.glyphId);
                if (!info || !info.planeBounds || !info.atlasBounds) {
                    continue;
                }
                visibleGlyphs += 1;
            }

            if (visibleGlyphs === 0) {
                continue;
            }

            preparedEntries.push({
                glyphs,
                anchorX,
                anchorY,
                baseX,
                baseY,
                cos,
                sin,
                fontScale,
                color,
                haloWidthPx,
                haloColor,
                pickingId
            });
            totalVertices += visibleGlyphs * 6;
        }

        if (totalVertices === 0) {
            return { data: null, count: 0, hasPickable };
        }

        const data = new Float32Array(totalVertices * VERTEX_FLOATS);
        let out = 0;

        for (const prepared of preparedEntries) {
            const { glyphs, anchorX, anchorY, baseX, baseY, cos, sin, fontScale, color, haloWidthPx, haloColor, pickingId } = prepared;
            let penX = 0;

            for (const g of glyphs) {
                const info = resolveGlyph(g.glyphId);
                if (!info || !info.planeBounds || !info.atlasBounds) {
                    penX += g.xAdvance;
                    continue;
                }

                const [pb0, pb1, pb2, pb3] = info.planeBounds;
                const pb1b = pb1 - baselinePx;
                const pb3b = pb3 - baselinePx;
                const gMinX = pb0 * planeToFont;
                const gMinY = pb1b * planeToFont;
                const gMaxX = pb2 * planeToFont;
                const gMaxY = pb3b * planeToFont;

                const glyphLeft = penX + g.xOffset + gMinX;
                const glyphTop = g.yOffset + gMinY;

                const xPx = baseX + glyphLeft * fontScale;
                const yPx = baseY + glyphTop * fontScale;

                const wPx = (gMaxX - gMinX) * fontScale;
                const hPx = (gMaxY - gMinY) * fontScale;

                const uvRect = info.atlasBounds;
                const u0 = uvRect[0] / atlasW;
                const v0 = uvRect[1] / atlasH;
                const u1 = (uvRect[0] + uvRect[2]) / atlasW;
                const v1 = (uvRect[1] + uvRect[3]) / atlasH;

                const ox = xPx - anchorX;
                const oy = yPx - anchorY;

                out = this.writeVertex(data, out, anchorX, anchorY, u0, v0, cos, sin, pickingId, ox, oy, color, haloWidthPx, haloColor);
                out = this.writeVertex(data, out, anchorX, anchorY, u1, v0, cos, sin, pickingId, ox + wPx, oy, color, haloWidthPx, haloColor);
                out = this.writeVertex(data, out, anchorX, anchorY, u0, v1, cos, sin, pickingId, ox, oy + hPx, color, haloWidthPx, haloColor);
                out = this.writeVertex(data, out, anchorX, anchorY, u1, v0, cos, sin, pickingId, ox + wPx, oy, color, haloWidthPx, haloColor);
                out = this.writeVertex(data, out, anchorX, anchorY, u1, v1, cos, sin, pickingId, ox + wPx, oy + hPx, color, haloWidthPx, haloColor);
                out = this.writeVertex(data, out, anchorX, anchorY, u0, v1, cos, sin, pickingId, ox, oy + hPx, color, haloWidthPx, haloColor);

                penX += g.xAdvance;
            }
        }

        return { data, count: totalVertices, hasPickable };
    }

    private writeVertex(
        data: Float32Array,
        offset: number,
        anchorX: number,
        anchorY: number,
        u: number,
        v: number,
        cos: number,
        sin: number,
        pickingId: number,
        ox: number,
        oy: number,
        color: [number, number, number, number],
        haloWidthPx: number,
        haloColor: [number, number, number, number]
    ): number {
        data[offset++] = anchorX;
        data[offset++] = anchorY;
        data[offset++] = u;
        data[offset++] = v;
        data[offset++] = cos;
        data[offset++] = sin;
        data[offset++] = pickingId;
        data[offset++] = ox;
        data[offset++] = oy;
        data[offset++] = color[0];
        data[offset++] = color[1];
        data[offset++] = color[2];
        data[offset++] = color[3];
        data[offset++] = haloWidthPx;
        data[offset++] = haloColor[0];
        data[offset++] = haloColor[1];
        data[offset++] = haloColor[2];
        data[offset++] = haloColor[3];
        return offset;
    }

    private getFaceCache(faceId: string, device: GPUDevice) {
        let cache = this.faceCache.get(faceId);
        if (!cache) {
            const uniformBuffer = createDebugBuffer(device, {
                label: `MsdfTextCompiler.Uniforms.${faceId}`,
                size: 32, // 8 floats
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
            }, `MsdfTextCompiler.Uniforms.${faceId}`);

            cache = {
                uniformBuffer,
                bindGroup: null,
                vertexBuffers: [],
                lastTexture: null,
                frameId: -1,
                frameCursor: 0
            };
            this.faceCache.set(faceId, cache);
        }
        return cache;
    }

    private acquireVertexBuffer(cache: {
        vertexBuffers: GrowableBuffer[];
        frameId: number;
        frameCursor: number;
    }, frameId: number, faceId: string): GrowableBuffer {
        if (cache.frameId !== frameId) {
            cache.frameId = frameId;
            cache.frameCursor = 0;
        }

        if (cache.frameCursor >= cache.vertexBuffers.length) {
            const idx = cache.vertexBuffers.length;
            cache.vertexBuffers.push(
                new GrowableBuffer(GPUBufferUsage.VERTEX, `MsdfTextCompiler.VertexBuffer.${faceId}.${idx}`)
            );
        }

        const buffer = cache.vertexBuffers[cache.frameCursor];
        cache.frameCursor += 1;
        return buffer;
    }
}
