import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const GROUP_HEADINGS = [
    '## Stroke & appearance',
    '## Fill & marker',
    '## Color mapping',
    '## Geometry & transforms',
    '## Rendering & visibility',
    '## Interaction',
    '## Plot metadata & layout'
];

const PLOT_KINDS = [
    'lines',
    'scatter',
    'bars',
    'hist',
    'band',
    'heatmap',
    'contour',
    'contourf',
    'surface2d',
    'quiver',
    'streamplot',
    'errorbars',
    'step',
    'datashader',
    'image',
    'hexbin',
    'voronoiplot',
    'density1d',
    'density2d',
    'boxplot',
    'violin',
    'rug',
    'strip',
    'beeswarmLite',
    'candlestick',
    'stackedArea',
    'scatter3d',
    'line3d',
    'mesh3d',
    'meshinstances3d',
    'surface3d',
    'volume3d',
    'isosurface3d'
] as const;

describe('phase25f docs parity coverage', () => {
    it('has parity-matrix rows for every PlotKind', async () => {
        const matrixPath = join(ROOT, 'docs', 'OPTION_PARITY_MATRIX.md');
        const text = await readFile(matrixPath, 'utf8');
        const rows = new Set(
            text
                .split(/\r?\n/)
                .filter((line: string) => line.startsWith('| `'))
                .map((line: string) => {
                    const cols = line.split('|').map((c: string) => c.trim()).filter((c: string) => c.length > 0);
                    return cols[0]?.replaceAll('`', '') ?? '';
                })
                .filter((k: string) => k.length > 0)
        );
        for (const kind of PLOT_KINDS) {
            expect(rows.has(kind)).toBe(true);
        }
    });

    it('ships a per-plot docs page with grouped option tables and focused demo', async () => {
        const docsDir = join(ROOT, 'docs', 'plots');
        const indexPath = join(docsDir, 'README.md');
        const indexText = await readFile(indexPath, 'utf8');

        for (const kind of PLOT_KINDS) {
            const pagePath = join(docsDir, `${kind}.md`);
            const text = await readFile(pagePath, 'utf8');
            expect(text).toContain(`PlotKind: \`${kind}\``);
            expect(text).toContain('## Focused Demo');
            expect(text).toContain('## Option Groups');
            for (const heading of GROUP_HEADINGS) {
                expect(text).toContain(heading);
            }
            expect(indexText).toContain(`./${kind}.md`);
        }
    });
});
