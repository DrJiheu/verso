import type { GPUContextState } from './gpu';
import { getMsaaCount, getAaMode } from './config';
import { PostProcessor } from './postprocess';
import { type Disposable } from './disposable';
import { createDebugBuffer, createDebugTexture } from './gpu_debug';
import { GrowableBuffer } from './buffer_pool';
import {
    type DrawPacket,
    type CompileContext,
    type Compilable,
    type RenderPlan,
    isCompilable,
    createRenderPlan,
    clearRenderPlan,
    addPacketToPlan,
    sortRenderPlan
} from '../renderer/draw_packet';
import { PickingController, type PickResult } from '../renderer/picking';
import { buildRenderSchedule } from '../renderer/render_graph';
import { createLogger } from './log';
import { CANONICAL_RENDER_ARCHITECTURE } from './architecture';

const log = createLogger('Renderer');

export const DirtyLevel = {
    None: 0,
    Style: 1 << 0,  // Uniform updates
    Geometry: 1 << 1, // Buffer updates
    Layout: 1 << 2, // Resize / full transform updates
    All: (1 << 0) | (1 << 1) | (1 << 2)
} as const;

export type DirtyLevel = typeof DirtyLevel[keyof typeof DirtyLevel];

/**
 * Legacy Renderable interface for backwards compatibility.
 * New code should implement Compilable instead.
 */
export interface Renderable extends Disposable {
    id: string;
    parentId?: string;
    name?: string;
    /** Internal renderable that should be hidden from UI/legend/layers. */
    internal?: boolean;
    update?(device: GPUDevice, width: number, height: number, sampleCount: number): void;
    render(pass: GPURenderPassEncoder, width: number, height: number): void;
    getBounds?(): { xmin: number, xmax: number, ymin: number, ymax: number } | null;
}

/** Union type for items that can be in the render list */
export type RenderItem = Renderable | Compilable;

export interface RenderStats {
    frameMs: number;
    compileMs: number;
    encodeMs: number;
    drawCalls: number;
    packetCount: number;
    packetMain: number;
    packetOverlay: number;
    packetPicking: number;
    /** Always 0 in canonical draw-packet architecture; retained for compatibility. */
    legacyItems: number;
}

export class Renderer implements Disposable {
    public device: GPUDevice;
    public context: GPUCanvasContext;
    public format: GPUTextureFormat;
    private alphaMode: GPUCanvasAlphaMode = 'premultiplied';

    private renderList: RenderItem[] = [];
    private dirty = DirtyLevel.All;
    private animationFrameId: number | null = null;
    private onRender?: () => void;

    private msaaTexture: GPUTexture | null = null;
    private intermediateTexture: GPUTexture | null = null;
    private depthTexture: GPUTexture | null = null;
    private lastRequestedMsaa = -1;
    private effectiveSampleCount = 1;
    private supportedSampleCounts: Set<number> = new Set([1]);
    private sampleSupportReady = false;
    private lastMsaaWarning = -1;

    private postProcessor: PostProcessor;
    private pickingController: PickingController;
    private statsListeners: Set<(stats: RenderStats) => void> = new Set();
    private frameCounter = 0;
    private renderPlanScratch: RenderPlan = createRenderPlan();

    /** Enable/disable picking pass for performance */
    public enablePicking = true;
    private disposed = false;

    constructor(state: GPUContextState) {
        this.device = state.device;
        this.context = state.context;
        this.format = state.format;
        this.postProcessor = new PostProcessor(this.device, this.format);
        this.pickingController = new PickingController();
        this.initSampleCounts();
    }

    dispose(): void {
        if (this.disposed) return;
        this.disposed = true;

        if (this.animationFrameId !== null) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }

        this.msaaTexture?.destroy();
        this.msaaTexture = null;

        this.intermediateTexture?.destroy();
        this.intermediateTexture = null;

        this.depthTexture?.destroy();
        this.depthTexture = null;

        this.pickingController.dispose();
        this.statsListeners.clear();

