/**
 * LinesCompiler - Compiles LinesModel into DrawPackets
 * 
 * This compiler handles:
 * - GPU pipeline creation and caching
 * - Vertex buffer management for line segments
 * - Style uniform updates
 * - DrawPacket generation
 * 
 * The compiler maintains a cache keyed by model.id to reuse GPU resources.
 */

import { type DrawPacket } from '../../renderer/draw_packet';
import { type PlotCompiler, type PlotCompileContext } from '../../scene/scene_compiler';
import { type LinesModel, type LinesOpts } from '../models/plot_model';
import { AxisModel, transformValue } from '../../scene/axis_model';
import { mat4Ortho } from '../../math/mat4';
import { GlobalIdAllocator } from '../../renderer/picking';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../../core/gpu_debug';
import { getOrCreateBindGroupLayout, getOrCreateRenderPipeline } from '../../core/gpu_cache';
import { assertUniformByteSize } from '../../core/uniform_layout';

// === WGSL Shader ===

const WGSL_THICK = `
struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;

struct Scale {
    x_type: f32,
    y_type: f32,
    x_thresh: f32,
    y_thresh: f32,
}
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct Style {
    color: vec4<f32>,
    width: f32,
    soft_aa: f32,
    depth: f32,
    _pad: f32,
}
@group(1) @binding(0) var<uniform> u_style : Style;

struct Screen {
    width: f32,
    height: f32,
}
@group(1) @binding(1) var<uniform> u_screen : Screen;

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) perpDist: f32,
}

fn transform_val(v: f32, t: f32, thresh: f32) -> f32 {
    if (t > 0.5 && t < 1.5) { return log(max(v, 1e-10)); }
    if (t > 1.5) { return sign(v) * log(1.0 + abs(v) / thresh); }
    return v;
}

@vertex
fn vs_main(
    @builtin(vertex_index) v_idx : u32,
    @location(0) start : vec2<f32>,
    @location(1) end : vec2<f32>
) -> VertexOutput {
    var out: VertexOutput;
    
    let feather = select(0.0, 1.0, u_style.soft_aa > 0.5);
    let halfWidth = u_style.width * 0.5 + feather;
    
    var offsets = array<vec2<f32>, 6>(
        vec2<f32>(0.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(0.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
    );
    let off = offsets[v_idx];
    
    let tx0 = transform_val(start.x, u_scales.x_type, u_scales.x_thresh);
    let ty0 = transform_val(start.y, u_scales.y_type, u_scales.y_thresh);
    let tx1 = transform_val(end.x, u_scales.x_type, u_scales.x_thresh);
    let ty1 = transform_val(end.y, u_scales.y_type, u_scales.y_thresh);
    
    let p0 = u_transform.mvp * vec4<f32>(tx0, ty0, 0.0, 1.0);
    let p1 = u_transform.mvp * vec4<f32>(tx1, ty1, 0.0, 1.0);
    
    let s0 = vec2<f32>(p0.x / p0.w, p0.y / p0.w) * vec2<f32>(u_screen.width, u_screen.height) * 0.5;
    let s1 = vec2<f32>(p1.x / p1.w, p1.y / p1.w) * vec2<f32>(u_screen.width, u_screen.height) * 0.5;
    
    let dir = normalize(s1 - s0);
    let normal = vec2<f32>(-dir.y, dir.x);
    
    let extend = halfWidth;
    let s0_ext = s0 - dir * extend;
    let s1_ext = s1 + dir * extend;
    
    let p_screen = mix(s0_ext, s1_ext, off.x) + normal * off.y * halfWidth;
    let p_clip_xy = p_screen / (vec2<f32>(u_screen.width, u_screen.height) * 0.5);
    let w = mix(p0.w, p1.w, off.x);
    
    out.position = vec4<f32>(p_clip_xy * w, u_style.depth * w, w);
    out.perpDist = off.y * halfWidth;
    return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let halfLineWidth = u_style.width * 0.5;
    let dist = abs(in.perpDist);
    
    var alpha = 1.0;
    if (u_style.soft_aa > 0.5) {
        // Analytic AA using fwidth for DPI-independent feathering
        let aa = max(fwidth(dist), 0.5);
        alpha = 1.0 - smoothstep(halfLineWidth - aa, halfLineWidth + aa, dist);
    }
    
    if (alpha <= 0.0) { discard; }
    let outAlpha = u_style.color.a * alpha;
    return vec4<f32>(u_style.color.rgb * outAlpha, outAlpha);
}
`;

