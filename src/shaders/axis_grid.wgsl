struct Uniforms {
    screenSize: vec2<f32>,
    _pad: vec2<f32>,
}
@group(0) @binding(0) var<uniform> u: Uniforms;

struct Style {
    color: vec4<f32>,
}
@group(1) @binding(0) var<uniform> u_style : Style;

@vertex
fn vs(@location(0) pos: vec2<f32>) -> @builtin(position) vec4<f32> {
    let ndc = vec2<f32>(
        pos.x / u.screenSize.x * 2.0 - 1.0,
        1.0 - pos.y / u.screenSize.y * 2.0
    );
    return vec4<f32>(ndc, 0.0, 1.0);
}

@fragment
fn fs() -> @location(0) vec4<f32> {
    return u_style.color;
}
