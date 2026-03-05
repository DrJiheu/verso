import { createDebugBindGroup, createDebugRenderPipeline, createDebugSampler } from './gpu_debug';
import { getOrCreateShaderModule } from './shader_cache';

export const BLIT_WGSL = `
@group(0) @binding(0) var t_color : texture_2d<f32>;
@group(0) @binding(1) var s_sampler : sampler;

@vertex
fn vs_main(@builtin(vertex_index) VertexIndex : u32) -> @builtin(position) vec4<f32> {
    var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>( 3.0, -1.0),
        vec2<f32>(-1.0,  3.0)
    );
    return vec4<f32>(pos[VertexIndex], 0.0, 1.0);
}

@fragment
fn fs_main(@builtin(position) Coord : vec4<f32>) -> @location(0) vec4<f32> {
    let size = textureDimensions(t_color);
    let uv = Coord.xy / vec2<f32>(f32(size.x), f32(size.y));
    return textureSample(t_color, s_sampler, uv);
}
`;

export const FXAA_SIMPLE_WGSL = `
@group(0) @binding(0) var t_color : texture_2d<f32>;
@group(0) @binding(1) var s_sampler : sampler;

@vertex
fn vs_main(@builtin(vertex_index) VertexIndex : u32) -> @builtin(position) vec4<f32> {
    var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>( 3.0, -1.0),
        vec2<f32>(-1.0,  3.0)
    );
    return vec4<f32>(pos[VertexIndex], 0.0, 1.0);
}

@fragment
fn fs_main(@builtin(position) Coord : vec4<f32>) -> @location(0) vec4<f32> {
    let size = textureDimensions(t_color);
    let resolution = vec2<f32>(f32(size.x), f32(size.y));
    let uv = Coord.xy / resolution;
    let rcpFrame = 1.0 / resolution;

    // FXAA constants tuned for 2D chart rendering (preserve text, light line smoothing)
    let EDGE_THRESHOLD_MIN = 0.0833; // Higher than gaming preset — skip text/grid edges
    let EDGE_THRESHOLD = 0.166;      // Only smooth significant aliased edges
    let SUBPIX_TRIM = 0.50;          // Aggressively trim subpixel detail (preserve text)
    let SUBPIX_TRIM_SCALE = 1.0 / (1.0 - 0.50); // 1/(1-SUBPIX_TRIM)
    let SUBPIX_CAP = 0.25;           // Low cap — minimal subpixel blur (text stays crisp)
    let REDUCE_MUL = 1.0 / 8.0;
    let REDUCE_MIN = 1.0 / 128.0;
    let SPAN_MAX = 8.0;
    
    let rgbNW = textureSample(t_color, s_sampler, uv + vec2<f32>(-1.0, -1.0) * rcpFrame).rgb;
    let rgbNE = textureSample(t_color, s_sampler, uv + vec2<f32>( 1.0, -1.0) * rcpFrame).rgb;
    let rgbSW = textureSample(t_color, s_sampler, uv + vec2<f32>(-1.0,  1.0) * rcpFrame).rgb;
    let rgbSE = textureSample(t_color, s_sampler, uv + vec2<f32>( 1.0,  1.0) * rcpFrame).rgb;
    let rgbM  = textureSample(t_color, s_sampler, uv).rgb;
    let alpha = textureSample(t_color, s_sampler, uv).a;
    
    let lumaNW = dot(rgbNW, vec3<f32>(0.299, 0.587, 0.114));
    let lumaNE = dot(rgbNE, vec3<f32>(0.299, 0.587, 0.114));
    let lumaSW = dot(rgbSW, vec3<f32>(0.299, 0.587, 0.114));
    let lumaSE = dot(rgbSE, vec3<f32>(0.299, 0.587, 0.114));
    let lumaM  = dot(rgbM,  vec3<f32>(0.299, 0.587, 0.114));
    
    let lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
    let lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
    let lumaRange = lumaMax - lumaMin;
    let edgeThreshold = max(EDGE_THRESHOLD_MIN, lumaMax * EDGE_THRESHOLD);
    let edgeMask = select(0.0, 1.0, lumaRange >= edgeThreshold);
    
    var dir = vec2<f32>(
        -((lumaNW + lumaNE) - (lumaSW + lumaSE)),
        ((lumaNW + lumaSW) - (lumaNE + lumaSE))
    );
    dir *= edgeMask;
    
    let dirReduce = max(
        (lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * REDUCE_MUL),
        REDUCE_MIN
    );
    
    let rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
    
    let dirFinal = min(vec2<f32>(SPAN_MAX, SPAN_MAX), max(vec2<f32>(-SPAN_MAX, -SPAN_MAX), dir * rcpDirMin)) * rcpFrame;
    
    let rgbA = 0.5 * (
        textureSample(t_color, s_sampler, uv + dirFinal * (1.0/3.0 - 0.5)).rgb +
        textureSample(t_color, s_sampler, uv + dirFinal * (2.0/3.0 - 0.5)).rgb
    );
    
    let rgbB = rgbA * 0.5 + 0.25 * (
        textureSample(t_color, s_sampler, uv + dirFinal * -0.5).rgb +
        textureSample(t_color, s_sampler, uv + dirFinal * 0.5).rgb
    );
    
    let lumaB = dot(rgbB, vec3<f32>(0.299, 0.587, 0.114));
    
    var rgb = select(rgbB, rgbA, (lumaB < lumaMin || lumaB > lumaMax));

    // Sub-pixel aliasing detection and blend
    let lumaAvg = (lumaNW + lumaNE + lumaSW + lumaSE) * 0.25;
    let safeRange = max(lumaRange, 1e-5);
    var subpix = clamp(abs(lumaAvg - lumaM) / safeRange, 0.0, 1.0);
    subpix = subpix * subpix;
    subpix = min(SUBPIX_CAP, subpix * SUBPIX_TRIM_SCALE + SUBPIX_TRIM);
    rgb = mix(rgbM, rgb, subpix * edgeMask);

    return vec4<f32>(rgb, alpha);
}
`;

