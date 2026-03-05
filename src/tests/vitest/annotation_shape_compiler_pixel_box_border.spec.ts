import { AnnotationShapeCompiler } from '../../ui/annotation_shape_compiler';

describe('AnnotationShapeCompiler pixel-box fallback border', () => {
    it('draws border vertices when analytic AA is disabled', () => {
        const compiler = new AnnotationShapeCompiler() as any;
        const projection = compiler.buildProjection(
            { x: 0, y: 0, width: 200, height: 120 },
            { xmin: 0, xmax: 10, ymin: 0, ymax: 10 },
            200,
            120
        );

        const vertices: number[] = [];
        compiler.addPixelBoxVertices(vertices, {
            id: 'pb-1',
            type: 'pixel-box',
            x: 5,
            y: 5,
            ref: 'data',
            width: 40,
            height: 24,
            fillColor: [1, 0, 0, 1],
            borderColor: [0, 0, 1, 1],
            borderWidth: 4,
            boxStyle: 'square',
            useAnalytic: false
        }, projection);

        // Fill-only square is 6 vertices => 36 scalars (x,y,r,g,b,a).
        expect(vertices.length).toBeGreaterThan(36);

        let sawFill = false;
        let sawBorder = false;
        for (let i = 0; i + 5 < vertices.length; i += 6) {
            const r = vertices[i + 2];
            const g = vertices[i + 3];
            const b = vertices[i + 4];
            const a = vertices[i + 5];
            if (r === 1 && g === 0 && b === 0 && a === 1) sawFill = true;
            if (r === 0 && g === 0 && b === 1 && a === 1) sawBorder = true;
        }

        expect(sawFill).toBe(true);
        expect(sawBorder).toBe(true);
    });

    it('keeps fill-only geometry when border width is zero', () => {
        const compiler = new AnnotationShapeCompiler() as any;
        const projection = compiler.buildProjection(
            { x: 0, y: 0, width: 200, height: 120 },
            { xmin: 0, xmax: 10, ymin: 0, ymax: 10 },
            200,
            120
        );

        const vertices: number[] = [];
        compiler.addPixelBoxVertices(vertices, {
            id: 'pb-2',
            type: 'pixel-box',
            x: 5,
            y: 5,
            ref: 'data',
            width: 40,
            height: 24,
            fillColor: [1, 0, 0, 1],
            borderColor: [0, 0, 1, 1],
            borderWidth: 0,
            boxStyle: 'square',
            useAnalytic: false
        }, projection);

        expect(vertices.length).toBe(36);
    });

    it('snaps center only for non-rotated boxes (text/box move parity)', () => {
        const compiler = new AnnotationShapeCompiler() as any;
        const projection = compiler.buildProjection(
            { x: 0, y: 0, width: 200, height: 120 },
            { xmin: 0, xmax: 10, ymin: 0, ymax: 10 },
            200,
            120
        );

        const noRot = compiler.buildPixelBoxInstance({
            id: 'pb-snap-0',
            type: 'pixel-box',
            x: 5.23, // maps to 104.6 px
            y: 4.77, // maps to 62.76 px
            ref: 'data',
            width: 40,
            height: 24,
            fillColor: [1, 0, 0, 1],
            borderColor: [0, 0, 1, 1],
            borderWidth: 2,
            boxStyle: 'square',
            useAnalytic: true,
            rotation: 0
        }, projection);
        expect(noRot).not.toBeNull();
        expect(noRot[0]).toBe(105);
        expect(noRot[1]).toBe(63);

        const rot = compiler.buildPixelBoxInstance({
            id: 'pb-snap-1',
            type: 'pixel-box',
            x: 5.23,
            y: 4.77,
            ref: 'data',
            width: 40,
            height: 24,
            fillColor: [1, 0, 0, 1],
            borderColor: [0, 0, 1, 1],
            borderWidth: 2,
            boxStyle: 'square',
            useAnalytic: true,
            rotation: 15
        }, projection);
        expect(rot).not.toBeNull();
        expect(rot[0]).toBeCloseTo(104.6, 5);
        expect(rot[1]).toBeCloseTo(62.76, 5);
    });
});
