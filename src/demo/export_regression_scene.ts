import { Figure } from '../scene/figure';
import { Axis } from '../scene/axis';
import { lines } from '../plots/lines';
import { scatter } from '../plots/scatter';
import { applyDemoAxisStyle } from './demo_axis_style';
import { SavePanel } from '../ui/save_panel';

declare global {
    interface Window {
        __WEBGPU_CHART_EXPORT_READY__?: boolean;
        __WEBGPU_CHART_EXPORT_ERROR__?: string;
        __WEBGPU_CHART_EXPORT_SKIPPED__?: string;
        __WEBGPU_CHART_EXPORT_REPORT__?: ExportRegressionReport;
    }
}

export interface ExportRegressionReport {
    width: number;
    height: number;
    pngBytes: number;
    pngSha256: string;
    svgBytes: number;
    svgSha256: string;
    pdfBytes: number;
    pdfHeader: string;
}

async function waitForFrames(fig: Figure, minFrames = 2, timeoutMs = 3000): Promise<void> {
    if (!fig.renderer) return;
    await new Promise<void>((resolve) => {
        let frames = 0;
        const off = fig.renderer.addStatsListener(() => {
            frames++;
            if (frames >= minFrames) {
                off();
                resolve();
            }
        });
        fig.requestRender();
        window.setTimeout(() => {
            off();
            resolve();
        }, timeoutMs);
    });
    await new Promise<void>((resolve) => window.setTimeout(resolve, 40));
}

async function digestBytes(bytes: ArrayBuffer | Uint8Array): Promise<string> {
    const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const normalized = new Uint8Array(input.length);
    normalized.set(input);
    const hash = await crypto.subtle.digest('SHA-256', normalized);
    return Array.from(new Uint8Array(hash))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function canonicalizeSvgForHash(svg: string): string {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root) return svg;

    const idMap = new Map<string, string>();
    let nextId = 0;

    const withId = root.querySelectorAll('[id]');
    withId.forEach((el) => {
        const oldId = el.getAttribute('id');
        if (!oldId) return;
        const normalized = `id${nextId++}`;
        idMap.set(oldId, normalized);
        el.setAttribute('id', normalized);
    });

    const urlRefAttrs = ['fill', 'stroke', 'filter', 'clip-path', 'mask', 'marker-start', 'marker-mid', 'marker-end'];
    const hrefAttrs = ['href', 'xlink:href'];

    const all = root.querySelectorAll('*');
    all.forEach((el) => {
        for (const attr of urlRefAttrs) {
            const raw = el.getAttribute(attr);
            if (!raw) continue;
            const replaced = raw.replace(/url\(#([^)]+)\)/g, (_m, id: string) => {
                const mapped = idMap.get(id);
                return mapped ? `url(#${mapped})` : `url(#${id})`;
            });
            if (replaced !== raw) el.setAttribute(attr, replaced);
        }

        for (const attr of hrefAttrs) {
            const raw = el.getAttribute(attr);
            if (!raw || !raw.startsWith('#')) continue;
            const mapped = idMap.get(raw.slice(1));
            if (mapped) {
                el.setAttribute(attr, `#${mapped}`);
            }
        }
    });

    return new XMLSerializer().serializeToString(root);
}

async function blobFromCanvas(canvas: HTMLCanvasElement, mime: string): Promise<Blob> {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime));
    if (!blob) {
        throw new Error(`Failed to encode canvas to ${mime}`);
    }
    return blob;
}

async function buildPdfFromSvg(svg: string, width: number, height: number): Promise<Blob> {
    const { jsPDF } = await import('jspdf');
    const svg2pdfMod = await import('svg2pdf.js');
    const svg2pdf = (svg2pdfMod as any).svg2pdf || (svg2pdfMod as any).default || svg2pdfMod;
    const doc = new jsPDF({ unit: 'px', format: [width, height] });
    const svgDoc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const svgEl = svgDoc.documentElement as unknown as SVGSVGElement;
    await svg2pdf(svgEl, doc, { x: 0, y: 0, width, height });
    return doc.output('blob');
}