// SMAA-lite: 8-tap morphological edge-directed blend (single-pass, no lookup textures)
export const SMAA_LITE_WGSL = `
@group(0) @binding(0) var t_color : texture_2d<f32>;
@group(0) @binding(1) var s_sampler : sampler;

@vertex
fn vs_main(@builtin(vertex_index) VertexIndex : u32) -> @builtin(position) vec4<f32> {
    var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>( 3.0, -1.0),
        vec2<f32>(-1.0,  3.0)
    );
    return vec4<f32>(pos[VertexIndex], 0.0, 1.0);
}

@fragment
fn fs_main(@builtin(position) Coord : vec4<f32>) -> @location(0) vec4<f32> {
    let size = textureDimensions(t_color);
    let resolution = vec2<f32>(f32(size.x), f32(size.y));
    let uv = Coord.xy / resolution;
    let rcp = 1.0 / resolution;

    let rgbaM = textureSample(t_color, s_sampler, uv);
    let rgbM = rgbaM.rgb;
    let alphaM = rgbaM.a;

    // 8-tap neighborhood: cardinal + diagonal
    let rgbN  = textureSample(t_color, s_sampler, uv + vec2<f32>( 0.0, -1.0) * rcp).rgb;
    let rgbS  = textureSample(t_color, s_sampler, uv + vec2<f32>( 0.0,  1.0) * rcp).rgb;
    let rgbW  = textureSample(t_color, s_sampler, uv + vec2<f32>(-1.0,  0.0) * rcp).rgb;
    let rgbE  = textureSample(t_color, s_sampler, uv + vec2<f32>( 1.0,  0.0) * rcp).rgb;
    let rgbNW = textureSample(t_color, s_sampler, uv + vec2<f32>(-1.0, -1.0) * rcp).rgb;
    let rgbNE = textureSample(t_color, s_sampler, uv + vec2<f32>( 1.0, -1.0) * rcp).rgb;
    let rgbSW = textureSample(t_color, s_sampler, uv + vec2<f32>(-1.0,  1.0) * rcp).rgb;
    let rgbSE = textureSample(t_color, s_sampler, uv + vec2<f32>( 1.0,  1.0) * rcp).rgb;

    let luma = vec3<f32>(0.299, 0.587, 0.114);
    let lumaM  = dot(rgbM, luma);
    let lumaN  = dot(rgbN, luma);
    let lumaS  = dot(rgbS, luma);
    let lumaW  = dot(rgbW, luma);
    let lumaE  = dot(rgbE, luma);
    let lumaNW = dot(rgbNW, luma);
    let lumaNE = dot(rgbNE, luma);
    let lumaSW = dot(rgbSW, luma);
    let lumaSE = dot(rgbSE, luma);

    // Luma range — used to gate blending (no early return to keep uniform control flow)
    let lumaMin = min(lumaM, min(min(lumaN, lumaS), min(lumaW, lumaE)));
    let lumaMax = max(lumaM, max(max(lumaN, lumaS), max(lumaW, lumaE)));
    let lumaRange = lumaMax - lumaMin;
    let hasEdge = select(0.0, 1.0, lumaRange >= 0.1); // Higher threshold to skip text/grid

    // Morphological edge classification
    // Horizontal contrast: top row vs bottom row
    let edgeH = abs(-lumaNW - 2.0 * lumaN - lumaNE + lumaSW + 2.0 * lumaS + lumaSE);
    // Vertical contrast: left column vs right column
    let edgeV = abs(-lumaNW - 2.0 * lumaW - lumaSW + lumaNE + 2.0 * lumaE + lumaSE);
    let isHorizontal = edgeH > edgeV;

    // Choose blend direction perpendicular to the detected edge
    var stepDir : vec2<f32>;
    var lumaP : f32; // positive side
    var lumaN_side : f32; // negative side
    if (isHorizontal) {
        stepDir = vec2<f32>(0.0, rcp.y);
        lumaP = lumaS;
        lumaN_side = lumaN;
    } else {
        stepDir = vec2<f32>(rcp.x, 0.0);
        lumaP = lumaE;
        lumaN_side = lumaW;
    }

    // Determine which side of the edge the pixel is closer to
    let gradP = abs(lumaP - lumaM);
    let gradN = abs(lumaN_side - lumaM);
    var blendDir = stepDir;
    var lumaEdge = lumaP;
    if (gradN > gradP) {
        blendDir = -stepDir;
        lumaEdge = lumaN_side;
    }

    // Blend weight based on gradient strength
    let gradient = max(gradP, gradN);
    let blendWeight = clamp(gradient / max(lumaRange, 1e-5), 0.0, 1.0);

    // Sub-pixel shift: blend towards the dominant neighbor
    let lumaAvg = (lumaN + lumaS + lumaW + lumaE) * 0.25;
    let subpixOffset = clamp(abs(lumaAvg - lumaM) / max(lumaRange, 1e-5), 0.0, 1.0);
    let subpix = subpixOffset * subpixOffset * 0.5; // Quadratic falloff, conservative cap

    // Final blend: combine edge-directed + sub-pixel, gated by hasEdge
    let rgbBlend = textureSample(t_color, s_sampler, uv + blendDir * 0.5).rgb;
    let finalWeight = max(blendWeight * 0.5, subpix) * hasEdge;
    let rgb = mix(rgbM, rgbBlend, finalWeight);

    return vec4<f32>(rgb, alphaM);
}
`;

