/**
 * ScatterCompiler - Compiles ScatterModel into DrawPackets
 * 
 * This compiler handles:
 * - GPU pipeline creation and caching
 * - Vertex buffer management for scatter points
 * - Per-point size and color support
 * - DrawPacket generation
 */

import { type DrawPacket } from '../../renderer/draw_packet';
import { type PlotCompiler, type PlotCompileContext } from '../../scene/scene_compiler';
import { type ScatterModel, type ScatterOpts } from '../models/plot_model';
import { AxisModel, transformValue } from '../../scene/axis_model';
import { mat4Ortho } from '../../math/mat4';
import { GlobalIdAllocator } from '../../renderer/picking';
import { createDebugBindGroup, createDebugBindGroupLayout, createDebugBuffer, createDebugRenderPipeline } from '../../core/gpu_debug';
import { getOrCreateBindGroupLayout, getOrCreateRenderPipeline } from '../../core/gpu_cache';
import { assertUniformByteSize } from '../../core/uniform_layout';

// === WGSL Shader ===

const WGSL = `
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
    size: f32,
    shape: f32,
    soft_aa: f32,
    depth: f32,
    opacity: f32,
    stroke_width: f32,
    _pad1: f32,
    _pad2: f32,
    stroke_color: vec4<f32>,
}
@group(1) @binding(0) var<uniform> u_style : Style;

struct Screen {
    width: f32,
    height: f32,
}
@group(1) @binding(1) var<uniform> u_screen : Screen;

fn transform_val(v: f32, scaleType: f32, thresh: f32) -> f32 {
    if (scaleType > 0.5 && scaleType < 1.5) { return log(max(v, 1e-10)); }
    if (scaleType > 1.5) { return sign(v) * log(1.0 + abs(v) / thresh); }
    return v;
}

struct VertexOutput {
    @builtin(position) Position : vec4<f32>,
    @location(0) uv : vec2<f32>,
    @location(1) v_color : vec4<f32>,
    @location(2) v_radius : f32,
}

@vertex
fn vs_main(
    @builtin(vertex_index) v_index : u32,
    @location(0) instance_pos : vec2<f32>,
    @location(1) instance_size : f32,
    @location(2) instance_color : vec4<f32>
) -> VertexOutput {
    var output : VertexOutput;
    
    var quad = array<vec2<f32>, 6>(
        vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0,  1.0),
        vec2<f32>(-1.0,  1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0,  1.0)
    );
    let curr = quad[v_index];
    output.uv = curr;
    
    let tx = transform_val(instance_pos.x, u_scales.x_type, u_scales.x_thresh);
    let ty = transform_val(instance_pos.y, u_scales.y_type, u_scales.y_thresh);
    
    let center = u_transform.mvp * vec4<f32>(tx, ty, 0.0, 1.0);
    
    let offset_x = curr.x * instance_size * u_style.size * 2.0 / u_screen.width;
    let offset_y = curr.y * instance_size * u_style.size * 2.0 / u_screen.height;
    
    var final_pos = center + vec4<f32>(offset_x, offset_y, 0.0, 0.0);
    final_pos.z = u_style.depth * final_pos.w;
    output.Position = final_pos;
    
    output.v_color = instance_color;
    output.v_radius = instance_size * u_style.size * 0.5;
    
    return output;
}

@fragment
fn fs_main(@location(0) uv : vec2<f32>, @location(1) v_color : vec4<f32>, @location(2) v_radius : f32) -> @location(0) vec4<f32> {
    var dist = 0.0;
    
    if (u_style.shape < 0.5) {
        dist = length(uv);
    } else if (u_style.shape < 1.5) {
        dist = max(abs(uv.x), abs(uv.y));
    } else {
        dist = max(-2.0 * uv.y, abs(uv.x) * 1.73205 + uv.y);
    }

    let delta = fwidth(dist);
    let alpha_edge = 1.0 - smoothstep(1.0 - delta, 1.0 + delta, dist);
    if (alpha_edge <= 0.0) { discard; }
    
    let outAlpha = v_color.a * alpha_edge * u_style.opacity;
    return vec4<f32>(v_color.rgb * outAlpha, outAlpha);
}
`;