// === Picking Shader ===
// Simpler shader that outputs object/instance ID for picking

const WGSL_PICKING = `
struct Transform {
    mvp: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> u_transform : Transform;

struct Scale {
    x_type: f32,
    y_type: f32,
    x_thresh: f32,
    y_thresh: f32,
}
@group(0) @binding(1) var<uniform> u_scales : Scale;

struct PickingInfo {
    objectId: u32,
    screenWidth: f32,
    screenHeight: f32,
    lineWidth: f32,
}
@group(1) @binding(0) var<uniform> u_picking : PickingInfo;

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) @interpolate(flat) instanceId: u32,
}

fn transform_val(v: f32, t: f32, thresh: f32) -> f32 {
    if (t > 0.5 && t < 1.5) { return log(max(v, 1e-10)); }
    if (t > 1.5) { return sign(v) * log(1.0 + abs(v) / thresh); }
    return v;
}

@vertex
fn vs_picking(
    @builtin(vertex_index) v_idx : u32,
    @builtin(instance_index) inst_idx: u32,
    @location(0) start : vec2<f32>,
    @location(1) end : vec2<f32>
) -> VertexOutput {
    var out: VertexOutput;
    
    // Expand line width for easier picking
    let halfWidth = u_picking.lineWidth * 0.5 + 2.0;
    
    var offsets = array<vec2<f32>, 6>(
        vec2<f32>(0.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(0.0, 1.0),
        vec2<f32>(0.0, 1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0, 1.0)
    );
    let off = offsets[v_idx];
    
    let tx0 = transform_val(start.x, u_scales.x_type, u_scales.x_thresh);
    let ty0 = transform_val(start.y, u_scales.y_type, u_scales.y_thresh);
    let tx1 = transform_val(end.x, u_scales.x_type, u_scales.x_thresh);
    let ty1 = transform_val(end.y, u_scales.y_type, u_scales.y_thresh);
    
    let p0 = u_transform.mvp * vec4<f32>(tx0, ty0, 0.0, 1.0);
    let p1 = u_transform.mvp * vec4<f32>(tx1, ty1, 0.0, 1.0);
    
    let s0 = vec2<f32>(p0.x / p0.w, p0.y / p0.w) * vec2<f32>(u_picking.screenWidth, u_picking.screenHeight) * 0.5;
    let s1 = vec2<f32>(p1.x / p1.w, p1.y / p1.w) * vec2<f32>(u_picking.screenWidth, u_picking.screenHeight) * 0.5;
    
    let dir = normalize(s1 - s0);
    let normal = vec2<f32>(-dir.y, dir.x);
    
    let extend = halfWidth;
    let s0_ext = s0 - dir * extend;
    let s1_ext = s1 + dir * extend;
    
    let p_screen = mix(s0_ext, s1_ext, off.x) + normal * off.y * halfWidth;
    let p_clip_xy = p_screen / (vec2<f32>(u_picking.screenWidth, u_picking.screenHeight) * 0.5);
    let w = mix(p0.w, p1.w, off.x);
    
    out.position = vec4<f32>(p_clip_xy * w, 0.5 * w, w);
    out.instanceId = inst_idx;
    return out;
}

@fragment
fn fs_picking(in: VertexOutput) -> @location(0) u32 {
    // Encode object ID (12 bits) + instance ID (20 bits)
    return (u_picking.objectId << 20u) | (in.instanceId & 0xFFFFFu);
}
`;

// === Cache Entry ===

