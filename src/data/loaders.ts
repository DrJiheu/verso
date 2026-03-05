export interface CsvParseOptions {
    delimiter?: string;
    comment?: string;
    hasHeader?: boolean;
    columns?: string[];
    trim?: boolean;
    skipEmpty?: boolean;
}

export interface CsvTable {
    headers: string[];
    columns: Record<string, Float32Array>;
    rowCount: number;
}

type CsvRow = string[];

function stripUtf8Bom(text: string): string {
    if (text.charCodeAt(0) === 0xfeff) {
        return text.slice(1);
    }
    return text;
}

function parseCsvRows(text: string, delimiter: string, quote: string): CsvRow[] {
    const rows: CsvRow[] = [];
    let row: string[] = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        if (inQuotes) {
            if (ch === quote) {
                const next = text[i + 1];
                if (next === quote) {
                    field += quote;
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
            continue;
        }

        if (ch === quote) {
            inQuotes = true;
            continue;
        }
        if (ch === delimiter) {
            row.push(field);
            field = '';
            continue;
        }
        if (ch === '\n') {
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
            continue;
        }
        if (ch === '\r') {
            if (text[i + 1] === '\n') {
                i++;
            }
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
            continue;
        }
        field += ch;
    }

    if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
    }

    return rows;
}

function normalizeRow(row: CsvRow, trim: boolean): CsvRow {
    if (!trim) return row;
    return row.map((cell) => cell.trim());
}

export function parseCsv(text: string, options: CsvParseOptions = {}): CsvTable {
    const delimiter = options.delimiter ?? ',';
    const comment = options.comment ?? '#';
    const hasHeader = options.hasHeader ?? true;
    const trim = options.trim ?? true;
    const skipEmpty = options.skipEmpty ?? true;
    const quote = '"';

    const rows = parseCsvRows(stripUtf8Bom(text), delimiter, quote)
        .map((row) => normalizeRow(row, trim))
        .filter((row) => {
            if (row.length === 0) return false;
            const joined = row.join('');
            if (skipEmpty && joined.trim().length === 0) return false;
            const first = (row[0] ?? '').trim();
            const restEmpty = row.slice(1).every((cell) => cell.trim().length === 0);
            if (first.startsWith(comment) && restEmpty) return false;
            return true;
        });

    if (rows.length === 0) {
        return { headers: [], columns: {}, rowCount: 0 };
    }

    let headers: string[] = [];
    let startIndex = 0;
    if (hasHeader) {
        headers = rows[0];
        startIndex = 1;
    } else {
        if (options.columns && options.columns.length > 0) {
            headers = options.columns.slice();
        } else {
            const first = rows[0];
            headers = first.map((_, idx) => `col${idx}`);
        }
    }

    const selected = options.columns ?? headers;
    const headerIndex = new Map<string, number>();
    headers.forEach((h, idx) => headerIndex.set(h, idx));

    const numericColumns: Record<string, number[]> = {};
    for (const name of selected) {
        numericColumns[name] = [];
    }

    for (let i = startIndex; i < rows.length; i++) {
        const parts = rows[i];
        for (const name of selected) {
            const idx = headerIndex.get(name);
            if (idx === undefined) continue;
            const raw = parts[idx] ?? '';
            const value = raw.length > 0 ? Number.parseFloat(raw) : NaN;
            numericColumns[name].push(Number.isFinite(value) ? value : NaN);
        }
    }

    const columns: Record<string, Float32Array> = {};
    for (const name of Object.keys(numericColumns)) {
        columns[name] = new Float32Array(numericColumns[name]);
    }

    const rowCount = Object.values(columns).reduce((max, col) => Math.max(max, col.length), 0);
    return { headers, columns, rowCount };
}

export async function loadCsv(url: string, options: CsvParseOptions = {}): Promise<CsvTable> {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to load CSV (${response.status}): ${url}`);
    }
    const text = await response.text();
    return parseCsv(text, options);
}
