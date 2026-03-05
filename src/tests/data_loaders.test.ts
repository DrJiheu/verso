import { parseCsv } from '../data/loaders';
import { recordTestFailure, recordTestSuccess } from './runtime';

function describe(name: string, fn: () => void): void {
    console.log(`\n[${name}]`);
    fn();
}

function it(name: string, fn: () => void): void {
    try {
        fn();
        recordTestSuccess();
        console.log(`  OK ${name}`);
    } catch (e) {
        recordTestFailure();
        console.error(`  FAIL ${name}`);
        console.error(`    ${e}`);
    }
}

function expect<T>(actual: T) {
    return {
        toBe(expected: T) {
            if (!Object.is(actual, expected)) {
                throw new Error(`Expected ${expected}, got ${actual}`);
            }
        }
    };
}

function defineDataLoaderTests(): void {
describe('CSV Loaders', () => {
    it('strips UTF-8 BOM from the first header cell', () => {
        const text = '\ufeffx,y\n1,2\n';
        const table = parseCsv(text);
        expect(table.headers[0]).toBe('x');
        expect(table.columns.x[0]).toBe(1);
    });

    it('parses quoted delimiters and escaped quotes', () => {
        const text = 'a,b,c\n1,"2,2",3\n4,"5""6",7\n';
        const table = parseCsv(text, { columns: ['a', 'c'] });
        expect(table.headers[0]).toBe('a');
        expect(table.columns.a[0]).toBe(1);
        expect(table.columns.c[0]).toBe(3);
        expect(table.rowCount).toBe(2);
    });

    it('skips comments and empty lines', () => {
        const text = '# comment\nx,y\n1,2\n\n3,4\n';
        const table = parseCsv(text);
        expect(table.rowCount).toBe(2);
        expect(table.columns.x[0]).toBe(1);
        expect(table.columns.y[1]).toBe(4);
    });

    it('computes rowCount from available selected columns', () => {
        const text = 'x,y\n1,2\n3,4\n';
        const table = parseCsv(text, { columns: ['missing', 'x'] });
        expect(table.columns.missing.length).toBe(0);
        expect(table.columns.x.length).toBe(2);
        expect(table.rowCount).toBe(2);
    });
});
}

export function runDataLoaderTests(): void {
    console.log('CSV loader tests');
    defineDataLoaderTests();
}