export class PostProcessor {
    private pipeline: GPURenderPipeline | null = null;
    private mode: 'blit' | 'fxaa' | 'smaa' = 'blit';

    private device: GPUDevice;
    private format: GPUTextureFormat;
    private sampler: GPUSampler | null = null;
    private cachedBindGroup: GPUBindGroup | null = null;
    private cachedSourceView: GPUTextureView | null = null;

    constructor(device: GPUDevice, format: GPUTextureFormat) {
        this.device = device;
        this.format = format;
    }

    render(pass: GPURenderPassEncoder, source: GPUTextureView, mode: 'blit' | 'fxaa' | 'smaa') {
        if (!this.pipeline || this.mode !== mode) {
            this.mode = mode;
            const code = mode === 'fxaa'
                ? FXAA_SIMPLE_WGSL
                : (mode === 'smaa' ? SMAA_LITE_WGSL : BLIT_WGSL);
            const module = getOrCreateShaderModule(this.device, code, 'PostProcessor.' + mode);

            this.pipeline = createDebugRenderPipeline(this.device, {
                label: 'PostProcessor.' + mode,
                layout: 'auto',
                vertex: {
                    module,
                    entryPoint: 'vs_main',
                },
                fragment: {
                    module,
                    entryPoint: 'fs_main',
                    targets: [{ format: this.format }]
                },
                primitive: { topology: 'triangle-list' }
            }, 'PostProcessor.' + mode);

            // Invalidate bind group when pipeline changes
            this.cachedBindGroup = null;
            this.cachedSourceView = null;
        }

        // Cache sampler (device-lifetime, never changes)
        if (!this.sampler) {
            this.sampler = createDebugSampler(
                this.device,
                { magFilter: 'linear', minFilter: 'linear' },
                'PostProcessor.Sampler'
            );
        }

        // Cache bind group; rebuild only when source texture view changes
        if (!this.cachedBindGroup || source !== this.cachedSourceView) {
            this.cachedBindGroup = createDebugBindGroup(this.device, {
                label: 'PostProcessor.BindGroup',
                layout: this.pipeline.getBindGroupLayout(0),
                entries: [
                    { binding: 0, resource: source },
                    { binding: 1, resource: this.sampler }
                ]
            }, 'PostProcessor.BindGroup');
            this.cachedSourceView = source;
        }

        pass.setPipeline(this.pipeline);
        pass.setBindGroup(0, this.cachedBindGroup);
        pass.draw(3, 1, 0, 0); // Full screen triangle
    }

    dispose(): void {
        this.pipeline = null;
        this.sampler = null;
        this.cachedBindGroup = null;
        this.cachedSourceView = null;
    }
}