// === Picking Shader ===
// Simpler shader that outputs object/instance ID for per-point picking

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
    pointSize: f32,
}
@group(1) @binding(0) var<uniform> u_picking : PickingInfo;

fn transform_val(v: f32, scaleType: f32, thresh: f32) -> f32 {
    if (scaleType > 0.5 && scaleType < 1.5) { return log(max(v, 1e-10)); }
    if (scaleType > 1.5) { return sign(v) * log(1.0 + abs(v) / thresh); }
    return v;
}

struct VertexOutput {
    @builtin(position) Position : vec4<f32>,
    @location(0) uv : vec2<f32>,
    @location(1) @interpolate(flat) instanceId : u32,
}

@vertex
fn vs_picking(
    @builtin(vertex_index) v_index : u32,
    @builtin(instance_index) inst_idx : u32,
    @location(0) instance_pos : vec2<f32>,
    @location(1) instance_size : f32,
    @location(2) instance_color : vec4<f32>
) -> VertexOutput {
    var output : VertexOutput;
    
    var quad = array<vec2<f32>, 6>(
        vec2<f32>(-1.0, -1.0), vec2<f32>(1.0, -1.0), vec2<f32>(-1.0,  1.0),
        vec2<f32>(-1.0,  1.0), vec2<f32>(1.0, -1.0), vec2<f32>(1.0,  1.0)
    );
    let curr = quad[v_index];
    output.uv = curr;
    
    let tx = transform_val(instance_pos.x, u_scales.x_type, u_scales.x_thresh);
    let ty = transform_val(instance_pos.y, u_scales.y_type, u_scales.y_thresh);
    
    let center = u_transform.mvp * vec4<f32>(tx, ty, 0.0, 1.0);
    
    // Slightly larger for easier picking
    let size = instance_size * u_picking.pointSize + 2.0;
    let offset_x = curr.x * size * 2.0 / u_picking.screenWidth;
    let offset_y = curr.y * size * 2.0 / u_picking.screenHeight;
    
    var final_pos = center + vec4<f32>(offset_x, offset_y, 0.0, 0.0);
    final_pos.z = 0.5 * final_pos.w;
    output.Position = final_pos;
    
    // Suppress unused variable warning by using instance_color
    let _ = instance_color;
    output.instanceId = inst_idx;
    
    return output;
}

