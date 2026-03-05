/**
 * GPU Compute Pipeline
 *
 * Generic compute dispatch infrastructure for WebGPU compute shaders.
 * Manages pipeline lifecycle, bind groups, storage buffers, and readback.
 */

import { getOrCreateShaderModule } from '../core/shader_cache';

/** Descriptor for a storage buffer bound to a compute shader. */
export interface StorageBufferDesc {
    /** Binding index in the bind group layout. */
    binding: number;
    /** The GPU buffer to bind. */
    buffer: GPUBuffer;
    /** Offset into the buffer (default: 0). */
    offset?: number;
    /** Size in bytes to bind (default: entire buffer from offset). */
    size?: number;
}

/** Descriptor for a uniform buffer bound to a compute shader. */
export interface UniformBufferDesc {
    /** Binding index in the bind group layout. */
    binding: number;
    /** The GPU buffer to bind. */
    buffer: GPUBuffer;
    /** Offset into the buffer (default: 0). */
    offset?: number;
    /** Size in bytes to bind (default: entire buffer from offset). */
    size?: number;
}

export interface ComputeDispatchOpts {
    /** WGSL compute shader source code. */
    code: string;
    /** Entry point function name (default: 'main'). */
    entryPoint?: string;
    /** Label for debugging in GPU profilers. */
    label?: string;
    /** Storage buffer bindings (read-only and read-write). */
    storageBuffers?: StorageBufferDesc[];
    /** Uniform buffer bindings. */
    uniformBuffers?: UniformBufferDesc[];
    /** Workgroup count for dispatch [x, y, z]. */
    workgroupCount: [number, number, number];
}

/**
 * Create a storage buffer for compute use.
 */
export function createStorageBuffer(
    device: GPUDevice,
    data: Float32Array | Uint32Array | Int32Array,
    label?: string,
    usage: GPUBufferUsageFlags = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
): GPUBuffer {
    const buffer = device.createBuffer({
        label: label ?? 'ComputeStorageBuffer',
        size: data.byteLength,
        usage,
        mappedAtCreation: true
    });
    const mapped = buffer.getMappedRange();
    if (data instanceof Float32Array) {
        new Float32Array(mapped).set(data);
    } else if (data instanceof Uint32Array) {
        new Uint32Array(mapped).set(data);
    } else {
        new Int32Array(mapped).set(data);
    }
    buffer.unmap();
    return buffer;
}

/**
 * Create an empty storage buffer for compute output.
 */
export function createOutputBuffer(
    device: GPUDevice,
    byteLength: number,
    label?: string
): GPUBuffer {
    return device.createBuffer({
        label: label ?? 'ComputeOutputBuffer',
        size: byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC
    });
}

/**
 * Create a uniform buffer from typed array data.
 */
export function createUniformBuffer(
    device: GPUDevice,
    data: Float32Array | Uint32Array,
    label?: string
): GPUBuffer {
    const buffer = device.createBuffer({
        label: label ?? 'ComputeUniformBuffer',
        size: data.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        mappedAtCreation: true
    });
    const mapped = buffer.getMappedRange();
    if (data instanceof Float32Array) {
        new Float32Array(mapped).set(data);
    } else {
        new Uint32Array(mapped).set(data);
    }
    buffer.unmap();
    return buffer;
}

/**
 * Dispatch a compute shader and optionally read back results.
 *
 * This is the core function for GPU compute. It creates (or caches) the
 * compute pipeline, builds bind groups, dispatches workgroups, and
 * optionally copies results to a readback buffer.
 */
export async function dispatchCompute(
    device: GPUDevice,
    opts: ComputeDispatchOpts
): Promise<void> {
    const entryPoint = opts.entryPoint ?? 'main';
    const label = opts.label ?? 'ComputeDispatch';

    const shaderModule = getOrCreateShaderModule(device, opts.code, `${label}.shader`);

    // Build bind group layout entries
    const layoutEntries: GPUBindGroupLayoutEntry[] = [];
    const groupEntries: GPUBindGroupEntry[] = [];

    for (const sb of opts.storageBuffers ?? []) {
        layoutEntries.push({
            binding: sb.binding,
            visibility: GPUShaderStage.COMPUTE,
            buffer: { type: 'storage' }
        });
        groupEntries.push({
            binding: sb.binding,
            resource: {
                buffer: sb.buffer,
                offset: sb.offset ?? 0,
                size: sb.size
            }
        });
    }

    for (const ub of opts.uniformBuffers ?? []) {
        layoutEntries.push({
            binding: ub.binding,
            visibility: GPUShaderStage.COMPUTE,
            buffer: { type: 'uniform' }
        });
        groupEntries.push({
            binding: ub.binding,
            resource: {
                buffer: ub.buffer,
                offset: ub.offset ?? 0,
                size: ub.size
            }
        });
    }

    const bindGroupLayout = device.createBindGroupLayout({
        label: `${label}.bindGroupLayout`,
        entries: layoutEntries
    });

    const pipelineLayout = device.createPipelineLayout({
        label: `${label}.pipelineLayout`,
        bindGroupLayouts: [bindGroupLayout]
    });

    const pipeline = device.createComputePipeline({
        label: `${label}.pipeline`,
        layout: pipelineLayout,
        compute: {
            module: shaderModule,
            entryPoint
        }
    });

    const bindGroup = device.createBindGroup({
        label: `${label}.bindGroup`,
        layout: bindGroupLayout,
        entries: groupEntries
    });

    const encoder = device.createCommandEncoder({ label: `${label}.encoder` });
    const pass = encoder.beginComputePass({ label: `${label}.pass` });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(...opts.workgroupCount);
    pass.end();
    device.queue.submit([encoder.finish()]);
}

/**
 * Read back data from a GPU buffer into a typed array.
 */
export async function readbackBuffer(
    device: GPUDevice,
    sourceBuffer: GPUBuffer,
    byteLength: number
): Promise<Float32Array> {
    const readBuffer = device.createBuffer({
        label: 'ComputeReadback',
        size: byteLength,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
    });

    const encoder = device.createCommandEncoder({ label: 'ComputeReadback.encoder' });
    encoder.copyBufferToBuffer(sourceBuffer, 0, readBuffer, 0, byteLength);
    device.queue.submit([encoder.finish()]);

    await readBuffer.mapAsync(GPUMapMode.READ);
    const result = new Float32Array(readBuffer.getMappedRange().slice(0));
    readBuffer.unmap();
    readBuffer.destroy();

    return result;
}

/**
 * Convenience: dispatch compute and read back a storage buffer's results.
 */
export async function dispatchAndReadback(
    device: GPUDevice,
    opts: ComputeDispatchOpts,
    outputBuffer: GPUBuffer,
    outputByteLength: number
): Promise<Float32Array> {
    await dispatchCompute(device, opts);
    return readbackBuffer(device, outputBuffer, outputByteLength);
}
