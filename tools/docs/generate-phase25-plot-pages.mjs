import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const MATRIX_PATH = path.join(ROOT, 'docs', 'OPTION_PARITY_MATRIX.md');
const OUT_DIR = path.join(ROOT, 'docs', 'plots');

const GROUP_COLUMNS = [
    'Stroke & appearance',
    'Fill & marker',
    'Color mapping',
    'Geometry & transforms',
    'Rendering & visibility',
    'Interaction',
    'Metadata & layout'
];

const GROUP_OPTION_TABLES = {
    'Stroke & appearance': [
        ['color', 'Color', 'Primary stroke/tint color.'],
        ['linewidth', 'number', 'Stroke width for line-like primitives.'],
        ['linestyle', 'string', 'Stroke pattern for line-like plots.']
    ],
    'Fill & marker': [
        ['fillcolor', 'Color', 'Primary fill color for area/cell/marker fills.'],
        ['marker', 'string', 'Marker glyph for point-like plots.'],
        ['markersize', 'number', 'Marker size alias for point-like plots.']
    ],
    'Color mapping': [
        ['colormap', 'ColormapName', 'Scalar-to-color mapping palette.'],
        ['colorrange / vmin / vmax', '[number, number] | number', 'Scalar normalization range controls.'],
        ['lowclip / highclip / nan_color', 'Color', 'Out-of-range and NaN override colors.']
    ],
    'Geometry & transforms': [
        ['model / space', 'transform options', 'Object-space or projection-space transform controls.'],
        ['depth_shift', 'number', 'Depth-bias control for overlay ordering.'],
        ['clip / clip_planes', 'clip options', 'Spatial clipping controls when supported.']
    ],
    'Rendering & visibility': [
        ['visible', 'boolean', 'Visibility toggle.'],
        ['transparency', 'boolean', 'Enable transparency-aware blending mode.'],
        ['overdraw / fxaa', 'boolean', 'Rasterization and edge-smoothing controls.']
    ],
    Interaction: [
        ['inspectable', 'boolean', 'Enable/disable picker/tooltip participation.'],
        ['inspector_label', 'string | fn', 'Custom inspector label formatter.'],
        ['inspector_hover / inspector_clear', 'fn', 'Inspector hover lifecycle callbacks.']
    ],
    'Metadata & layout': [
        ['label / name', 'string', 'Legend and inspector display name controls.'],
        ['zorder / zOrder', 'number', 'Draw-order override aliases.'],
        ['axis / figure / cycle / legendgroup', 'layout options', 'Plot placement and grouping metadata.']
    ]
};

