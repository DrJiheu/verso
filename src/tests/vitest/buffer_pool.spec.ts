import { GrowableBuffer } from '../../core/buffer_pool';

type FakeBuffer = {
    destroy: ReturnType<typeof vi.fn>;
};

type FakeDevice = {
    queue: {
        writeBuffer: ReturnType<typeof vi.fn>;
        onSubmittedWorkDone: ReturnType<typeof vi.fn>;
    };
    createBuffer: ReturnType<typeof vi.fn>;
};

function createFakeDevice(): { device: FakeDevice; created: FakeBuffer[] } {
    const created: FakeBuffer[] = [];
    const device: FakeDevice = {
        queue: {
            writeBuffer: vi.fn(),
            onSubmittedWorkDone: vi.fn(async () => undefined)
        },
        createBuffer: vi.fn(() => {
            const buffer: FakeBuffer = { destroy: vi.fn() };
            created.push(buffer);
            return buffer as any;
        })
    };
    return { device, created };
}

describe('GrowableBuffer logical size tracking', () => {
    const prevGpuBufferUsage = (globalThis as any).GPUBufferUsage;

    beforeAll(() => {
        (globalThis as any).GPUBufferUsage = {
            COPY_DST: 1 << 0,
            VERTEX: 1 << 1
        };
    });

    afterAll(() => {
        (globalThis as any).GPUBufferUsage = prevGpuBufferUsage;
    });

    it('shrinks logical size on overwrite at offset 0 while retaining capacity', () => {
        const { device } = createFakeDevice();
        const usage = (globalThis as any).GPUBufferUsage.VERTEX;
        const gb = new GrowableBuffer(usage);

        gb.write(device as any, new Float32Array(10 * 7));
        expect(gb.getSize()).toBe(10 * 7 * 4);
        const capacityAfterLarge = gb.getCapacity();

        gb.write(device as any, new Float32Array(3 * 7));
        expect(gb.getSize()).toBe(3 * 7 * 4);
        expect(gb.getCapacity()).toBe(capacityAfterLarge);

        // Mirrors scatter instanceCount = getSize()/28 behavior.
        expect(Math.floor(gb.getSize() / 28)).toBe(3);
    });

    it('extends logical size for non-zero offset writes', () => {
        const { device } = createFakeDevice();
        const usage = (globalThis as any).GPUBufferUsage.VERTEX;
        const gb = new GrowableBuffer(usage);

        gb.write(device as any, new Uint8Array(8));
        expect(gb.getSize()).toBe(8);

        gb.write(device as any, new Uint8Array(4), 12);
        expect(gb.getSize()).toBe(16);
    });
});
