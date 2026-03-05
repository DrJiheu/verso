
// Core interfaces for the Offline MSDF Typography system

// === 1. Shaping ===

/**
 * A positioned glyph result from the shaper.
 * All units are in Font Units unless specified.
 */
export interface ShapedGlyph {
    glyphId: number;
    // Advance width/height
    xAdvance: number;
    yAdvance: number;
    // Visual offset from pen position
    xOffset: number;
    yOffset: number;
    // Index in original string
    cluster: number;
}

export interface ShapedRun {
    glyphs: ShapedGlyph[];
    direction: 'ltr' | 'rtl';
    faceId: string;
    // The font scale factor applied during shaping (if any), usually 1.0 for font units.
    scale: number;
}

export interface TextShaper {
    /**
     * Shape text using the specified font face.
     * Returns a run of positioned glyphs in font units.
     */
    shape(text: string, faceId: string, opts?: {
        direction?: 'ltr' | 'rtl';
        script?: string;      // e.g. "Latn"
        language?: string;    // e.g. "en"
        features?: string[];  // OpenType features
    }): ShapedRun;
}

// === 2. Assets & Atlas ===

/**
 * Metadata for a single glyph in the atlas.
 */
export interface GlyphInfo {
    id: number;
    advance: number; // Font units
    // Bounding box in font units [minX, minY, maxX, maxY]
    planeBounds: [number, number, number, number] | null;
    // Location in the atlas texture [x, y, width, height] (pixels)
    atlasBounds: [number, number, number, number] | null;
}

/**
 * Runtime representation of a Font Face with its MSDF Atlas.
 */
export interface GlyphAtlas {
    faceId: string;
    // Metrics (Font Units)
    unitsPerEm: number;
    emSize: number;
    ascender: number;
    descender: number;
    lineGap: number;

    // Atlas Texture Properties
    atlasWidth: number;
    atlasHeight: number;
    distanceRange: number; // MSDF parameter (px range)

    // The GPU Texture containing the MSDF atlas (loaded at runtime)
    texture: GPUTexture | null;

    /** Get glyph metadata by ID */
    getGlyph(glyphId: number): GlyphInfo | null;
}

// === 3. Rendering ===

export interface TextStyle {
    faceId?: string;
    fontSize?: number; // Pixels
    color?: number[]; // [r, g, b, a]
    haloWidthPx?: number; // Optional halo/outline width in pixels
    haloColor?: number[]; // [r, g, b, a]
    halign?: 'left' | 'center' | 'right';
    valign?: 'top' | 'middle' | 'bottom' | 'baseline';

    // Legacy alignment (for TextCompiler/TextAtlas compatibility)
    align?: 'left' | 'center' | 'right';
    baseline?: 'top' | 'middle' | 'bottom';

    // Fallback / System Font props (for Context2D)
    fontFamily?: string;
    fontWeight?: string | number;
    fontStyle?: 'normal' | 'italic' | 'oblique' | string;
}

export interface TextEntry {
    id: string; // Required for compatibility with DrawPackets
    text: string;
    x: number;
    y: number;
    style: TextStyle;
    // Additional props for legacy/canvas support if needed
    scale?: number;
    pickable?: boolean;
    rotation?: number;
}

export interface TextMetrics {
    width: number;
    actualBoundingBoxAscent: number;
    actualBoundingBoxDescent: number;
    fontBoundingBoxAscent: number;
    fontBoundingBoxDescent: number;
}

export interface TextRenderer {
    /** Measure text using high-precision shaping metrics */
    measureText(text: string, style: TextStyle): TextMetrics;

    /** Prepare text for rendering (returns GPU draw packets) */
    // Note: DrawPacket type would be imported from scene/renderer
    // compileText(entries: TextEntry[]): any[]; 

    /** Optional lifecycle cleanup hook for renderer-specific resources. */
    dispose?(): void;
}