interface LinesCacheEntry {
    pipeline: GPURenderPipeline;
    pickingPipeline: GPURenderPipeline | null;
    vertexBuffer: GPUBuffer | null;
    styleBuffer: GPUBuffer;
    screenBuffer: GPUBuffer;
    styleBindGroup: GPUBindGroup;
    pickingBuffer: GPUBuffer;
    pickingBindGroup: GPUBindGroup | null;
    transformBuffer: GPUBuffer;
    scaleBuffer: GPUBuffer;
    transformBindGroup: GPUBindGroup;
    bindGroupLayout: GPUBindGroupLayout;
    styleLayout: GPUBindGroupLayout;
    pickingLayout: GPUBindGroupLayout;
    instanceCount: number;
    dataVersion: number;
    sampleCount: number;
    objectId: number;
}

// === LinesCompiler Class ===

export class LinesCompiler implements PlotCompiler {
    readonly kind = 'lines';

    private cache = new Map<string, LinesCacheEntry>();
    private shaderModule: GPUShaderModule | null = null;
    private pickingShaderModule: GPUShaderModule | null = null;
    private lastDevice: GPUDevice | null = null;

    compile(model: LinesModel, ctx: PlotCompileContext): DrawPacket[] {
        const opts = model.opts.get();

        // Skip invisible
        if (!model.visible.get()) return [];

        const data = model.data.get();
        if (!data.x || !data.y || data.x.length < 2) return [];

        // Get or create cache entry
        let entry = this.cache.get(model.id);
        const needsRebuild = !entry ||
            entry.sampleCount !== ctx.sampleCount ||
            this.lastDevice !== ctx.device;

        if (needsRebuild) {
            entry = this.createResources(model, ctx);
            this.cache.set(model.id, entry);
        }

        // Entry is guaranteed to exist at this point
        const cacheEntry = entry!;

        // Update data if changed
        const dataVersion = this.computeDataVersion(data);
        if (cacheEntry.dataVersion !== dataVersion) {
            this.updateVertexBuffer(cacheEntry, data, ctx.device);
            cacheEntry.dataVersion = dataVersion;
        }

        // Update style uniforms
        this.updateStyleBuffer(cacheEntry, opts, ctx);

        // Update transform if we have axis model
        if (ctx.axisModel) {
            this.updateTransformBuffer(cacheEntry, ctx.axisModel, model, ctx.device);
        }

        // Build main DrawPacket
        const packet: DrawPacket = {
            pass: 'main',
            sortKey: ctx.baseZIndex,
            scissor: ctx.scissor,
            pipeline: cacheEntry.pipeline,
            bindGroups: [cacheEntry.transformBindGroup, cacheEntry.styleBindGroup],
            vertexBuffers: [{ slot: 0, buffer: cacheEntry.vertexBuffer! }],
            vertexCount: 6,
            instanceCount: cacheEntry.instanceCount
        };

        const packets: DrawPacket[] = [packet];

        // Build picking DrawPacket if picking pipeline exists
        if (cacheEntry.pickingPipeline && cacheEntry.pickingBindGroup) {
            // Update picking buffer
            this.updatePickingBuffer(cacheEntry, opts, ctx);

            const pickingPacket: DrawPacket = {
                pass: 'picking',
                sortKey: ctx.baseZIndex,
                scissor: ctx.scissor,
                pipeline: cacheEntry.pickingPipeline,
                bindGroups: [cacheEntry.transformBindGroup, cacheEntry.pickingBindGroup],
                vertexBuffers: [{ slot: 0, buffer: cacheEntry.vertexBuffer! }],
                vertexCount: 6,
                instanceCount: cacheEntry.instanceCount
            };
            packets.push(pickingPacket);
        }

        return packets;
    }

