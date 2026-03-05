
import type { TextRenderer, TextMetrics, TextStyle, TextEntry, TextShaper } from './types';
import { FontManager } from './font_manager';

export class MsdfTextRenderer implements TextRenderer {
    private fontManager: FontManager;
    private shaper: TextShaper;

    constructor(_device: GPUDevice, fontManager: FontManager, shaper: TextShaper) {
        this.fontManager = fontManager;
        this.shaper = shaper;
    }

    measureText(text: string, style: TextStyle): TextMetrics {
        const faceId = this.fontManager.resolveFace(style);
        const fontSize = style.fontSize || 12;

        const run = this.shaper.shape(text, faceId);

        // Font Atlas needed for vertical metrics?
        // Shaper gives horizontal advance. Vertical metrics come from Font Face.
        // Assuming FontManager has loaded face data implicitly? 
        // For sync measurement, we might blocking-wait or assume loaded.
        // In "Milestone 6", we make this robust. 
        // For now, rough estimate based on glyph advances.

        // Convert font units to pixels
        const atlas = this.fontManager.getAtlas(faceId);
        const scale = atlas ? (fontSize / atlas.unitsPerEm) : (fontSize / 1000); // Default scale

        let width = 0;
        run.glyphs.forEach(g => width += g.xAdvance);
        width *= scale;

        // Vertical stats from atlas (font metrics)
        const emSize = atlas?.emSize || atlas?.unitsPerEm || 1000;
        const ascent = (atlas?.ascender || 800) * (fontSize / emSize);
        const descent = -(atlas?.descender || -200) * (fontSize / emSize);

        return {
            width,
            actualBoundingBoxAscent: ascent,
            actualBoundingBoxDescent: descent,
            fontBoundingBoxAscent: ascent,
            fontBoundingBoxDescent: descent
        };
    }

    /**
     * Compiles simple text into a flat list of instance data.
     * Returns array of floats and the texture binding needed.
     */
    compileText(entries: TextEntry[]): { instances: Float32Array, texture: GPUTexture | null } {
        // Group by face? Assuming single face for batch now.
        if (entries.length === 0) return { instances: new Float32Array(0), texture: null };

        const first = entries[0];
        const faceId = this.fontManager.resolveFace(first.style ?? {});

        const atlas = this.fontManager.getAtlas(faceId);
        if (!atlas || !atlas.texture) return { instances: new Float32Array(0), texture: null };

        const scaleFactor = 1.0 / atlas.unitsPerEm; // to normalize font units
        const emSize = atlas.emSize || atlas.unitsPerEm;

        const instanceData: number[] = [];
        const atlasW = atlas.atlasWidth;
        const atlasH = atlas.atlasHeight;

        for (const entry of entries) {
            const fontSize = entry.style.fontSize || 14;
            const fontScale = fontSize * scaleFactor;
            const planeScale = fontSize / emSize;

            const shape = this.shaper.shape(entry.text, faceId);
            const color = entry.style.color || [0, 0, 0, 1];

            // Layout cursor (accumulated advance)
            let curX = entry.x;
            let curY = entry.y;

            // Alignment adjustments (simplified)
            // if centering, would need to shape first calculate width, then offset curX.

            for (const g of shape.glyphs) {
                const info = atlas.getGlyph(g.glyphId);
                if (!info || !info.atlasBounds || !info.planeBounds) {
                    // Missing or space
                    curX += g.xAdvance * fontScale;
                    continue;
                }

                // Quad Position
                // planeBounds is [minX, minY, maxX, maxY] in Font Units relative to origin
                const bounds = info.planeBounds;
                const plLeft = bounds[0] * planeScale;
                const plBottom = bounds[1] * planeScale;
                const plRight = bounds[2] * planeScale;
                const plTop = bounds[3] * planeScale;

                const quadW = plRight - plLeft;
                const quadH = plTop - plBottom;

                // Position on screen
                const x = curX + (g.xOffset * fontScale) + plLeft;
                const y = curY + (g.yOffset * fontScale) + plBottom; // Y-up or Y-down?
                // Assuming standard Cartesian: Y-up for font units?
                // WebGPU ndc Y-up. Screen coords usually Y-down.
                // If y is screen Y (down), then ascent is usually negative or handled by view matrix.
                // Let's assume input (x,y) are baseline.
                // If using Y-down screen coords:
                //   y + (planeMinY * scale) -> might be "above" baseline if planeMinY is negative?
                //   Usually descender is negative per font specs.
                //   So "bottom" of glyph is y + (negative);

                // UVs
                const uvRect = info.atlasBounds; // [x, y, w, h] px
                const u0 = uvRect[0] / atlasW;
                const v0 = uvRect[1] / atlasH; // Top of texture?
                const u1 = (uvRect[0] + uvRect[2]) / atlasW;
                const v1 = (uvRect[1] + uvRect[3]) / atlasH;

                // Push Instance
                // posPx (2), sizePx (2), uv0 (2), uv1 (2), color (4) = 12 floats
                instanceData.push(
                    x, y,
                    quadW, quadH,
                    u0, v1, // Flip V if needed? BMFont usually Top-Left logic?
                    u1, v0,
                    ...color
                );

                curX += g.xAdvance * fontScale;
            }
        }

        return {
            instances: new Float32Array(instanceData),
            texture: atlas.texture
        };
    }

    dispose(): void {
        // No direct GPU allocations are owned here; clear references to aid GC.
        this.fontManager = null as unknown as FontManager;
        this.shaper = null as unknown as TextShaper;
    }
}