@fragment
fn fs_picking(@location(0) uv : vec2<f32>, @location(1) @interpolate(flat) instanceId : u32) -> @location(0) u32 {
    // Circle shape check for cleaner picking
    // let dist = length(uv);
    // if (dist > 1.0) { discard; }
    
    // Encode object ID (12 bits) + instance ID (20 bits)
    return (u_picking.objectId << 20u) | (instanceId & 0xFFFFFu);
}
`;

// === Cache Entry ===

interface ScatterCacheEntry {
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

// === ScatterCompiler Class ===

export class ScatterCompiler implements PlotCompiler {
    readonly kind = 'scatter';

    private cache = new Map<string, ScatterCacheEntry>();
    private shaderModule: GPUShaderModule | null = null;
    private pickingShaderModule: GPUShaderModule | null = null;
    private lastDevice: GPUDevice | null = null;

    compile(model: ScatterModel, ctx: PlotCompileContext): DrawPacket[] {
        const opts = model.opts.get();

        if (!model.visible.get()) return [];

        const data = model.data.get();
        if (!data.x || !data.y || data.x.length < 1) return [];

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

        const dataVersion = this.computeDataVersion(data);
        if (cacheEntry.dataVersion !== dataVersion) {
            this.updateVertexBuffer(cacheEntry, data, opts, ctx.device);
            cacheEntry.dataVersion = dataVersion;
        }

        this.updateStyleBuffer(cacheEntry, opts, ctx);

        if (ctx.axisModel) {
            this.updateTransformBuffer(cacheEntry, ctx.axisModel, model, ctx.device);
        }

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

    private createResources(model: ScatterModel, ctx: PlotCompileContext): ScatterCacheEntry {
        const device = ctx.device;
        this.lastDevice = device;

        const shaderModule = this.shaderModule ?? device.createShaderModule({ code: WGSL });
        this.shaderModule = shaderModule;

        const transformLayoutDesc: GPUBindGroupLayoutDescriptor = {
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }
            ]
        };
        const bindGroupLayout = getOrCreateBindGroupLayout(
            device,
            'Scatter.TransformLayout',
            JSON.stringify(transformLayoutDesc),
            () => createDebugBindGroupLayout(device, {
                label: 'ScatterCompiler.Transform',
                ...transformLayoutDesc
            }, 'ScatterCompiler.Transform')
        );

        const styleLayoutDesc: GPUBindGroupLayoutDescriptor = {
            entries: [
                { binding: 0, visibility: GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
                { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } }
            ]
        };
        const styleLayout = getOrCreateBindGroupLayout(
            device,
            'Scatter.StyleLayout',
            JSON.stringify(styleLayoutDesc),
            () => createDebugBindGroupLayout(device, {
                label: 'ScatterCompiler.Style',
                ...styleLayoutDesc
            }, 'ScatterCompiler.Style')
        );

        const pipelineKey = `Scatter.Pipeline|${ctx.format}|${ctx.sampleCount}`;
        const pipeline = getOrCreateRenderPipeline(device, pipelineKey, 'scatter-v1', () => createDebugRenderPipeline(device, {
            label: 'ScatterCompiler.Pipeline',
            layout: device.createPipelineLayout({
                bindGroupLayouts: [bindGroupLayout, styleLayout]
            }),
            vertex: {
                module: shaderModule,
                entryPoint: 'vs_main',
                buffers: [{
                    arrayStride: 28, // 7 * f32
                    stepMode: 'instance',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },
                        { shaderLocation: 1, offset: 8, format: 'float32' },
                        { shaderLocation: 2, offset: 12, format: 'float32x4' }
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
        }, 'ScatterCompiler.Pipeline'));

        const transformBuffer = createDebugBuffer(device, {
            label: `ScatterCompiler.TransformBuffer.${model.id}`,
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `ScatterCompiler.TransformBuffer.${model.id}`);
        assertUniformByteSize('Scatter.Transform', 16, 64);

        const scaleBuffer = createDebugBuffer(device, {
            label: `ScatterCompiler.ScaleBuffer.${model.id}`,
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `ScatterCompiler.ScaleBuffer.${model.id}`);
        assertUniformByteSize('Scatter.Scale', 4, 16);

        const styleBuffer = createDebugBuffer(device, {
            label: `ScatterCompiler.StyleBuffer.${model.id}`,
            size: 64,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `ScatterCompiler.StyleBuffer.${model.id}`);
        assertUniformByteSize('Scatter.Style', 16, 64);

        const screenBuffer = createDebugBuffer(device, {
            label: `ScatterCompiler.ScreenBuffer.${model.id}`,
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `ScatterCompiler.ScreenBuffer.${model.id}`);
        assertUniformByteSize('Scatter.Screen', 2, 16);

        const transformBindGroup = createDebugBindGroup(device, {
            label: `ScatterCompiler.TransformBindGroup.${model.id}`,
            layout: bindGroupLayout,
            entries: [
                { binding: 0, resource: { buffer: transformBuffer } },
                { binding: 1, resource: { buffer: scaleBuffer } }
            ]
        }, `ScatterCompiler.TransformBindGroup.${model.id}`);

        const styleBindGroup = createDebugBindGroup(device, {
            label: `ScatterCompiler.StyleBindGroup.${model.id}`,
            layout: styleLayout,
            entries: [
                { binding: 0, resource: { buffer: styleBuffer } },
                { binding: 1, resource: { buffer: screenBuffer } }
            ]
        }, `ScatterCompiler.StyleBindGroup.${model.id}`);

        // === Create Picking Resources ===
        const pickingShaderModule = this.pickingShaderModule ?? device.createShaderModule({
            label: 'ScatterCompiler.PickingShader',
            code: WGSL_PICKING
        });
        this.pickingShaderModule = pickingShaderModule;

        const pickingLayoutDesc: GPUBindGroupLayoutDescriptor = {
            entries: [
                { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } }
            ]
        };
        const pickingLayout = getOrCreateBindGroupLayout(
            device,
            'Scatter.PickingLayout',
            JSON.stringify(pickingLayoutDesc),
            () => createDebugBindGroupLayout(device, {
                label: 'ScatterCompiler.Picking',
                ...pickingLayoutDesc
            }, 'ScatterCompiler.Picking')
        );

        const pickingBuffer = createDebugBuffer(device, {
            label: `ScatterCompiler.PickingBuffer.${model.id}`,
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }, `ScatterCompiler.PickingBuffer.${model.id}`);
        assertUniformByteSize('Scatter.Picking', 4, 16);

        const objectId = GlobalIdAllocator.allocate(model.id, model);

        const pickingPipelineKey = `Scatter.PickingPipeline|${ctx.sampleCount}`;
        const pickingPipeline = getOrCreateRenderPipeline(device, pickingPipelineKey, 'scatter-picking-v1', () => createDebugRenderPipeline(device, {
            label: 'ScatterCompiler.PickingPipeline',
            layout: device.createPipelineLayout({
                bindGroupLayouts: [bindGroupLayout, pickingLayout]
            }),
            vertex: {
                module: pickingShaderModule,
                entryPoint: 'vs_picking',
                buffers: [{
                    arrayStride: 28,  // Same as main: x,y,size,color(rgba)
                    stepMode: 'instance',
                    attributes: [
                        { shaderLocation: 0, offset: 0, format: 'float32x2' },  // position
                        { shaderLocation: 1, offset: 8, format: 'float32' },    // size
                        { shaderLocation: 2, offset: 12, format: 'float32x4' }  // color
                    ]
                }]
            },
            fragment: {
                module: pickingShaderModule,
                entryPoint: 'fs_picking',
                targets: [{ format: 'r32uint' }]
            },
            primitive: { topology: 'triangle-list' },
            depthStencil: {
                depthWriteEnabled: true,
                depthCompare: 'less',
                format: 'depth24plus'
            }
        }, 'ScatterCompiler.PickingPipeline'));

        const pickingBindGroup = createDebugBindGroup(device, {
            label: `ScatterCompiler.PickingBindGroup.${model.id}`,
            layout: pickingLayout,
            entries: [
                { binding: 0, resource: { buffer: pickingBuffer } }
            ]
        }, `ScatterCompiler.PickingBindGroup.${model.id}`);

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

    private updateVertexBuffer(
        entry: ScatterCacheEntry,
        data: { x: Float32Array; y: Float32Array; sizes?: Float32Array; colors?: Float32Array },
        opts: ScatterOpts,
        device: GPUDevice
    ): void {
        const count = Math.min(data.x.length, data.y.length);
        if (count < 1) {
            entry.instanceCount = 0;
            return;
        }

        // Interleaved: pos (2), size (1), color (4) = 7 floats per point
        const interleaved = new Float32Array(count * 7);

        // Default color
        const defaultColor = (Array.isArray(opts.color) && opts.color.length === 4)
            ? opts.color
            : [0, 0, 0, 1];

        for (let i = 0; i < count; i++) {
            const off = i * 7;

            // Position
            interleaved[off + 0] = data.x[i];
            interleaved[off + 1] = data.y[i];

            // Size
            if (data.sizes && data.sizes.length > i) {
                interleaved[off + 2] = data.sizes[i];
            } else {
                interleaved[off + 2] = 1.0;
            }

            // Color
            if (data.colors && data.colors.length > i * 4) {
                interleaved[off + 3] = data.colors[i * 4 + 0];
                interleaved[off + 4] = data.colors[i * 4 + 1];
                interleaved[off + 5] = data.colors[i * 4 + 2];
                interleaved[off + 6] = data.colors[i * 4 + 3];
            } else {
                interleaved[off + 3] = defaultColor[0];
                interleaved[off + 4] = defaultColor[1];
                interleaved[off + 5] = defaultColor[2];
                interleaved[off + 6] = defaultColor[3];
            }
        }

        if (entry.vertexBuffer) {
            entry.vertexBuffer.destroy();
        }

        entry.vertexBuffer = createDebugBuffer(device, {
            label: `ScatterCompiler.VertexBuffer.${entry.objectId}`,
            size: interleaved.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
            mappedAtCreation: true
        }, `ScatterCompiler.VertexBuffer.${entry.objectId}`);
        new Float32Array(entry.vertexBuffer.getMappedRange()).set(interleaved);
        entry.vertexBuffer.unmap();

        entry.instanceCount = count;
    }

    private updateStyleBuffer(entry: ScatterCacheEntry, opts: ScatterOpts, ctx: PlotCompileContext): void {
        const color = (Array.isArray(opts.color) && opts.color.length === 4) ? opts.color : [0, 0, 0, 1];
        const size = (typeof opts.size === 'number') ? opts.size : (opts.sizeScale ?? 5.0);

        let shapeVal = 0.0;
        if (opts.shape === 'square') shapeVal = 1.0;
        else if (opts.shape === 'triangle') shapeVal = 2.0;

        const softAA = (opts.softAA ?? true) ? 1.0 : 0.0;

        const styleData = new Float32Array(16);
        styleData.set(color, 0);
        styleData[4] = size;
        styleData[5] = shapeVal;
        styleData[6] = softAA;
        styleData[7] = ctx.baseZIndex;
        styleData[8] = opts.opacity ?? 1.0;
        styleData[9] = opts.strokeWidth ?? 0.0;
        styleData.set(opts.strokeColor ?? [0, 0, 0, 0], 12);

        ctx.device.queue.writeBuffer(entry.styleBuffer, 0, styleData);

        const screenData = new Float32Array([ctx.width, ctx.height, 0, 0]);
        ctx.device.queue.writeBuffer(entry.screenBuffer, 0, screenData);
    }

    private updatePickingBuffer(entry: ScatterCacheEntry, opts: ScatterOpts, ctx: PlotCompileContext): void {
        // PickingInfo: objectId (u32), screenWidth (f32), screenHeight (f32), pointSize (f32)
        const buffer = new ArrayBuffer(16);
        const view = new DataView(buffer);
        view.setUint32(0, entry.objectId, true);  // objectId
        view.setFloat32(4, ctx.width, true);       // screenWidth
        view.setFloat32(8, ctx.height, true);      // screenHeight

        const size = (typeof opts.size === 'number') ? opts.size : (opts.sizeScale ?? 5.0);
        view.setFloat32(12, size, true);           // pointSize
        ctx.device.queue.writeBuffer(entry.pickingBuffer, 0, buffer);
    }

    private updateTransformBuffer(entry: ScatterCacheEntry, axisModel: AxisModel, model: ScatterModel, device: GPUDevice): void {
        const limits = axisModel.getCurrentLimits();
        const scaling = axisModel.getScaling();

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

        const t_xmin = transformValue(xmin, xScale, xThresh);
        const t_xmax = transformValue(xmax, xScale, xThresh);
        const t_ymin = transformValue(ymin, yScale, yThresh);
        const t_ymax = transformValue(ymax, yScale, yThresh);

        const mvp = mat4Ortho(t_xmin, t_xmax, t_ymin, t_ymax, -1, 1);
        device.queue.writeBuffer(entry.transformBuffer, 0, new Float32Array(mvp));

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

export function createScatterCompiler(): ScatterCompiler {
    return new ScatterCompiler();
}
