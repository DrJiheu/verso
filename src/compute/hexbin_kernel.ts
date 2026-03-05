/**
 * Hexbin Counting — GPU Compute Shader
 *
 * Each invocation maps one data point to its hex cell using axial
 * coordinates and increments a count via atomicAdd. The output is a
 * flat grid of atomic<u32> counters indexed by (q, r) offset.
 */

/**
 * WGSL shader for hexagonal bin counting.
 * Uses cube-coordinate rounding to map each point to a hex cell,
 * then atomicAdd to accumulate counts.
 */
export const HEXBIN_COUNT_WGSL = /* wgsl */ `
struct Params {
    count: u32,          // number of data points
    grid_cols: u32,      // number of hex columns
    grid_rows: u32,      // number of hex rows
    _pad: u32,
    origin_x: f32,       // min X of data
    origin_y: f32,       // min Y of data
    radius: f32,         // hex radius
    q_offset: i32,       // offset to make q non-negative
    r_offset: i32,       // offset to make r non-negative
    _pad2: u32,
    _pad3: u32,
    _pad4: u32,
}

@group(0) @binding(0) var<storage, read> points_x: array<f32>;
@group(0) @binding(1) var<storage, read> points_y: array<f32>;
@group(0) @binding(2) var<storage, read_write> counts: array<atomic<u32>>;
@group(0) @binding(3) var<uniform> params: Params;

const SQRT3: f32 = 1.7320508075688772;

fn round_axial(qf: f32, rf: f32) -> vec2<i32> {
    let sf = -qf - rf;
    var q = i32(round(qf));
    var r = i32(round(rf));
    let s = i32(round(sf));

    let q_diff = abs(f32(q) - qf);
    let r_diff = abs(f32(r) - rf);
    let s_diff = abs(f32(s) - sf);

    if (q_diff > r_diff && q_diff > s_diff) {
        q = -r - s;
    } else if (r_diff > s_diff) {
        r = -q - s;
    }
    return vec2<i32>(q, r);
}

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x;
    if (idx >= params.count) { return; }

    let x = points_x[idx];
    let y = points_y[idx];

    // NaN/Inf check
    if (x != x || y != y) { return; }

    let px = x - params.origin_x;
    let py = y - params.origin_y;

    let qf = (SQRT3 / 3.0 * px - py / 3.0) / params.radius;
    let rf = (2.0 / 3.0 * py) / params.radius;

    let qr = round_axial(qf, rf);
    let qi = qr.x + params.q_offset;
    let ri = qr.y + params.r_offset;

    if (qi < 0 || qi >= i32(params.grid_cols) || ri < 0 || ri >= i32(params.grid_rows)) {
        return;
    }

    let cell = u32(ri) * params.grid_cols + u32(qi);
    atomicAdd(&counts[cell], 1u);
}
`;
