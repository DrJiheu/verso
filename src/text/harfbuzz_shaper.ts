
import type { TextShaper, ShapedRun, ShapedGlyph } from './types';
import { createLogger } from '../core/log';

// Import hbjs from harfbuzzjs.
// In a real build, we might need a specific import path or rely on Vite resolving 'harfbuzzjs'.
// Example: import hbjs from 'harfbuzzjs/hbjs.js'; or similar.
// For now, assume it's available via default export or named.
// Import hbjs wrapper directly to avoid Node.js specific code in index.js
// @ts-ignore
import hbjs from 'harfbuzzjs/hbjs.js';

interface HarfBuzzInstance {
    createBlob(blob: Uint8Array): any;
    createFace(blob: any, index: number): any;
    createFont(face: any): any;
    createBuffer(): any;
    shape(font: any, buffer: any): void;
}

const log = createLogger('HarfBuzz');

export class HarfBuzzShaper implements TextShaper {
    private loaded = false;
    private hb: HarfBuzzInstance | null = null;
    private fonts: Map<string, any> = new Map(); // hb_font derived from blob
    private blobs: Map<string, any> = new Map(); // hb_blob

    // Cache for shaping results
    private cache: Map<string, ShapedRun> = new Map();

    private wasmUrl: string;

    constructor(wasmUrl: string = '/assets/hb.wasm') {
        this.wasmUrl = wasmUrl;
    }

    async init() {
        if (this.loaded) return;

        log.info(`Initializing WASM from ${this.wasmUrl}...`);

        const response = await fetch(this.wasmUrl);
        if (!response.ok) throw new Error(`Failed to load HarfBuzz WASM: ${this.wasmUrl}`);
        const wasmBinary = await response.arrayBuffer();

        const result = await WebAssembly.instantiate(wasmBinary);
        this.hb = hbjs(result.instance);
        this.loaded = true;
        log.info('Ready.');
    }

    /**
     * Register a true-type font blob for shaping.
     * This corresponds to a faceId in the system.
     */
    addFont(faceId: string, fontData: ArrayBuffer) {
        if (!this.loaded || !this.hb) throw new Error('HarfBuzz not initialized');

        const blob = this.hb.createBlob(new Uint8Array(fontData));
        const face = this.hb.createFace(blob, 0);
        const font = this.hb.createFont(face);

        // Cleanup old if exists?
        this.fonts.set(faceId, font);
        this.blobs.set(faceId, blob);

        log.info(`Registered font: ${faceId}`);
    }

    shape(text: string, faceId: string, opts?: { direction?: 'ltr' | 'rtl'; script?: string; language?: string; features?: string[]; }): ShapedRun {
        if (!this.loaded || !this.hb) {
            log.warn('Not loaded, returning empty run.');
            return { glyphs: [], direction: 'ltr', faceId, scale: 1 };
        }

        const font = this.fonts.get(faceId);
        if (!font) {
            log.warn(`Font not found: ${faceId}`);
            return { glyphs: [], direction: 'ltr', faceId, scale: 1 };
        }

        // Cache Key
        const dir = opts?.direction || 'ltr';
        const script = opts?.script || 'Latn';
        const lang = opts?.language || 'en';
        const key = `${faceId}:${dir}:${script}:${lang}:${text}`;

        if (this.cache.has(key)) return this.cache.get(key)!;

        // Create Buffer
        const buffer = this.hb.createBuffer();
        buffer.addText(text);
        buffer.guessSegmentProperties();

        // Overrides
        if (opts?.direction) buffer.setDirection(opts.direction);
        // if (opts?.script) ... 

        // Shape
        this.hb.shape(font, buffer);

        const result: any[] = buffer.json();

        // Destroy items
        buffer.destroy();

        // Convert to our format
        // HB json output: { g: glyphId, ax: advanceX, ay: advanceY, dx: xOffset, dy: yOffset, cl: cluster }
        const glyphs: ShapedGlyph[] = result.map(g => ({
            glyphId: g.g,
            xAdvance: g.ax,
            yAdvance: g.ay,
            xOffset: g.dx,
            yOffset: g.dy,
            cluster: g.cl
        }));

        const run: ShapedRun = {
            glyphs,
            direction: dir,
            faceId,
            scale: 1 // Font units
        };

        this.cache.set(key, run);
        return run;
    }

    private destroyHbResource(resource: any): void {
        if (!resource || typeof resource.destroy !== 'function') return;
        try {
            resource.destroy();
        } catch {
            // Best effort cleanup for hbjs resource wrappers.
        }
    }

    dispose(): void {
        this.cache.clear();

        for (const font of this.fonts.values()) {
            this.destroyHbResource(font);
        }
        this.fonts.clear();

        for (const blob of this.blobs.values()) {
            this.destroyHbResource(blob);
        }
        this.blobs.clear();

        this.hb = null;
        this.loaded = false;
    }
}
