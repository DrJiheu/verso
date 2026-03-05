import type { SeriesColumns } from './streaming';

export type TableInput = Array<Record<string, unknown>> | Record<string, ArrayLike<unknown>>;
export type TableColumnType = 'number' | 'string';

export interface TableSchemaColumn {
    name: string;
    type: TableColumnType;
    required?: boolean;
}

export interface TableSchema {
    columns: TableSchemaColumn[];
}

export interface TableMapOptions {
    schema?: TableSchema;
    mapping?: Record<string, string>;
    coerceNumbers?: boolean;
    dropInvalidRows?: boolean;
}

export interface MappedTableResult {
    rowCount: number;
    droppedRows: number;
    numericColumns: Record<string, Float32Array>;
    stringColumns: Record<string, string[]>;
    errors: string[];
}

export interface TableValidationResult {
    valid: boolean;
    rowCount: number;
    errors: string[];
}

export interface TableToSeriesOptions extends TableMapOptions {
    x: string;
    y: string;
}

function toRowTable(input: TableInput): Array<Record<string, unknown>> {
    if (Array.isArray(input)) return input;
    const keys = Object.keys(input);
    if (keys.length === 0) return [];

    let rowCount = 0;
    for (const key of keys) {
        rowCount = Math.max(rowCount, input[key].length);
    }

    const rows: Array<Record<string, unknown>> = new Array(rowCount);
    for (let i = 0; i < rowCount; i++) {
        const row: Record<string, unknown> = {};
        for (const key of keys) {
            row[key] = input[key][i];
        }
        rows[i] = row;
    }
    return rows;
}

function inferSchema(rows: Array<Record<string, unknown>>, mapping: Record<string, string>): TableSchema {
    const first = rows[0] ?? {};
    const targets = Object.keys(mapping).length > 0 ? Object.keys(mapping) : Object.keys(first);
    return {
        columns: targets.map((name) => ({ name, type: 'number', required: false }))
    };
}

function parseNumber(value: unknown, coerce: boolean): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (!coerce) return null;
    if (typeof value === 'string') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return null;
}

function parseString(value: unknown): string | null {
    if (typeof value === 'string') return value;
    if (value == null) return null;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return null;
}

export function mapTableColumns(input: TableInput, options: TableMapOptions = {}): MappedTableResult {
    const rows = toRowTable(input);
    const mapping = options.mapping ?? {};
    const coerceNumbers = options.coerceNumbers !== false;
    const dropInvalidRows = options.dropInvalidRows !== false;
    const schema = options.schema ?? inferSchema(rows, mapping);

    const numericBuckets = new Map<string, number[]>();
    const stringBuckets = new Map<string, string[]>();
    for (const col of schema.columns) {
        if (col.type === 'number') numericBuckets.set(col.name, []);
        else stringBuckets.set(col.name, []);
    }

    let droppedRows = 0;
    const errors: string[] = [];
    let acceptedRows = 0;

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
        const row = rows[rowIndex];
        let invalid = false;
        const stagedNumeric = new Map<string, number>();
        const stagedString = new Map<string, string>();

        for (const col of schema.columns) {
            const sourceKey = mapping[col.name] ?? col.name;
            const raw = row[sourceKey];

            if (raw === undefined || raw === null || raw === '') {
                if (col.required) {
                    invalid = true;
                    errors.push(`Row ${rowIndex}: missing required column "${sourceKey}"`);
                } else if (col.type === 'number') {
                    stagedNumeric.set(col.name, Number.NaN);
                } else {
                    stagedString.set(col.name, '');
                }
                continue;
            }

            if (col.type === 'number') {
                const value = parseNumber(raw, coerceNumbers);
                if (value === null) {
                    invalid = true;
                    errors.push(`Row ${rowIndex}: expected numeric column "${sourceKey}"`);
                    continue;
                }
                stagedNumeric.set(col.name, value);
            } else {
                const value = parseString(raw);
                if (value === null) {
                    invalid = true;
                    errors.push(`Row ${rowIndex}: expected string column "${sourceKey}"`);
                    continue;
                }
                stagedString.set(col.name, value);
            }
        }

        if (invalid && dropInvalidRows) {
            droppedRows += 1;
            continue;
        }

        for (const [key, bucket] of numericBuckets.entries()) {
            bucket.push(stagedNumeric.get(key) ?? Number.NaN);
        }
        for (const [key, bucket] of stringBuckets.entries()) {
            bucket.push(stagedString.get(key) ?? '');
        }
        acceptedRows += 1;
    }

    const numericColumns: Record<string, Float32Array> = {};
    for (const [key, values] of numericBuckets.entries()) {
        numericColumns[key] = new Float32Array(values);
    }

    const stringColumns: Record<string, string[]> = {};
    for (const [key, values] of stringBuckets.entries()) {
        stringColumns[key] = values;
    }

    return {
        rowCount: acceptedRows,
        droppedRows,
        numericColumns,
        stringColumns,
        errors
    };
}

export function validateTableSchema(input: TableInput, schema: TableSchema, mapping: Record<string, string> = {}): TableValidationResult {
    const mapped = mapTableColumns(input, {
        schema,
        mapping,
        dropInvalidRows: false
    });
    return {
        valid: mapped.errors.length === 0,
        rowCount: mapped.rowCount,
        errors: mapped.errors
    };
}

export function tableToSeries(input: TableInput, options: TableToSeriesOptions): SeriesColumns {
    const result = mapTableColumns(input, options);
    const x = result.numericColumns[options.x];
    const y = result.numericColumns[options.y];
    if (!x || !y) {
        throw new Error(`Mapped table is missing numeric columns "${options.x}" and/or "${options.y}"`);
    }
    return { x, y };
}
