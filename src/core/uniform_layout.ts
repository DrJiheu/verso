import { getDebugConfig } from './config';

const ALIGN_BYTES = 16;
const FLOAT_BYTES = 4;

export function alignTo(value: number, alignment: number = ALIGN_BYTES): number {
    return Math.ceil(value / alignment) * alignment;
}

export function uniformByteSize(floatCount: number): number {
    return alignTo(floatCount * FLOAT_BYTES, ALIGN_BYTES);
}

export function assertUniformByteSize(name: string, floatCount: number, actualBytes: number): void {
    const expected = uniformByteSize(floatCount);
    const debug = getDebugConfig();
    if (!debug.validation) return;
    if (actualBytes < expected) {
        throw new Error(`[UniformLayout] ${name} size too small: expected at least ${expected} bytes, got ${actualBytes}`);
    }
    if (actualBytes % ALIGN_BYTES !== 0) {
        throw new Error(`[UniformLayout] ${name} size misaligned: got ${actualBytes} bytes (align ${ALIGN_BYTES})`);
    }
}
