import { FontAssetLoader } from './font_asset_loader';
import type { GlyphAtlas } from './types';
import { HarfBuzzShaper } from './harfbuzz_shaper';
import { createLogger } from '../core/log';

const log = createLogger('FontManager');

export class FontManager {
    private loader: FontAssetLoader;
    private faces: Map<string, GlyphAtlas> = new Map();
    private pending: Map<string, Promise<GlyphAtlas>> = new Map();
    private defaultFaceId: string = 'inter-regular';
    private fallbackChain: string[] = [];
    private shaper: HarfBuzzShaper | null = null;
    private familyVariants: Map<string, { regular?: string; bold?: string; italic?: string; boldItalic?: string }> = new Map();

    constructor(device: GPUDevice) {
        this.loader = new FontAssetLoader(device);
        this.registerFaceVariant('inter', 'regular', 'inter-regular');
        this.registerFaceVariant('sans-serif', 'regular', 'inter-regular');
    }

    setShaper(shaper: HarfBuzzShaper) {
        this.shaper = shaper;
    }

    setDefaultFace(faceId: string) {
        this.defaultFaceId = faceId;
    }

    setFallbackChain(chain: string[]) {
        this.fallbackChain = chain.filter(Boolean);
    }

    getFallbackChain(): string[] {
        return this.fallbackChain.slice();
    }

    /**
     * Ensure a font face is loaded (Atlas + Blob for Shaping).
     */
    async load(faceId: string, opts?: { quiet?: boolean }): Promise<GlyphAtlas> {
        if (this.faces.has(faceId)) return this.faces.get(faceId)!;
        if (this.pending.has(faceId)) return this.pending.get(faceId)!;

        const p = (async () => {
            try {
                // Parallel load: Atlas (JSON+PNG) AND Font Blob (TTF)
                const [atlas, blob] = await Promise.all([
                    this.loader.loadFace(faceId),
                    this.loader.loadFontBlob(faceId).catch(e => {
                        log.warn(`Failed to load font blob for ${faceId}. Shaping may fail.`, e);
                        return null;
                    })
                ]);

                if (blob && this.shaper) {
                    this.shaper.addFont(faceId, blob);
                } else if (blob && !this.shaper) {
                    log.warn(`Loaded blob for ${faceId} but no shaper registered.`);
                }

                this.faces.set(faceId, atlas);
                this.pending.delete(faceId);
                return atlas;
            } catch (err) {
                if (!opts?.quiet) {
                    log.error(`Error loading ${faceId}:`, err);
                }
                this.pending.delete(faceId);
                throw err;
            }
        })();

        this.pending.set(faceId, p);
        return p;
    }

    async tryLoad(faceId: string): Promise<GlyphAtlas | null> {
        try {
            return await this.load(faceId, { quiet: true });
        } catch {
            return null;
        }
    }

    getAtlas(faceId: string): GlyphAtlas | undefined {
        return this.faces.get(faceId);
    }

    isFaceLoaded(faceId: string): boolean {
        return this.faces.has(faceId);
    }

    registerFaceVariant(family: string, variant: 'regular' | 'bold' | 'italic' | 'boldItalic', faceId: string): void {
        const key = this.normalizeFamilyKey(family);
        const current = this.familyVariants.get(key) ?? {};
        current[variant] = faceId;
        this.familyVariants.set(key, current);
    }

    resolveFace(style: { faceId?: string; fontFamily?: string; fontWeight?: string | number; fontStyle?: string }): string {
        const explicitFace = style.faceId;
        if (explicitFace && this.faces.has(explicitFace)) {
            return explicitFace;
        }

        const variant = this.resolveVariant(style.fontWeight, style.fontStyle);
        const families = this.extractFamilyCandidates(style.fontFamily);

        for (const family of families) {
            const variants = this.familyVariants.get(this.normalizeFamilyKey(family));
            if (!variants) continue;
            const faceId = variants[variant] ?? variants.regular;
            if (faceId && this.faces.has(faceId)) {
                return faceId;
            }
        }

        if (explicitFace && this.faces.has(explicitFace)) {
            return explicitFace;
        }
        for (const fallback of this.fallbackChain) {
            if (this.faces.has(fallback)) return fallback;
        }
        if (this.faces.has(this.defaultFaceId)) {
            return this.defaultFaceId;
        }

        const first = this.faces.keys().next().value as string | undefined;
        return first ?? this.defaultFaceId;
    }

    /**
     * Resolves a glyph.
     * Use fallback logic if missing in primary face.
     */
    getGlyph(glyphId: number, primaryFaceId: string): { glyph: any, face: GlyphAtlas } | null {
        const primary = this.faces.get(primaryFaceId);
        if (primary) {
            const g = primary.getGlyph(glyphId);
            if (g) return { glyph: g, face: primary };
        }
        const chain = [...this.fallbackChain, this.defaultFaceId];
        for (const faceId of chain) {
            if (!faceId || faceId === primaryFaceId) continue;
            const fallback = this.faces.get(faceId);
            if (!fallback) continue;
            const g = fallback.getGlyph(glyphId);
            if (g) return { glyph: g, face: fallback };
        }

        return null; // Tofu logic handled by renderer
    }

    dispose(): void {
        for (const atlas of this.faces.values()) {
            try {
                atlas.texture?.destroy();
            } catch {
                // Best effort cleanup for atlas textures.
            }
            atlas.texture = null;
        }
        this.faces.clear();
        this.pending.clear();
        this.fallbackChain = [];
        this.familyVariants.clear();
        this.shaper = null;
    }

    private normalizeFamilyKey(family: string): string {
        return family.trim().toLowerCase();
    }

    private extractFamilyCandidates(fontFamily?: string): string[] {
        if (!fontFamily) return ['inter', 'sans-serif'];
        const out: string[] = [];
        for (const raw of fontFamily.split(',')) {
            const cleaned = raw.trim().replace(/^['"]|['"]$/g, '');
            if (!cleaned) continue;
            out.push(cleaned);
        }
        if (!out.includes('inter')) out.push('inter');
        if (!out.includes('sans-serif')) out.push('sans-serif');
        return out;
    }

    private resolveVariant(weight: string | number | undefined, fontStyle: string | undefined): 'regular' | 'bold' | 'italic' | 'boldItalic' {
        const style = (fontStyle ?? '').toLowerCase();
        const italic = style.includes('italic') || style.includes('oblique');

        let bold = false;
        if (typeof weight === 'number') {
            bold = weight >= 600;
        } else if (typeof weight === 'string') {
            const w = weight.trim().toLowerCase();
            if (w.includes('bold')) {
                bold = true;
            } else {
                const parsed = Number(w);
                if (Number.isFinite(parsed)) bold = parsed >= 600;
            }
        }

        if (bold && italic) return 'boldItalic';
        if (bold) return 'bold';
        if (italic) return 'italic';
        return 'regular';
    }
}