export async function runExportRegressionScene(): Promise<void> {
    window.__WEBGPU_CHART_EXPORT_READY__ = false;
    window.__WEBGPU_CHART_EXPORT_ERROR__ = undefined;
    window.__WEBGPU_CHART_EXPORT_SKIPPED__ = undefined;
    window.__WEBGPU_CHART_EXPORT_REPORT__ = undefined;

    if (!navigator.gpu) {
        window.__WEBGPU_CHART_EXPORT_SKIPPED__ = 'navigator.gpu unavailable';
        return;
    }

    const container = document.getElementById('plot-container');
    if (!container) {
        window.__WEBGPU_CHART_EXPORT_ERROR__ = 'Missing #plot-container';
        return;
    }

    let fig: Figure | null = null;
    let panel: SavePanel | null = null;
    try {
        fig = new Figure('plot-container');
        await fig.ready();

        const axis = new Axis({ margins: { left: 60, right: 24, top: 24, bottom: 48 } });
        applyDemoAxisStyle(axis);
        axis.title = 'Export Regression';
        axis.xTitle = 'x';
        axis.yTitle = 'y';
        fig.addAxis(axis);

        const n = 700;
        const x = new Float32Array(n);
        const y = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const t = i / (n - 1);
            x[i] = t * 12;
            y[i] = Math.sin(t * Math.PI * 5) + 0.18 * Math.cos(t * Math.PI * 17);
        }
        lines(axis, x, y, { color: [0.12, 0.4, 0.9, 1], width: 2.2 });

        const xs = new Float32Array(40);
        const ys = new Float32Array(40);
        for (let i = 0; i < xs.length; i++) {
            const idx = i * Math.floor((n - 1) / (xs.length - 1));
            xs[i] = x[idx];
            ys[i] = y[idx];
        }
        scatter(axis, xs, ys, { color: [0.88, 0.28, 0.22, 0.96], size: 5 });

        axis.limits.xmin.set(0);
        axis.limits.xmax.set(12);
        axis.limits.ymin.set(-1.6);
        axis.limits.ymax.set(1.6);
        await waitForFrames(fig);

        panel = new SavePanel(fig, container);
        panel.hide();
        const savePanel = panel as any;

        savePanel.format = 'png';
        savePanel.embedRaster = true;
        savePanel.vectorAxes = true;
        savePanel.vectorText = true;
        savePanel.vectorTraces = true;

        const width = fig.canvas.width;
        const height = fig.canvas.height;

        const pngCanvas = await savePanel.renderToCanvas(width, height);
        const pngBlob = await blobFromCanvas(pngCanvas, 'image/png');
        const pngBytes = pngBlob.size;
        const pngSha256 = await digestBytes(await pngBlob.arrayBuffer());

        savePanel.embedRaster = false;
        const svg = savePanel.buildSvgString(width, height, '');
        const svgBytes = svg.length;
        const svgCanonical = canonicalizeSvgForHash(svg);
        const svgSha256 = await digestBytes(new TextEncoder().encode(svgCanonical));

        const pdfBlob = await buildPdfFromSvg(svg, width, height);
        const pdfBytes = pdfBlob.size;
        const pdfBuffer = new Uint8Array(await pdfBlob.arrayBuffer());
        const pdfHeader = new TextDecoder().decode(pdfBuffer.slice(0, 5));

        window.__WEBGPU_CHART_EXPORT_REPORT__ = {
            width,
            height,
            pngBytes,
            pngSha256,
            svgBytes,
            svgSha256,
            pdfBytes,
            pdfHeader
        };
        window.__WEBGPU_CHART_EXPORT_READY__ = true;
    } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (
            msg.includes('No WebGPU adapter found')
            || msg.includes('WebGPU not supported')
            || msg.includes('Could not get WebGPU context')
        ) {
            window.__WEBGPU_CHART_EXPORT_SKIPPED__ = msg;
        } else {
            window.__WEBGPU_CHART_EXPORT_ERROR__ = msg;
        }
    } finally {
        panel?.dispose();
        fig?.dispose();
    }
}