const PLOT_META = {
    lines: { title: 'Lines', builder: 'addLine', lowLevel: 'lines', args: 'x, y', section: 'Core 2D' },
    scatter: { title: 'Scatter', builder: 'addScatter', lowLevel: 'scatter', args: 'x, y', section: 'Core 2D' },
    bars: { title: 'Bars', builder: 'addBars', lowLevel: 'bars', args: 'x, y', section: 'Core 2D' },
    hist: { title: 'Histogram', builder: 'addHist', lowLevel: 'hist', args: 'values', section: 'Core 2D' },
    band: { title: 'Band', builder: 'addBand', lowLevel: 'band', args: 'x, y1, y2', section: 'Core 2D' },
    heatmap: { title: 'Heatmap', builder: 'addHeatmap', lowLevel: 'heatmap', args: 'values, opts', section: 'Field/Raster/Vector' },
    contour: { title: 'Contour', builder: 'addContour', lowLevel: 'contour', args: 'values, opts', section: 'Field/Raster/Vector' },
    contourf: { title: 'Contourf', builder: 'addContourf', lowLevel: 'contourf', args: 'values, opts', section: 'Field/Raster/Vector' },
    surface2d: { title: 'Surface2D', builder: 'addSurface2D', lowLevel: 'surface2d', args: 'values, opts', section: 'Field/Raster/Vector' },
    quiver: { title: 'Quiver', builder: 'addQuiver', lowLevel: 'quiver', args: 'x, y, u, v', section: 'Field/Raster/Vector' },
    streamplot: { title: 'Streamplot', builder: 'addStreamplot', lowLevel: 'streamplot', args: 'u, v, opts', section: 'Field/Raster/Vector' },
    errorbars: { title: 'Errorbars', builder: 'addErrorbars', lowLevel: 'errorbars', args: 'x, y, opts', section: 'Core 2D' },
    step: { title: 'Step', builder: 'addStep', lowLevel: 'step', args: 'x, y, opts', section: 'Core 2D' },
    datashader: { title: 'Datashader', builder: 'addDatashader', lowLevel: 'datashader', args: 'x, y, opts', section: 'Field/Raster/Vector' },
    image: { title: 'Image', builder: 'addImage', lowLevel: 'image', args: 'rgba, opts', section: 'Field/Raster/Vector' },
    hexbin: { title: 'Hexbin', builder: 'addHexbin', lowLevel: 'hexbin', args: 'x, y, opts', section: 'Field/Raster/Vector' },
    voronoiplot: { title: 'Voronoi Plot', builder: 'addVoronoiPlot', lowLevel: 'voronoiplot', args: 'x, y, opts', section: 'Statistical/Distribution' },
    density1d: { title: 'Density1D', builder: 'addDensity1D', lowLevel: 'density1d', args: 'values, opts', section: 'Statistical/Distribution' },
    density2d: { title: 'Density2D', builder: 'addDensity2D', lowLevel: 'density2d', args: 'x, y, opts', section: 'Statistical/Distribution' },
    boxplot: { title: 'BoxPlot', builder: 'addBoxPlot', lowLevel: 'boxplot', args: 'centers, groups, opts', section: 'Statistical/Distribution' },
    violin: { title: 'Violin', builder: 'addViolin', lowLevel: 'violin', args: 'centers, groups, opts', section: 'Statistical/Distribution' },
    rug: { title: 'Rug', builder: 'addRug', lowLevel: 'rug', args: 'values, opts', section: 'Statistical/Distribution' },
    strip: { title: 'Strip', builder: 'addStrip', lowLevel: 'strip', args: 'centers, samples, opts', section: 'Statistical/Distribution' },
    beeswarmLite: { title: 'BeeswarmLite', builder: 'addBeeswarmLite', lowLevel: 'beeswarmLite', args: 'centers, samples, opts', section: 'Statistical/Distribution' },
    candlestick: { title: 'Candlestick', builder: 'addCandlestick', lowLevel: 'candlestick', args: 'x, open, high, low, close, opts', section: 'Core 2D' },
    stackedArea: { title: 'StackedArea', builder: 'addStackedArea', lowLevel: 'stackedArea', args: 'x, ys, opts', section: 'Core 2D' },
    scatter3d: { title: 'Scatter3D', builder: 'addScatter3D', lowLevel: 'scatter3d', args: 'x, y, z, opts', section: '3D' },
    line3d: { title: 'Line3D', builder: 'addLine3D', lowLevel: 'line3d', args: 'x, y, z, opts', section: '3D' },
    mesh3d: { title: 'Mesh3D', builder: 'addMesh3D', lowLevel: 'mesh3d', args: 'vertices, indices, opts', section: '3D' },
    meshinstances3d: { title: 'MeshInstances3D', builder: 'addMeshInstances3D', lowLevel: 'meshInstances3d', args: 'vertices, indices, instances, opts', section: '3D' },
    surface3d: { title: 'Surface3D', builder: 'addSurface3D', lowLevel: 'surface3d', args: 'values, opts', section: '3D' },
    volume3d: { title: 'Volume3D', builder: 'addVolume', lowLevel: 'volume3d', args: 'voxels, opts', section: '3D' },
    isosurface3d: { title: 'IsoSurface3D', builder: 'addIsoSurface', lowLevel: 'isosurface3d', args: 'voxels, opts', section: '3D' }
};

function parseMatrixRows(text) {
    const lines = text.split(/\r?\n/);
    const rows = [];
    for (const line of lines) {
        if (!line.startsWith('| `')) continue;
        const cols = line.split('|').map((c) => c.trim()).filter((c) => c.length > 0);
        if (cols.length < 8) continue;
        const kind = cols[0].replaceAll('`', '');
        const statuses = cols.slice(1, 8);
        rows.push({ kind, statuses });
    }
    return rows;
}

function headingForGroup(group) {
    if (group === 'Metadata & layout') return 'Plot metadata & layout';
    return group;
}

function markdownTable(rows) {
    const header = '| Option | Type | Notes |\n|---|---|---|';
    const body = rows.map((r) => `| \`${r[0]}\` | \`${r[1]}\` | ${r[2]} |`).join('\n');
    return `${header}\n${body}`;
}

