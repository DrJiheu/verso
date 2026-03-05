/**
 * 2D Kernel Density Estimation — GPU Compute Shader
 *
 * Two-pass approach:
 *   Pass 1 (scatter): Bilinear-splat each data point onto a 2D grid
 *   Pass 2 (blur_h): Horizontal Gaussian blur
 *   Pass 3 (blur_v): Vertical Gaussian blur
 *
 * This matches the CPU algorithm in density.ts but runs on the GPU for
 * large datasets (>10k points).
 */

/**
 * WGSL shader for the scatter pass.
 * Each invocation writes one data point's bilinear contribution to the grid.
 * Uses atomicAdd on u32 grid cells (fixed-point accumulation).
 */
export const DENSITY_SCATTER_WGSL = /* wgsl */ `
struct Params {
    count: u32,         // number of data points
    width: u32,         // grid width
    height: u32,        // grid height
    _pad: u32,
    extent_xmin: f32,   // data extent
    extent_xmax: f32,
    extent_ymin: f32,
    extent_ymax: f32,
}

@group(0) @binding(0) var<storage, read> points_x: array<f32>;
@group(0) @binding(1) var<storage, read> points_y: array<f32>;
@group(0) @binding(2) var<storage, read_write> grid: array<atomic<u32>>;
@group(0) @binding(3) var<uniform> params: Params;

// Fixed-point scale: multiply float by this before atomicAdd
const FP_SCALE: f32 = 65536.0;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x;
    if (idx >= params.count) { return; }

    let x = points_x[idx];
    let y = points_y[idx];

    // Check finite
    if (x != x || y != y) { return; } // NaN check

    let w = f32(params.width);
    let h = f32(params.height);
    let span_x = params.extent_xmax - params.extent_xmin;
    let span_y = params.extent_ymax - params.extent_ymin;

    if (span_x < 1e-12 || span_y < 1e-12) { return; }

    let tx = (x - params.extent_xmin) / span_x * (w - 1.0);
    let ty = (y - params.extent_ymin) / span_y * (h - 1.0);

    // Bilinear splat
    let x0 = i32(floor(tx));
    let y0 = i32(floor(ty));
    let fx = tx - f32(x0);
    let fy = ty - f32(y0);

    let iw = i32(params.width);
    let ih = i32(params.height);

    for (var oy = 0; oy <= 1; oy = oy + 1) {
        let yy = y0 + oy;
        if (yy < 0 || yy >= ih) { continue; }
        let wy = select(1.0 - fy, fy, oy == 1);
        for (var ox = 0; ox <= 1; ox = ox + 1) {
            let xx = x0 + ox;
            if (xx < 0 || xx >= iw) { continue; }
            let wx = select(1.0 - fx, fx, ox == 1);
            let weight = u32(wx * wy * FP_SCALE);
            atomicAdd(&grid[u32(yy) * params.width + u32(xx)], weight);
        }
    }
}
`;

/**
 * WGSL shader for horizontal Gaussian blur.
 * Reads from grid_in, writes to grid_out.
 * Kernel weights are passed as a storage buffer.
 */
export const DENSITY_BLUR_H_WGSL = /* wgsl */ `
struct Params {
    width: u32,
    height: u32,
    kernel_radius: u32,
    _pad: u32,
}

@group(0) @binding(0) var<storage, read> grid_in: array<f32>;
@group(0) @binding(1) var<storage, read_write> grid_out: array<f32>;
@group(0) @binding(2) var<storage, read> kernel: array<f32>;
@group(0) @binding(3) var<uniform> params: Params;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x;
    if (idx >= params.width * params.height) { return; }

    let row = idx / params.width;
    let col = idx % params.width;
    let radius = i32(params.kernel_radius);

    var sum = 0.0;
    for (var k = -radius; k <= radius; k = k + 1) {
        let c = i32(col) + k;
        let cc = clamp(c, 0, i32(params.width) - 1);
        sum += grid_in[row * params.width + u32(cc)] * kernel[u32(k + radius)];
    }
    grid_out[idx] = sum;
}
`;

/**
 * WGSL shader for vertical Gaussian blur (identical logic, swapped axis).
 */
export const DENSITY_BLUR_V_WGSL = /* wgsl */ `
struct Params {
    width: u32,
    height: u32,
    kernel_radius: u32,
    _pad: u32,
}

@group(0) @binding(0) var<storage, read> grid_in: array<f32>;
@group(0) @binding(1) var<storage, read_write> grid_out: array<f32>;
@group(0) @binding(2) var<storage, read> kernel: array<f32>;
@group(0) @binding(3) var<uniform> params: Params;

@compute @workgroup_size(256)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
    let idx = gid.x;
    if (idx >= params.width * params.height) { return; }

    let row = idx / params.width;
    let col = idx % params.width;
    let radius = i32(params.kernel_radius);

    var sum = 0.0;
    for (var k = -radius; k <= radius; k = k + 1) {
        let r = i32(row) + k;
        let rr = clamp(r, 0, i32(params.height) - 1);
        sum += grid_in[u32(rr) * params.width + col] * kernel[u32(k + radius)];
    }
    grid_out[idx] = sum;
}
`;
