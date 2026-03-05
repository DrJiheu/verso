import { mapTableColumns, tableToSeries, validateTableSchema } from '../../data/table_adapter';

describe('table adapter helpers', () => {
    it('maps row-table columns with schema and coercion', () => {
        const rows = [
            { t: '0', value: '1.5', label: 'a' },
            { t: '1', value: '2.5', label: 'b' },
            { t: '2', value: '3.5', label: 'c' }
        ];

        const mapped = mapTableColumns(rows, {
            mapping: { x: 't', y: 'value', group: 'label' },
            schema: {
                columns: [
                    { name: 'x', type: 'number', required: true },
                    { name: 'y', type: 'number', required: true },
                    { name: 'group', type: 'string', required: true }
                ]
            }
        });

        expect(mapped.rowCount).toBe(3);
        expect(mapped.droppedRows).toBe(0);
        expect(Array.from(mapped.numericColumns.x)).toEqual([0, 1, 2]);
        expect(Array.from(mapped.numericColumns.y)).toEqual([1.5, 2.5, 3.5]);
        expect(mapped.stringColumns.group).toEqual(['a', 'b', 'c']);
    });

    it('validates columnar table schema and surfaces errors', () => {
        const table = {
            time: ['0', '1', '2'],
            signal: ['1.0', 'oops', '3.0']
        };

        const check = validateTableSchema(table, {
            columns: [
                { name: 'x', type: 'number', required: true },
                { name: 'y', type: 'number', required: true }
            ]
        }, { x: 'time', y: 'signal' });

        expect(check.valid).toBe(false);
        expect(check.errors.length).toBeGreaterThan(0);
    });

    it('converts mapped table to x/y series', () => {
        const rows = [
            { ts: 0, price: 10 },
            { ts: 1, price: 11 },
            { ts: 2, price: 12 }
        ];
        const series = tableToSeries(rows, {
            x: 'x',
            y: 'y',
            mapping: { x: 'ts', y: 'price' },
            schema: {
                columns: [
                    { name: 'x', type: 'number', required: true },
                    { name: 'y', type: 'number', required: true }
                ]
            }
        });
        expect(Array.from(series.x)).toEqual([0, 1, 2]);
        expect(Array.from(series.y)).toEqual([10, 11, 12]);
    });
});
