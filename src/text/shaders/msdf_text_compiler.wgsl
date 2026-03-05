struct Uniforms {
    screenSize: vec2<f32>,
    atlasSize: vec2<f32>,
    params: vec4<f32>, // distanceRange, gamma, opacity, _pad
}

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var msdfSampler: sampler;
@group(0) @binding(2) var msdfTexture: texture_2d<f32>;

struct VertexInput {
    @location(0) position: vec2<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) rotation: vec2<f32>,  // cos, sin
    @location(3) pickingId: f32,
    @location(4) offset: vec2<f32>,
    @location(5) color: vec4<f32>,
    @location(6) haloWidth: f32,
    @location(7) haloColor: vec4<f32>,
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) @interpolate(flat) pickingId: u32,
    @location(2) color: vec4<f32>,
    @location(3) haloWidth: f32,
    @location(4) haloColor: vec4<f32>,
}

fn median(a: f32, b: f32, c: f32) -> f32 {
    return max(min(a, b), min(max(a, b), c));
}

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
    var out: VertexOutput;

    let rotatedOffset = vec2<f32>(
        in.offset.x * in.rotation.x - in.offset.y * in.rotation.y,
        in.offset.x * in.rotation.y + in.offset.y * in.rotation.x
    );

    let pos = in.position + rotatedOffset;
    let ndc = vec2<f32>(
        pos.x / u.screenSize.x * 2.0 - 1.0,
        1.0 - pos.y / u.screenSize.y * 2.0
    );

    out.position = vec4<f32>(ndc, 0.0, 1.0);
    out.uv = in.uv;
    out.pickingId = u32(in.pickingId);
    out.color = in.color;
    out.haloWidth = in.haloWidth;
    out.haloColor = in.haloColor;

    return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let m = textureSample(msdfTexture, msdfSampler, in.uv);
    let sd = median(m.r, m.g, m.b) - 0.5;

    let unitRange = vec2<f32>(u.params.x) / u.atlasSize;
    let screenTexSize = vec2<f32>(1.0) / fwidth(in.uv);
    let screenPxRange = max(0.5 * dot(unitRange, screenTexSize), 1.0);

    let signedDistPx = sd * screenPxRange;
    var alpha = clamp(signedDistPx + 0.5, 0.0, 1.0);
    if (u.params.y > 0.0) {
        alpha = pow(alpha, 1.0 / u.params.y);
    }

    let haloWidth = max(in.haloWidth, 0.0);
    var haloAlpha = 0.0;
    if (haloWidth > 0.0) {
        haloAlpha = clamp(signedDistPx + haloWidth + 0.5, 0.0, 1.0);
        if (u.params.y > 0.0) {
            haloAlpha = pow(haloAlpha, 1.0 / u.params.y);
        }
        haloAlpha = max(haloAlpha - alpha, 0.0);
    }

    let fillAlpha = alpha * in.color.a;
    let outlineAlpha = haloAlpha * in.haloColor.a;
    let outAlpha = (fillAlpha + outlineAlpha) * u.params.z;
    if (outAlpha <= 0.01) { discard; }

    let numer = in.color.rgb * fillAlpha + in.haloColor.rgb * outlineAlpha;
    let outRgb = numer / max(fillAlpha + outlineAlpha, 1e-5);

    return vec4<f32>(outRgb, outAlpha);
}

@fragment
fn fs_picking(in: VertexOutput) -> @location(0) u32 {
    let m = textureSample(msdfTexture, msdfSampler, in.uv);
    let sd = median(m.r, m.g, m.b) - 0.5;

    let unitRange = vec2<f32>(u.params.x) / u.atlasSize;
    let screenTexSize = vec2<f32>(1.0) / fwidth(in.uv);
    let screenPxRange = max(0.5 * dot(unitRange, screenTexSize), 1.0);

    let alpha = clamp(sd * screenPxRange + 0.5, 0.0, 1.0);
    if (alpha <= 0.5) { discard; }
    return in.pickingId;
}
