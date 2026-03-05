import fs from 'node:fs/promises';

function normalizeToken(token) {
    const cleaned = token.replace(/\s+/g, ' ').trim();
    if (!cleaned) return null;
    if (cleaned.startsWith('type ')) {
        const body = cleaned.slice(5).trim();
        if (!body) return null;
        const match = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(body);
        return {
            kind: 'type',
            name: match ? match[2] : body
        };
    }
    const match = /^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/.exec(cleaned);
    return {
        kind: 'value',
        name: match ? match[2] : cleaned
    };
}

export async function collectExports(indexPath) {
    const source = await fs.readFile(indexPath, 'utf8');
    const valueExports = new Set();
    const typeExports = new Set();

    const braceExports = source.matchAll(/export\s+(type\s+)?\{([\s\S]*?)\}\s+from\s+['"][^'"]+['"];/g);
    for (const match of braceExports) {
        const exportIsTypeOnly = Boolean(match[1]);
        const body = match[2];
        const tokens = body.split(',');
        for (const rawToken of tokens) {
            const parsed = normalizeToken(rawToken);
            if (!parsed) continue;
            if (exportIsTypeOnly || parsed.kind === 'type') {
                typeExports.add(parsed.name);
            } else {
                valueExports.add(parsed.name);
            }
        }
    }

    const directTypeExports = source.matchAll(/export\s+type\s+([A-Za-z0-9_$]+)\s*=/g);
    for (const match of directTypeExports) {
        typeExports.add(match[1]);
    }

    return {
        valueExports: [...valueExports].sort(),
        typeExports: [...typeExports].sort()
    };
}

export function diffSets(expected, actual) {
    const expectedSet = new Set(expected);
    const actualSet = new Set(actual);
    const missing = expected.filter((name) => !actualSet.has(name));
    const added = actual.filter((name) => !expectedSet.has(name));
    return { missing, added };
}
