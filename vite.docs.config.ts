import { resolve } from 'path';
import { defineConfig } from 'vite';

const plotDocPages = [
    'contour',
    'contourf',
    'line-scatter',
    'errorbars',
    'step',
    'bars',
    'hist',
    'image',
    'band',
    'heatmap-contour',
    'datashader',
    'density1d',
    'density2d-hexbin',
    'voronoiplot',
    'boxplot',
    'violin',
    'rug',
    'strip',
    'streamplot',
    'vector-overlay',
    'candlestick-stacked',
    'scatter-line-3d',
    'mesh3d',
    'surface3d',
    'volume-isosurface'
];

const plotDocInputs = Object.fromEntries(
    plotDocPages.map((id) => [`docs-${id}`, resolve(__dirname, `docs-${id}.html`)])
);

export default defineConfig({
    build: {
        rollupOptions: {
            input: {
                main: resolve(__dirname, 'index.html'),
                docs: resolve(__dirname, 'docs.html'),
                docsApi: resolve(__dirname, 'docs-api.html'),
                docsDemos: resolve(__dirname, 'docs-demos.html'),
                ...plotDocInputs
            }
        }
    }
});