function focusedDemo(kind, meta, statusesByGroup) {
    const optionLines = [];
    if (statusesByGroup['Stroke & appearance'] !== 'n/a') {
        optionLines.push('    color: "#2563eb",');
        optionLines.push('    linewidth: 2,');
    }
    if (statusesByGroup['Fill & marker'] !== 'n/a') {
        optionLines.push('    marker: "circle",');
        optionLines.push('    markersize: 5,');
    }
    if (statusesByGroup['Color mapping'] !== 'n/a') {
        optionLines.push('    colormap: "viridis",');
        optionLines.push('    colorrange: [0, 1],');
    }
    if (statusesByGroup['Geometry & transforms'] !== 'n/a') {
        optionLines.push('    depth_shift: 0,');
    }
    if (statusesByGroup['Rendering & visibility'] !== 'n/a') {
        optionLines.push('    visible: true,');
        optionLines.push('    transparency: false,');
    }
    if (statusesByGroup.Interaction !== 'n/a') {
        optionLines.push('    inspectable: true,');
        optionLines.push('    inspector_label: (ctx) => `idx=${ctx.index}`,');
    }
    if (statusesByGroup['Metadata & layout'] !== 'n/a') {
        optionLines.push(`    label: "${meta.title} Demo",`);
        optionLines.push('    zorder: 3,');
    }
    if (optionLines.length === 0) {
        optionLines.push('    label: "Demo",');
        optionLines.push('    visible: true,');
    }

    const args = meta.args.includes('opts') ? meta.args.replace(', opts', '') : meta.args;
    return [
        '```ts',
        'chart.addAxis((ax) => {',
        `  ax.${meta.builder}(${args}, {`,
        ...optionLines,
        '  });',
        '});',
        '```'
    ].join('\n');
}

function pageContent(kind, statuses) {
    const meta = PLOT_META[kind] ?? {
        title: kind,
        builder: `add${kind}`,
        lowLevel: kind,
        args: '...',
        section: 'Uncategorized'
    };
    const statusesByGroup = Object.fromEntries(GROUP_COLUMNS.map((g, i) => [g, statuses[i] ?? 'planned']));
    const sections = [];
    for (const group of GROUP_COLUMNS) {
        const status = statusesByGroup[group];
        const heading = headingForGroup(group);
        let body = `Status: \`${status}\`\n`;
        if (status === 'n/a') {
            body += '\nNot applicable for this plot type.\n';
        } else {
            body += `\n${markdownTable(GROUP_OPTION_TABLES[group])}\n`;
        }
        sections.push(`## ${heading}\n${body}`);
    }

    return [
        `# ${meta.title}`,
        '',
        `- PlotKind: \`${kind}\``,
        `- Family: ${meta.section}`,
        `- AxisBuilder: \`ax.${meta.builder}(...)\``,
        `- Low-level constructor: \`${meta.lowLevel}(axis, ...)\``,
        '',
        '## Focused Demo',
        '',
        'Parity-oriented example showing one setting from each meaningful option group.',
        '',
        focusedDemo(kind, meta, statusesByGroup),
        '',
        '## Option Groups',
        '',
        ...sections
    ].join('\n');
}

function sectionOrder() {
    return ['Core 2D', 'Field/Raster/Vector', 'Statistical/Distribution', '3D', 'Uncategorized'];
}

function buildIndex(rows) {
    const grouped = new Map();
    for (const row of rows) {
        const meta = PLOT_META[row.kind];
        const section = meta?.section ?? 'Uncategorized';
        if (!grouped.has(section)) grouped.set(section, []);
        grouped.get(section).push(row.kind);
    }

    const out = [
        '# Plot Option Pages',
        '',
        'Per-plot Phase 25 parity pages with grouped option tables and focused demo snippets.',
        ''
    ];
    for (const section of sectionOrder()) {
        const kinds = grouped.get(section);
        if (!kinds || kinds.length === 0) continue;
        out.push(`## ${section}`);
        out.push('');
        for (const kind of kinds.sort()) {
            const meta = PLOT_META[kind];
            out.push(`- [${meta?.title ?? kind}](./${kind}.md)`);
        }
        out.push('');
    }
    return out.join('\n');
}

async function main() {
    const matrix = await fs.readFile(MATRIX_PATH, 'utf8');
    const rows = parseMatrixRows(matrix).filter((r) => r.kind in PLOT_META);
    await fs.mkdir(OUT_DIR, { recursive: true });

    for (const row of rows) {
        const content = pageContent(row.kind, row.statuses);
        await fs.writeFile(path.join(OUT_DIR, `${row.kind}.md`), content, 'utf8');
    }
    await fs.writeFile(path.join(OUT_DIR, 'README.md'), buildIndex(rows), 'utf8');
    process.stdout.write(`Generated ${rows.length} plot pages in ${path.relative(ROOT, OUT_DIR)}\n`);
}

main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
});
