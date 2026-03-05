struct Style {
    color: vec4<f32>,
}
@group(0) @binding(0) var<uniform> u_style : Style;

@vertex
fn vs(@location(0) pos: vec2<f32>) -> @builtin(position) vec4<f32> {
    return vec4<f32>(pos, 0.0, 1.0);
}

@fragment
fn fs() -> @location(0) vec4<f32> {
    return u_style.color;
}