    private createResources(model: LinesModel, ctx: PlotCompileContext): LinesCacheEntry {
        const device = ctx.device;
        this.lastDevice = device;

        // Create shader module if needed
        const shaderModule = this.shaderModule ?? device.createShaderModule({ code: WGSL_THICK });
        this.shaderModule = shaderModule;

        // Create bind group layouts
        const transformLayoutDesc: GPUBindGroupLayoutDescriptor = {
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }
            ]
        };
        const bindGroupLayout = getOrCreateBindGroupLayout(
            device,
            'Lines.TransformLayout',
            JSON.stringify(transformLayoutDesc),
            () => createDebugBindGroupLayout(device, {
                label: 'LinesCompiler.Transform',
                ...transformLayoutDesc
            }, 'LinesCompiler.Transform')
        );

        const styleLayoutDesc: GPUBindGroupLayoutDescriptor = {
            entries: [
                { binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }
            ]
        };
        const styleLayout = getOrCreateBindGroupLayout(
            device,
            'Lines.StyleLayout',
            JSON.stringify(styleLayoutDesc),
            () => createDebugBindGroupLayout(device, {
                label: 'LinesCompiler.Style',
                ...styleLayoutDesc
            }, 'LinesCompiler.Style')
        );

        const pipelineKey = `Lines.Pipeline|${ctx.format}|${ctx.sampleCount}`;
        const pipeline = getOrCreateRenderPipeline(device, pipelineKey, 'lines-v1', () => createDebugRenderPipeline(device, {
            label: 'LinesCompiler.Pipeline',
            layout: device.createPipelineLayout({
                bindGroupLayouts: [bindGroupLayout, styleLayout]
            }),
            vertex: {
                module: shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 16,
                    stepMode: 'instance',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32x2' }
                    ]
                }]
            },
            fragment: {
                module: shaderModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: ctx.format,
                    blend: {
                        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                        alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                    }
                }]
            },
            primitive: { topology: 'triangle-list' },
            depthStencil: {
                depthWriteEnabled: false,
                depthCompare: 'always',
                format: 'depth24plus'
            },
            multisample: { count: ctx.sampleCount }
        }, 'LinesCompiler.Pipeline'));

        // Create buffers
        const transformBuffer = createDebugBuffer(device, {
            label: `LinesCompiler.TransformBuffer.${model.id}`,
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `LinesCompiler.TransformBuffer.${model.id}`);
        assertUniformByteSize('Lines.Transform', 16, 64);

        const scaleBuffer = createDebugBuffer(device, {
            label: `LinesCompiler.ScaleBuffer.${model.id}`,
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `LinesCompiler.ScaleBuffer.${model.id}`);
        assertUniformByteSize('Lines.Scale', 4, 16);

        const styleBuffer = createDebugBuffer(device, {
            label: `LinesCompiler.StyleBuffer.${model.id}`,
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `LinesCompiler.StyleBuffer.${model.id}`);
        assertUniformByteSize('Lines.Style', 8, 64);

        const screenBuffer = createDebugBuffer(device, {
            label: `LinesCompiler.ScreenBuffer.${model.id}`,
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `LinesCompiler.ScreenBuffer.${model.id}`);
        assertUniformByteSize('Lines.Screen', 2, 16);

        // Create bind groups
        const transformBindGroup = createDebugBindGroup(device, {
            label: `LinesCompiler.TransformBindGroup.${model.id}`,
            layout: bindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: transformBuffer } },
                { binding: 1, resource: { buffer: scaleBuffer } }
            ]
        }, `LinesCompiler.TransformBindGroup.${model.id}`);

        const styleBindGroup = createDebugBindGroup(device, {
            label: `LinesCompiler.StyleBindGroup.${model.id}`,
            layout: styleLayout,
            entries: [
                { binding: 0, resource: { buffer: styleBuffer } },
                { binding: 1, resource: { buffer: screenBuffer } }
            ]
        }, `LinesCompiler.StyleBindGroup.${model.id}`);

        // === Create Picking Resources ===
        // Create picking shader module if needed
        const pickingShaderModule = this.pickingShaderModule ?? device.createShaderModule({
            label: 'LinesCompiler.PickingShader',
            code: WGSL_PICKING
        });
        this.pickingShaderModule = pickingShaderModule;

        // Picking layout
        const pickingLayoutDesc: GPUBindGroupLayoutDescriptor = {
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }
            ]
        };
        const pickingLayout = getOrCreateBindGroupLayout(
            device,
            'Lines.PickingLayout',
            JSON.stringify(pickingLayoutDesc),
            () => createDebugBindGroupLayout(device, {
                label: 'LinesCompiler.Picking',
                ...pickingLayoutDesc
            }, 'LinesCompiler.Picking')
        );

        // Picking buffer: objectId (u32), screenWidth (f32), screenHeight (f32), lineWidth (f32)
        const pickingBuffer = createDebugBuffer(device, {
            label: `LinesCompiler.PickingBuffer.${model.id}`,
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `LinesCompiler.PickingBuffer.${model.id}`);
        assertUniformByteSize('Lines.Picking', 4, 16);

        // Assign unique object ID
        const objectId = GlobalIdAllocator.allocate(model.id, model);

        const pickingPipelineKey = 'Lines.PickingPipeline';
        const pickingPipeline = getOrCreateRenderPipeline(device, pickingPipelineKey, 'lines-picking-v1', () => createDebugRenderPipeline(device, {
            label: 'LinesCompiler.PickingPipeline',
            layout: device.createPipelineLayout({
                bindGroupLayouts: [bindGroupLayout, pickingLayout]
            }),
            vertex: {
                module: pickingShaderModule,
                entryPoint: 'vs_picking',
                buffers: [{
                    arrayStride: 16,
                    stepMode: 'instance',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32x2' }
                    ]
                }]
            },
            fragment: {
                module: pickingShaderModule,
                entryPoint: 'fs_picking',
                targets: [{ format: 'r32uint' }]  // Picking texture format
            },
            primitive: { topology: 'triangle-list' },
            depthStencil: {
                depthWriteEnabled: true,
                depthCompare: 'less',
                format: 'depth24plus'
            }
            // No multisample for picking - we need exact pixel values
        }, 'LinesCompiler.PickingPipeline'));

        // Picking bind group
        const pickingBindGroup = createDebugBindGroup(device, {
            label: `LinesCompiler.PickingBindGroup.${model.id}`,
            layout: pickingLayout,
            entries: [
                { binding: 0, resource: { buffer: pickingBuffer } }
            ]
        }, `LinesCompiler.PickingBindGroup.${model.id}`);

        return {
            pipeline,
            pickingPipeline,
            vertexBuffer: null,
            styleBuffer,
            screenBuffer,
            styleBindGroup,
            pickingBuffer,
            pickingBindGroup,
            transformBuffer,
            scaleBuffer,
            transformBindGroup,
            bindGroupLayout,
            styleLayout,
            pickingLayout,
            instanceCount: 0,
            dataVersion: -1,
            sampleCount: ctx.sampleCount,
            objectId
        };
    }

    private updateVertexBuffer(entry: LinesCacheEntry, data: { x: Float32Array; y: Float32Array }, device: GPUDevice): void {
        const len = Math.min(data.x.length, data.y.length);
        if (len < 2) {
            entry.instanceCount = 0;
            return;
        }

        // Build segment buffer: [x0, y0, x1, y1] per segment
        const count = len - 1;
        const bufferData = new Float32Array(count * 4);
        let ptr = 0;

        for (let i = 0; i < count; i++) {
            bufferData[ptr++] = data.x[i];
            bufferData[ptr++] = data.y[i];
            bufferData[ptr++] = data.x[i + 1];
            bufferData[ptr++] = data.y[i + 1];
        }

        // Destroy old buffer
        if (entry.vertexBuffer) {
            entry.vertexBuffer.destroy();
        }

        // Create new buffer
        entry.vertexBuffer = createDebugBuffer(device, {
            label: `LinesCompiler.VertexBuffer.${entry.objectId}`,
            size: bufferData.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            mappedAtCreation: true
        }, `LinesCompiler.VertexBuffer.${entry.objectId}`);
        new Float32Array(entry.vertexBuffer.getMappedRange()).set(bufferData);
        entry.vertexBuffer.unmap();

        entry.instanceCount = count;
    }

    private updateStyleBuffer(entry: LinesCacheEntry, opts: LinesOpts, ctx: PlotCompileContext): void {
        const baseColor = opts.color ?? [0, 0, 1, 1];
        const opacity = opts.opacity ?? 1.0;
        const color = [
            baseColor[0] ?? 0,
            baseColor[1] ?? 0,
            baseColor[2] ?? 0,
            (baseColor[3] ?? 1) * opacity
        ];
        const width = opts.width ?? 1.0;
        let softAA = 1.0;
        if (opts.softAA === false) softAA = 0.0;

        const styleData = new Float32Array(16);
        styleData.set(color, 0);
        styleData[4] = width;
        styleData[5] = softAA;
        styleData[6] = ctx.baseZIndex;

        ctx.device.queue.writeBuffer(entry.styleBuffer, 0, styleData);

        // Update screen size
        const screenData = new Float32Array([ctx.width, ctx.height]);
        ctx.device.queue.writeBuffer(entry.screenBuffer, 0, screenData);
    }

    private updatePickingBuffer(entry: LinesCacheEntry, opts: LinesOpts, ctx: PlotCompileContext): void {
        // PickingInfo: objectId (u32), screenWidth (f32), screenHeight (f32), lineWidth (f32)
        const buffer = new ArrayBuffer(16);
        const view = new DataView(buffer);
        view.setUint32(0, entry.objectId, true);  // objectId
        view.setFloat32(4, ctx.width, true);       // screenWidth
        view.setFloat32(8, ctx.height, true);      // screenHeight
        view.setFloat32(12, opts.width ?? 1.0, true); // lineWidth
        ctx.device.queue.writeBuffer(entry.pickingBuffer, 0, buffer);
    }

    private updateTransformBuffer(entry: LinesCacheEntry, axisModel: AxisModel, model: LinesModel, device: GPUDevice): void {
        const limits = axisModel.getCurrentLimits();
        const scaling = axisModel.getScaling();

        // Use secondary limits if bound to secondary axis
        const xAxis = model.xAxis ?? 'primary';
        const yAxis = model.yAxis ?? 'primary';

        let xmin = limits.xmin, xmax = limits.xmax, ymin = limits.ymin, ymax = limits.ymax;
        let xScale = scaling.xScale, yScale = scaling.yScale;
        let xThresh = scaling.xLinearThresh, yThresh = scaling.yLinearThresh;

        if (xAxis === 'secondary' || yAxis === 'secondary') {
            const secLimits = axisModel.getSecondaryLimits();
            if (xAxis === 'secondary') {
                xmin = secLimits.xmin;
                xmax = secLimits.xmax;
                xScale = axisModel.secondaryX.scale;
                xThresh = axisModel.secondaryX.linearThresh;
            }
            if (yAxis === 'secondary') {
                ymin = secLimits.ymin;
                ymax = secLimits.ymax;
                yScale = axisModel.secondaryY.scale;
                yThresh = axisModel.secondaryY.linearThresh;
            }
        }

        // Transform limits
        const t_xmin = transformValue(xmin, xScale, xThresh);
        const t_xmax = transformValue(xmax, xScale, xThresh);
        const t_ymin = transformValue(ymin, yScale, yThresh);
        const t_ymax = transformValue(ymax, yScale, yThresh);

        const mvp = mat4Ortho(t_xmin, t_xmax, t_ymin, t_ymax, -1, 1);
        device.queue.writeBuffer(entry.transformBuffer, 0, new Float32Array(mvp));

        // Scale uniforms
        const scaleTypeToId = (t: string) => t === 'log' ? 1 : (t === 'symlog' ? 2 : 0);
        const scaleData = new Float32Array([
            scaleTypeToId(xScale),
            scaleTypeToId(yScale),
            xThresh,
            yThresh
        ]);
        device.queue.writeBuffer(entry.scaleBuffer, 0, scaleData);
    }

    private computeDataVersion(data: { x: Float32Array; y: Float32Array }): number {
        // Simple hash based on length and first/last values
        return data.x.length * 1000000 +
            (data.x[0] || 0) * 1000 +
            (data.y[data.y.length - 1] || 0);
    }

    invalidate(modelId: string): void {
        const entry = this.cache.get(modelId);
        if (entry) {
            entry.dataVersion = -1;
        }
    }

    dispose(): void {
        for (const entry of this.cache.values()) {
            if (entry.vertexBuffer) entry.vertexBuffer.destroy();
            entry.styleBuffer.destroy();
            entry.screenBuffer.destroy();
            entry.transformBuffer.destroy();
            entry.scaleBuffer.destroy();
        }
        this.cache.clear();
        this.shaderModule = null;
    }
}

// === Factory ===

export function createLinesCompiler(): LinesCompiler {
    return new LinesCompiler();
}
