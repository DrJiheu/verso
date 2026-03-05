import { uniformByteSize } from '../core/uniform_layout';
import { recordTestFailure, recordTestSuccess } from './runtime';

export function runUniformLayoutTests(): void {
    console.log('âœ… Uniform layout tests');

    const cases = [
        { floats: 1, expected: 16 },
        { floats: 2, expected: 16 },
        { floats: 3, expected: 16 },
        { floats: 4, expected: 16 },
        { floats: 5, expected: 32 },
        { floats: 8, expected: 32 },
        { floats: 9, expected: 48 },
        { floats: 16, expected: 64 }
    ];

    for (const { floats, expected } of cases) {
        const actual = uniformByteSize(floats);
        if (actual !== expected) {
            recordTestFailure();
            throw new Error(`[UniformLayout] expected ${expected} for ${floats} floats, got ${actual}`);
        }
        recordTestSuccess();
    }
}