        // device and context are usually managed by the app/initWebGPU, not necessarily destroyed here
        // but internal resources should be.
    }

    isDisposed(): boolean {
        return this.disposed;
    }

    private assertCanonicalRenderList(list: RenderItem[]): asserts list is Compilable[] {
        for (const item of list) {
            if (!isCompilable(item)) {
                const id = (item as { id?: string })?.id ?? 'unknown';
                throw new Error(
                    `Renderer requires canonical "${CANONICAL_RENDER_ARCHITECTURE}" items. `
                    + `Found non-compilable item "${id}".`
                );
            }
        }
    }

    setRenderList(list: RenderItem[]) {
        this.assertCanonicalRenderList(list);
        this.renderList = list;
        this.requestRender();
    }

    requestRender(level: DirtyLevel = DirtyLevel.All) {
        if (this.disposed) return;
        this.dirty |= level;
        if (this.animationFrameId === null) {
            this.animationFrameId = requestAnimationFrame(this.renderLoop.bind(this));
        }
    }

    /**
     * Query what's at the given pixel coordinates.
     * Returns a PickResult with hit info.
     */
    async pick(x: number, y: number): Promise<PickResult> {
        return this.pickingController.pick(this.device, this.device.queue, x, y);
    }

    /**
     * Get the picking controller for advanced usage
     */
    getPickingController(): PickingController {
        return this.pickingController;
    }

    /**
     * Submit DrawPackets to a render pass.
     * Handles scissor, bind groups, vertex buffers, and draw calls.
     */
    private submitPackets(pass: GPURenderPassEncoder, packets: DrawPacket[], w: number, h: number): number {
        let drawCalls = 0;
        for (const packet of packets) {
            // Call prepare hook if present
            if (packet.prepare) {
                packet.prepare(this.device);
            }

            // Set viewport if specified
            if (packet.viewport) {
                pass.setViewport(
                    packet.viewport.x,
                    packet.viewport.y,
                    packet.viewport.w,
                    packet.viewport.h,
                    0, 1
                );
            } else {
                // Reset to full viewport
                pass.setViewport(0, 0, w, h, 0, 1);
            }

            // Set scissor rect if specified
            if (packet.scissor) {
                pass.setScissorRect(
                    packet.scissor.x,
                    packet.scissor.y,
                    packet.scissor.w,
                    packet.scissor.h
                );
            } else {
                // Reset to full viewport
                pass.setScissorRect(0, 0, w, h);
            }

            // Set pipeline
            pass.setPipeline(packet.pipeline);

            // Set bind groups
            for (let i = 0; i < packet.bindGroups.length; i++) {
                pass.setBindGroup(i, packet.bindGroups[i]);
            }

            // Set vertex buffers
            for (const vb of packet.vertexBuffers) {
                pass.setVertexBuffer(vb.slot, vb.buffer, vb.offset ?? 0);
            }

            // Draw
            if (packet.indexBuffer) {
                pass.setIndexBuffer(
                    packet.indexBuffer.buffer,
                    packet.indexBuffer.format,
                    packet.indexBuffer.offset ?? 0
                );
                pass.drawIndexed(
                    packet.indexBuffer.count,
                    packet.instanceCount ?? 1
                );
                drawCalls++;
            } else if (packet.vertexCount !== undefined) {
                pass.draw(packet.vertexCount, packet.instanceCount ?? 1);
                drawCalls++;
            }
        }
        return drawCalls;
    }

    private renderLoop() {
        if (this.disposed) return;
        this.animationFrameId = null;
        if (this.dirty === DirtyLevel.None) return;

        const frameStart = performance.now();

        // Invoke user hook if needed
        if (this.onRender) this.onRender();

        const w = this.context.canvas.width;
        const h = this.context.canvas.height;

        if (w === 0 || h === 0) return;

        const requestedMsaa = getMsaaCount();
        const msaaCount = this.resolveSampleCount(requestedMsaa);
        if (this.sampleSupportReady && requestedMsaa > msaaCount && this.lastMsaaWarning !== requestedMsaa) {
            log.warn(`MSAA ${requestedMsaa}x not supported, falling back to ${msaaCount}x.`);
            this.lastMsaaWarning = requestedMsaa;
        }

        const compileStart = performance.now();
        const frameId = ++this.frameCounter;

        // Create compile context for Compilable items
        const compileCtx: CompileContext = {
            device: this.device,
            format: this.format,
            sampleCount: msaaCount,
            width: w,
            height: h,
            frameId
        };

        const renderPlan = this.renderPlanScratch;
        clearRenderPlan(renderPlan);

        for (const item of this.renderList) {
            if (!isCompilable(item)) {
                const id = (item as { id?: string })?.id ?? 'unknown';
                throw new Error(
                    `Renderer encountered non-compilable item "${id}" after canonical path validation.`
                );
            }
            const packets = item.compile(compileCtx);
            for (const packet of packets) {
                addPacketToPlan(renderPlan, packet);
            }
        }

        // Sort packets by sortKey
        sortRenderPlan(renderPlan);

        const compileMs = performance.now() - compileStart;

        const schedule = buildRenderSchedule(renderPlan, {
            enablePicking: this.enablePicking
        });

        if (!schedule.runMain && !schedule.runOverlay && !schedule.runPicking) {
            this.dirty = DirtyLevel.None;
            return;
        }

        // Manage Textures
        const aaMode = getAaMode(); // 'none' | 'msaa' | 'fxaa'

        // 1. MSAA Texture (Only if msaa mode active)
        if (schedule.needsIntermediate && msaaCount > 1) {
            if (!this.msaaTexture ||
                this.msaaTexture.width !== w ||
                this.msaaTexture.height !== h ||
                this.msaaTexture.sampleCount !== msaaCount
            ) {
                if (this.msaaTexture) this.msaaTexture.destroy();
                this.msaaTexture = createDebugTexture(this.device, {
                    size: [w, h],
                    sampleCount: msaaCount,
                    format: this.format,
                    usage: GPUTextureUsage.RENDER_ATTACHMENT
                }, 'Renderer.MsaaTexture');
            }
        } else {
            if (this.msaaTexture) {
                this.msaaTexture.destroy();
                this.msaaTexture = null;
            }
        }

        // 2. Intermediate Texture (resolve target or render target)
        if (schedule.needsIntermediate) {
            if (!this.intermediateTexture || this.intermediateTexture.width !== w || this.intermediateTexture.height !== h) {
                if (this.intermediateTexture) this.intermediateTexture.destroy();
                this.intermediateTexture = createDebugTexture(this.device, {
                    size: [w, h],
                    format: this.format,
                    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC
                }, 'Renderer.IntermediateTexture');
            }
        } else {
            if (this.intermediateTexture) {
                this.intermediateTexture.destroy();
                this.intermediateTexture = null;
            }
        }

        // 3. Depth Texture (Required for Depth Testing)
        // Must match MSAA count
        if (schedule.needsDepth) {
            if (!this.depthTexture ||
                this.depthTexture.width !== w ||
                this.depthTexture.height !== h ||
                this.depthTexture.sampleCount !== msaaCount) {

                if (this.depthTexture) this.depthTexture.destroy();
                this.depthTexture = createDebugTexture(this.device, {
                    size: [w, h],
                    sampleCount: msaaCount,
                    format: 'depth24plus',
                    usage: GPUTextureUsage.RENDER_ATTACHMENT
                }, 'Renderer.DepthTexture');
            }
        } else if (this.depthTexture) {
            this.depthTexture.destroy();
            this.depthTexture = null;
        }

        const encodeStart = performance.now();

        // --- Pass 1: Render Scene (Main Pass) ---
        const commandEncoder = this.device.createCommandEncoder();
        let drawCalls = 0;

        if (schedule.runMain && this.intermediateTexture) {
            // Setup Color Attachment for Scene
            let colorAttachment: GPURenderPassColorAttachment;

            if (msaaCount > 1 && this.msaaTexture) {
                // Render to MSAA, Resolve to Intermediate
                colorAttachment = {
                    view: this.msaaTexture.createView(),
                    resolveTarget: this.intermediateTexture.createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 0 },
                    loadOp: 'clear',
                    storeOp: 'discard' // Discard MSAA buffer, keep Resolved
                };
            } else {
                // Render directly to Intermediate
                colorAttachment = {
                    view: this.intermediateTexture.createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 0 },
                    loadOp: 'clear',
                    storeOp: 'store'
                };
            }

            const scenePass = commandEncoder.beginRenderPass({
                label: 'ScenePass',
                colorAttachments: [colorAttachment],
                depthStencilAttachment: schedule.needsDepth && this.depthTexture
                    ? {
                        view: this.depthTexture.createView(),
                        depthClearValue: 1.0,
                        depthLoadOp: 'clear',
                        depthStoreOp: 'discard'
                    }
                    : undefined
            });

            // Submit compiled packets in canonical draw-packet order.
            drawCalls += this.submitPackets(scenePass, renderPlan.main, w, h);

            scenePass.end();
        }

        // --- Pass 2: Overlay Pass (if we have overlay packets) ---
        // For now, overlay packets are submitted in a separate pass without depth
        // This will be expanded later for text, tooltips, etc.
        if (schedule.runOverlay && this.intermediateTexture) {
            const overlayPass = commandEncoder.beginRenderPass({
                label: 'OverlayPass',
                colorAttachments: [{
                    view: msaaCount > 1 && this.msaaTexture
                        ? this.msaaTexture.createView()
                        : this.intermediateTexture.createView(),
                    loadOp: 'load', // Don't clear - draw on top
                    storeOp: msaaCount > 1 ? 'discard' : 'store',
                    ...(msaaCount > 1 && { resolveTarget: this.intermediateTexture.createView() })
                }]
                // No depth attachment for overlay
            });

            drawCalls += this.submitPackets(overlayPass, renderPlan.overlay ?? [], w, h);
            overlayPass.end();
        }

        // --- Pass 2b: Picking Pass (if enabled and we have picking packets) ---
        if (schedule.runPicking) {
            const pickingPass = this.pickingController.beginPickingPass(
                this.device,
                commandEncoder,
                w,
                h
            );
            if (pickingPass) {
                drawCalls += this.submitPackets(pickingPass, renderPlan.picking ?? [], w, h);
                pickingPass.end();
            }
        }

        // --- Pass 3: Post Process (Blit to Screen) ---
        if (schedule.runPost && this.intermediateTexture) {
            const screenView = this.context.getCurrentTexture().createView({ label: 'ScreenView' });
            const ppPass = commandEncoder.beginRenderPass({
                label: 'PostProcessPass',
                colorAttachments: [{
                    view: screenView,
                    loadOp: 'clear',
                    clearValue: { r: 0, g: 0, b: 0, a: 0 }, // Fallback clear
                    storeOp: 'store'
                }]
            });

            // Determine PP Mode
            // If aaMode is 'fxaa', use 'fxaa'. Else 'blit'.
            const ppMode = (aaMode === 'fxaa' || aaMode === 'combined')
                ? 'fxaa'
                : (aaMode === 'smaa' ? 'smaa' : 'blit');
            this.postProcessor.render(ppPass, this.intermediateTexture.createView(), ppMode);

            ppPass.end();
        }

        this.device.queue.submit([commandEncoder.finish()]);
        GrowableBuffer.flush(this.device);
        this.dirty = DirtyLevel.None;

        const encodeMs = performance.now() - encodeStart;
        const frameMs = performance.now() - frameStart;
        const packetMain = renderPlan.main.length;
        const packetOverlay = renderPlan.overlay.length;
        const packetPicking = renderPlan.picking ? renderPlan.picking.length : 0;
        const packetCount = packetMain + packetOverlay + packetPicking;
        const legacyItemsCount = 0;

        const stats: RenderStats = {
            frameMs,
            compileMs,
            encodeMs,
            drawCalls,
            packetCount,
            packetMain,
            packetOverlay,
            packetPicking,
            legacyItems: legacyItemsCount
        };

        if (this.statsListeners.size > 0) {
            for (const listener of this.statsListeners) {
                listener(stats);
            }
        }
    }

    private resolveSampleCount(requested: number): number {
        if (requested <= 1) {
            this.lastRequestedMsaa = requested;
            this.effectiveSampleCount = 1;
            return 1;
        }

        if (!this.sampleSupportReady) {
            return 1;
        }

        if (this.lastRequestedMsaa === requested) {
            return this.effectiveSampleCount;
        }

        const candidates = [8, 4, 2, 1];
        let chosen = 1;
        for (const count of candidates) {
            if (count <= requested && this.supportedSampleCounts.has(count)) {
                chosen = count;
                break;
            }
        }

        this.effectiveSampleCount = chosen;
        this.lastRequestedMsaa = requested;
        return chosen;
    }

    private async initSampleCounts(): Promise<void> {
        const supported = new Set<number>([1]);
        const format = this.format;

        const testCount = async (count: number) => {
            this.device.pushErrorScope('validation');
            let colorTex: GPUTexture | null = null;
            let depthTex: GPUTexture | null = null;
            try {
                colorTex = createDebugTexture(this.device, {
                    size: [1, 1],
                    sampleCount: count,
                    format,
                    usage: GPUTextureUsage.RENDER_ATTACHMENT
                }, 'Renderer.MsaaProbeColor');
                colorTex.createView();

                depthTex = createDebugTexture(this.device, {
                    size: [1, 1],
                    sampleCount: count,
                    format: 'depth24plus',
                    usage: GPUTextureUsage.RENDER_ATTACHMENT
                }, 'Renderer.MsaaProbeDepth');
                depthTex.createView();
            } catch {
                // ignore, validation handled by error scope
            } finally {
                colorTex?.destroy();
                depthTex?.destroy();
            }
            const err = await this.device.popErrorScope();
            return !err;
        };

        for (const count of [8, 4, 2]) {
            if (await testCount(count)) supported.add(count);
        }

        this.supportedSampleCounts = supported;
        this.sampleSupportReady = true;
        this.requestRender();
    }

    setOnRender(fn: () => void) {
        this.onRender = fn;
    }

    addStatsListener(fn: (stats: RenderStats) => void): () => void {
        this.statsListeners.add(fn);
        return () => this.statsListeners.delete(fn);
    }

    reconfigureCanvas(): void {
        this.context.configure({
            device: this.device,
            format: this.format,
            alphaMode: this.alphaMode
        });
    }

    async captureFrame(options?: { unpremultiply?: boolean }): Promise<ImageData | null> {
        this.dirty |= DirtyLevel.All;
        this.renderLoop();
        if (!this.intermediateTexture) return null;

        const width = this.context.canvas.width;
        const height = this.context.canvas.height;
        if (width === 0 || height === 0) return null;

        const bytesPerPixel = 4;
        const bytesPerRow = Math.ceil((width * bytesPerPixel) / 256) * 256;
        const bufferSize = bytesPerRow * height;

        const readback = createDebugBuffer(this.device, {
            label: 'Renderer.ReadbackBuffer',
            size: bufferSize,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
        }, 'Renderer.ReadbackBuffer');

        const encoder = this.device.createCommandEncoder();
        encoder.copyTextureToBuffer(
            { texture: this.intermediateTexture },
            { buffer: readback, bytesPerRow, rowsPerImage: height },
            { width, height, depthOrArrayLayers: 1 }
        );
        this.device.queue.submit([encoder.finish()]);
        GrowableBuffer.flush(this.device);
        try {
            await this.device.queue.onSubmittedWorkDone();
        } catch {
            // Continue even if queue reports error
        }

        await readback.mapAsync(GPUMapMode.READ);
        const mapped = new Uint8Array(readback.getMappedRange());
        const out = new Uint8ClampedArray(width * height * 4);

        const isBGRA = this.format.startsWith('bgra');
        const unpremultiply = options?.unpremultiply !== false;
        for (let y = 0; y < height; y++) {
            const srcRow = y * bytesPerRow;
            const dstRow = y * width * 4;
            for (let x = 0; x < width; x++) {
                const srcIndex = srcRow + x * 4;
                const dstIndex = dstRow + x * 4;
                let r = isBGRA ? mapped[srcIndex + 2] : mapped[srcIndex + 0];
                let g = mapped[srcIndex + 1];
                let b = isBGRA ? mapped[srcIndex + 0] : mapped[srcIndex + 2];
                const a = mapped[srcIndex + 3];

                if (unpremultiply && a > 0 && a < 255) {
                    const invA = 255 / a;
                    r = Math.min(255, Math.round(r * invA));
                    g = Math.min(255, Math.round(g * invA));
                    b = Math.min(255, Math.round(b * invA));
                }

                out[dstIndex] = r;
                out[dstIndex + 1] = g;
                out[dstIndex + 2] = b;
                out[dstIndex + 3] = a;
            }
        }

        readback.unmap();
        readback.destroy();

        return new ImageData(out, width, height);
    }
}

// Re-export DrawPacket types for convenience
export type { DrawPacket, CompileContext, Compilable, RenderPlan };
export { isCompilable, createRenderPlan, clearRenderPlan, addPacketToPlan, sortRenderPlan };
