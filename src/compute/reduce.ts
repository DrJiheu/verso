/**
 * Parallel Reduction Compute Shader (WGSL)
 *
 * Performs min/max/sum reduction on a float32 array using workgroup-level
 * shared memory reductions. Results are written to an output buffer
 * with 3 values: [min, max, sum].
 *
 * Usage: bind input array at @group(0) @binding(0),
 *        output [min,max,sum] at @group(0) @binding(1),
 *        params [count,0,0,0] at @group(0) @binding(2).
 */
export const REDUCE_WGSL = /* wgsl */ `
struct Params {
    count: u32,
    _pad0: u32,
    _pad1: u32,
    _pad2: u32,
}

@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

const WG_SIZE: u32 = 256u;

var<workgroup> shared_min: array<f32, 256>;
var<workgroup> shared_max: array<f32, 256>;
var<workgroup> shared_sum: array<f32, 256>;

@compute @workgroup_size(256)
fn main(
    @builtin(global_invocation_id) global_id: vec3<u32>,
    @builtin(local_invocation_id) local_id: vec3<u32>,
    @builtin(workgroup_id) wg_id: vec3<u32>,
) {
    let tid = local_id.x;
    let gid = global_id.x;

    // Load phase: each thread loads one element (or identity values)
    if (gid < params.count) {
        let val = input[gid];
        shared_min[tid] = val;
        shared_max[tid] = val;
        shared_sum[tid] = val;
    } else {
        shared_min[tid] = 3.402823466e+38; // FLT_MAX
        shared_max[tid] = -3.402823466e+38;
        shared_sum[tid] = 0.0;
    }
    workgroupBarrier();

    // Parallel reduction in shared memory
    for (var stride = WG_SIZE / 2u; stride > 0u; stride = stride >> 1u) {
        if (tid < stride) {
            shared_min[tid] = min(shared_min[tid], shared_min[tid + stride]);
            shared_max[tid] = max(shared_max[tid], shared_max[tid + stride]);
            shared_sum[tid] = shared_sum[tid] + shared_sum[tid + stride];
        }
        workgroupBarrier();
    }

    // First thread in workgroup writes partial result
    if (tid == 0u) {
        // Atomic-style accumulation via workgroup_id
        // Each workgroup writes its partial result; host does final reduction
        let wg = wg_id.x;
        output[wg * 3u + 0u] = shared_min[0];
        output[wg * 3u + 1u] = shared_max[0];
        output[wg * 3u + 2u] = shared_sum[0];
    }
}
`;

/**
 * Helper to finalize partial reductions produced by the reduce kernel.
 * Each workgroup produced [min, max, sum], laid out sequentially.
 */
export function finalizeReduction(
    partials: Float32Array,
    workgroupCount: number
): { min: number; max: number; sum: number } {
    let rmin = Infinity;
    let rmax = -Infinity;
    let rsum = 0;
    for (let i = 0; i < workgroupCount; i++) {
        rmin = Math.min(rmin, partials[i * 3 + 0]);
        rmax = Math.max(rmax, partials[i * 3 + 1]);
        rsum += partials[i * 3 + 2];
    }
    return { min: rmin, max: rmax, sum: rsum };
}
