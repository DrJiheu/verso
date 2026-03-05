import { createDebugBuffer } from './gpu_debug';

export function createBuffer(
    device: GPUDevice,
    data: Float32Array | Uint16Array | Uint32Array,
    usage: GPUBufferUsageFlags,
    label?: string
): GPUBuffer {
    const buffer = createDebugBuffer(device, {
        label,
        size: data.byteLength,
        usage: usage | GPUBufferUsage.COPY_DST, // Always allow copy_dst for updates
        mappedAtCreation: true
    }, label);

    // Copy data
    if (data instanceof Float32Array) {
        new Float32Array(buffer.getMappedRange()).set(data);
    } else if (data instanceof Uint16Array) {
        new Uint16Array(buffer.getMappedRange()).set(data);
    } else if (data instanceof Uint32Array) {
        new Uint32Array(buffer.getMappedRange()).set(data);
    }

    buffer.unmap();
    return buffer;
}

export function createUniformBuffer(
    device: GPUDevice,
    sizeBytes: number,
    label?: string
): GPUBuffer {
    return createDebugBuffer(device, {
        label,
        size: sizeBytes,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    }, label);
}

export function writeTextureR32Float(
    device: GPUDevice,
    texture: GPUTexture,
    data: Float32Array,
    width: number,
    height: number
): void {
    const bytesPerRow = width * 4;
    const alignedBytesPerRow = Math.ceil(bytesPerRow / 256) * 256;

    if (alignedBytesPerRow === bytesPerRow) {
        device.queue.writeTexture(
            { texture },
            data as unknown as GPUAllowSharedBufferSource,
            { bytesPerRow, rowsPerImage: height },
            { width, height }
        );
        return;
    }

    const alignedFloatsPerRow = alignedBytesPerRow / 4;
    const padded = new Float32Array(alignedFloatsPerRow * height);
    for (let row = 0; row < height; row++) {
        const srcStart = row * width;
        const srcEnd = srcStart + width;
        const dstStart = row * alignedFloatsPerRow;
        padded.set(data.subarray(srcStart, srcEnd), dstStart);
    }

    device.queue.writeTexture(
        { texture },
        padded as unknown as GPUAllowSharedBufferSource,
        { bytesPerRow: alignedBytesPerRow, rowsPerImage: height },
        { width, height }
    );
}

export function writeTextureRGBA8(
    device: GPUDevice,
    texture: GPUTexture,
    data: Uint8Array,
    width: number,
    height: number
): void {
    const bytesPerRow = width * 4;
    const alignedBytesPerRow = Math.ceil(bytesPerRow / 256) * 256;

    if (alignedBytesPerRow === bytesPerRow) {
        device.queue.writeTexture(
            { texture },
            data as unknown as GPUAllowSharedBufferSource,
            { bytesPerRow, rowsPerImage: height },
            { width, height }
        );
        return;
    }

    const padded = new Uint8Array(alignedBytesPerRow * height);
    for (let row = 0; row < height; row++) {
        const srcStart = row * bytesPerRow;
        const srcEnd = srcStart + bytesPerRow;
        const dstStart = row * alignedBytesPerRow;
        padded.set(data.subarray(srcStart, srcEnd), dstStart);
    }

    device.queue.writeTexture(
        { texture },
        padded as unknown as GPUAllowSharedBufferSource,
        { bytesPerRow: alignedBytesPerRow, rowsPerImage: height },
        { width, height }
    );
}
