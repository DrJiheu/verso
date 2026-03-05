struct Style {
    color: vec4<f32>,
    width: f32,
    _pad: f32,
    size: vec2<f32>,
    edges: vec4<f32>, // Left, Right, Bottom, Top (1.0 = enabled)
    _pad2: vec2<f32>,
}
@group(0) @binding(0) var<uniform> u_style : Style;

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
}

@vertex
fn vs(@location(0) pos: vec2<f32>) -> VertexOutput {
    var out: VertexOutput;
    out.position = vec4<f32>(pos, 0.0, 1.0);
    out.uv = pos * 0.5 + 0.5;
    out.uv.y = 1.0 - out.uv.y;
    return out;
}

@fragment
fn fs(in: VertexOutput) -> @location(0) vec4<f32> {
    let pixel_uv = in.uv * u_style.size;
    
    let dist_l = pixel_uv.x;
    let dist_r = u_style.size.x - pixel_uv.x;
    let dist_b = u_style.size.y - pixel_uv.y; 
    let dist_t = pixel_uv.y;

    var dist = 1e10;
    if (u_style.edges.x > 0.5) { dist = min(dist, dist_l); }
    if (u_style.edges.y > 0.5) { dist = min(dist, dist_r); }
    if (u_style.edges.z > 0.5) { dist = min(dist, dist_b); }
    if (u_style.edges.w > 0.5) { dist = min(dist, dist_t); }

    // Anti-aliasing using smoothstep.
    // We want alpha to be 1.0 inside [0, width-0.5] and 0.0 outside [width+0.5].
    // This gives a nice 1px transition.
    let alpha = 1.0 - smoothstep(u_style.width - 0.5, u_style.width + 0.5, dist);
    if (alpha <= 0.0) { discard; }
    return vec4<f32>(u_style.color.rgb, u_style.color.a * alpha);
}
