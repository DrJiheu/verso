import { Observable } from '../../reactive/observable';
import { StreamingSeries, seriesFromCsv } from '../../data/streaming';

describe('StreamingSeries', () => {
    it('keeps only last N samples in insertion order', () => {
        const s = new StreamingSeries(3);
        s.append(1, 10);
        s.append(2, 20);
        s.append(3, 30);
        s.append(4, 40);

        const out = s.toArrays();
        expect(Array.from(out.x)).toEqual([2, 3, 4]);
        expect(Array.from(out.y)).toEqual([20, 30, 40]);
        expect(s.length).toBe(3);
    });

    it('supports batch append and observable sync', () => {
        const s = new StreamingSeries(4);
        s.appendBatch([0, 1, 2], [10, 11, 12]);
        s.appendBatch([3, 4], [13, 14]);

        const xObs = new Observable(new Float32Array(0));
        const yObs = new Observable(new Float32Array(0));
        s.syncToObservables(xObs, yObs);

        expect(Array.from(xObs.get())).toEqual([1, 2, 3, 4]);
        expect(Array.from(yObs.get())).toEqual([11, 12, 13, 14]);
    });
});

describe('seriesFromCsv', () => {
    it('extracts x/y columns by name', () => {
        const table = {
            headers: ['t', 'value'],
            rowCount: 3,
            columns: {
                t: new Float32Array([0, 1, 2]),
                value: new Float32Array([10, 20, 30])
            }
        };

        const series = seriesFromCsv(table, 't', 'value');
        expect(Array.from(series.x)).toEqual([0, 1, 2]);
        expect(Array.from(series.y)).toEqual([10, 20, 30]);
    });

    it('throws for missing columns', () => {
        const table = {
            headers: ['t'],
            rowCount: 1,
            columns: {
                t: new Float32Array([0])
            }
        };
        expect(() => seriesFromCsv(table as any, 't', 'value')).toThrow();
    });
});
