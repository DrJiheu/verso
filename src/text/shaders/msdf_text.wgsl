
// WebGPU MSDF Text Shader

struct Uniforms {
    viewProj: mat4x4<f32>,
    screenSize: vec2<f32>,
    gamma: f32, // typically 2.0 or 2.2
    opacity: f32,
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var msdfTexture: texture_2d<f32>;
@group(0) @binding(2) var msdfSampler: sampler;

struct VertexInput {
    // Instance Data
    @location(0) posPx: vec2<f32>,      // Screen position (pixels from top-left, or world?) World for now.
    @location(1) sizePx: vec2<f32>,     // Layout size in pixels
    @location(2) uv0: vec2<f32>,        // Atlas UV min
    @location(3) uv1: vec2<f32>,        // Atlas UV max
    @location(4) color: vec4<f32>,      // Text color
    
    // Vertex Index (0-3 for quad)
    @builtin(vertex_index) vertexIndex: u32,
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) color: vec4<f32>,
}

@vertex
fn main(input: VertexInput) -> VertexOutput {
    var out: VertexOutput;

    // Quad expansion
    // 0: top-left, 1: bottom-left, 2: top-right, 3: bottom-right (triangle strip)
    // Or indexed triangle: 0,1,2, 2,1,3
    
    // Map vertex index to uv offset (0,0) (0,1) (1,0) (1,1)
    var uvOffset = vec2<f32>(0.0, 0.0);
    if (input.vertexIndex == 1u) { uvOffset = vec2<f32>(0.0, 1.0); }
    else if (input.vertexIndex == 2u) { uvOffset = vec2<f32>(1.0, 0.0); }
    else if (input.vertexIndex == 3u) { uvOffset = vec2<f32>(1.0, 1.0); }
    
    // Position
    let p = input.posPx + (input.sizePx * uvOffset);
    
    // Apply View Projection (assuming World Space coordinates)
    // If Text is in Overlay (Screen Space):
    // out.position = vec4<f32>(
    //    (p.x / uniforms.screenSize.x) * 2.0 - 1.0,
    //    1.0 - (p.y / uniforms.screenSize.y) * 2.0, // Flip Y for screen
    //    0.0, 1.0
    // );
    
    // Using standard ViewProj
    out.position = uniforms.viewProj * vec4<f32>(p, 0.0, 1.0);
    
    // UV Interpolation
    out.uv = mix(input.uv0, input.uv1, uvOffset);
    out.color = input.color;
    
    return out;
}

@fragment
fn fragMain(input: VertexOutput) -> @location(0) vec4<f32> {
    // Sample MSDF
    let m = textureSample(msdfTexture, msdfSampler, input.uv);
    
    // Median
    let sd = max(min(m.r, m.g), min(max(m.r, m.g), m.b)) - 0.5;
    
    // Smoothness (fwidth for anti-aliasing)
    // Distance range in UV space... needed from uniforms or constants.
    // Standard technique:
    // pxRange = range / atlasSize (?) 
    // Ideally we pass pxRange via uniform or derive from derivatives.
    
    // Simple fwidth approach:
    // Determine screen-space change of distance field
    let w = fwidth(sd);
    let alpha = smoothlyStep(0.5 - w, 0.5 + w, sd + 0.5); 
    
    // Output
    var finalColor = input.color;
    finalColor.a = finalColor.a * alpha * uniforms.opacity;

    if (finalColor.a < 0.01) { discard; }
    
    return finalColor;
}

fn smoothlyStep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
    return t * t * (3.0 - 2.0 * t);
}
