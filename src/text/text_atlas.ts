import { createDebugTexture } from '../core/gpu_debug';

/**
 * TextAtlas - Canvas2D-based text rendering for WebGPU
 * 
 * Features:
 * - Renders text to an offscreen Canvas2D
 * - Packs glyphs into a texture atlas
 * - Uploads to WebGPU texture
 * - Supports rotation, scaling, animation
 * - Enables text picking via ID encoding
 * 
 * Architecture:
 * - TextAtlas: Manages the atlas texture and glyph cache
 * - TextEntry: Represents a piece of text with position, style
 * - TextRenderer: Renders TextEntry quads to the scene
 */

// === Types ===

export interface TextStyle {
    fontFamily?: string;
    fontSize?: number;
    fontWeight?: 'normal' | 'bold' | string | number;
    color?: [number, number, number, number];  // RGBA 0-1
    align?: 'left' | 'center' | 'right';
    baseline?: 'top' | 'middle' | 'bottom';
}

export interface TextEntry {
    id: string;
    text: string;
    x: number;       // Position in data or pixel coords
    y: number;
    rotation?: number;  // Radians
    scale?: number;
    style: TextStyle;
    pickable?: boolean;
    pickingId?: number;
    visible?: boolean;
}

export interface GlyphInfo {
    char: string;
    x: number;      // Position in atlas
    y: number;
    width: number;
    height: number;
    xOffset: number;   // For glyph placement
    yOffset: number;
    advance: number;   // Spacing to next glyph
}

export interface TextMeasurement {
    width: number;
    height: number;
    glyphs: GlyphInfo[];
}

// === Constants ===

const DEFAULT_ATLAS_SIZE = 1024;
const DEFAULT_FONT_SIZE = 14;
const DEFAULT_FONT_FAMILY = 'Arial, sans-serif';
const GLYPH_PADDING = 4;  // Padding between glyphs (logical px) — larger to prevent bilinear bleed

// === TextAtlas Class ===

/**
 * Manages a texture atlas for text rendering
 */
export class TextAtlas {
    private canvas: OffscreenCanvas;
    private ctx: OffscreenCanvasRenderingContext2D;
    private texture: GPUTexture | null = null;
    private device: GPUDevice | null = null;
    public readonly renderScale: number;

    // Dirty tracking
    private dirty = true;
    private dirtyX = 0;
    private dirtyY = 0;
    private dirtyW = 0;
    private dirtyH = 0;

    // Versioning for bind group caching
    public version = 0;

    // Glyph cache: key is "text|size|family|weight"
    private glyphCache = new Map<string, GlyphInfo[]>();

    // Packing state
    private packX = 0;
    private packY = 0;
    private rowHeight = 0;

    readonly width: number;
    readonly height: number;

    constructor(width = DEFAULT_ATLAS_SIZE, height = DEFAULT_ATLAS_SIZE, renderScale = 1) {
        this.width = width;
        this.height = height;
        this.renderScale = Math.max(1, renderScale);
        this.canvas = new OffscreenCanvas(width, height);
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
        this.clear();
    }

    /**
     * Clear the atlas and reset packing state
     */
    clear(): void {
        this.ctx.fillStyle = 'rgba(0, 0, 0, 0)';
        this.ctx.clearRect(0, 0, this.width, this.height);
        this.glyphCache.clear();
        this.packX = 0;
        this.packY = 0;
        this.rowHeight = 0;

        // Mark full clear as dirty
        this.dirty = true;
        this.dirtyX = 0;
        this.dirtyY = 0;
        this.dirtyW = this.width;
        this.dirtyH = this.height;
        this.version++;
    }

    /**
     * Measure text without rendering
     */
    measureText(text: string, style: TextStyle): TextMeasurement {
        this.applyStyle(style);
        const metrics = this.ctx.measureText(text);
        return {
            width: metrics.width / this.renderScale,
            height: (style.fontSize ?? DEFAULT_FONT_SIZE) * 1.2,  // Approximate line height (logical px)
            glyphs: []  // Not tracking individual glyphs for measureText
        };
    }

    /**
     * Add text to the atlas and return glyph info
     * Returns null if atlas is full
     */
    addText(text: string, style: TextStyle): GlyphInfo[] | null {
        const cacheKey = this.getCacheKey(text, style);

        // Check cache
        if (this.glyphCache.has(cacheKey)) {
            return this.glyphCache.get(cacheKey)!;
        }

        this.applyStyle(style);
        const fontSize = (style.fontSize ?? DEFAULT_FONT_SIZE) * this.renderScale;
        const padding = GLYPH_PADDING * this.renderScale;

        // Measure the full text
        const metrics = this.ctx.measureText(text);
        const textWidth = Math.ceil(metrics.width) + padding * 2;
        const textHeight = Math.ceil(fontSize * 1.3) + padding * 2;

        // Check if we need a new row
        if (this.packX + textWidth > this.width) {
            this.packX = 0;
            this.packY += this.rowHeight;
            this.rowHeight = 0;
        }

        // Check if we've run out of space
        if (this.packY + textHeight > this.height) {
            return null; // Signal full
        }

        // Render text to atlas
        const x = this.packX + padding;
        const y = this.packY + padding + fontSize;  // Baseline position

        this.ctx.fillText(text, x, y);

        // Create glyph info
        const glyph: GlyphInfo = {
            char: text,
            x: this.packX,
            y: this.packY,
            width: textWidth,
            height: textHeight,
            xOffset: 0,
            yOffset: -(padding + fontSize), // Distance from baseline to top of quad
            advance: metrics.width
        };

        // Update dirty rect
        if (!this.dirty) {
            this.dirty = true;
            this.dirtyX = this.packX;
            this.dirtyY = this.packY;
            this.dirtyW = textWidth;
            this.dirtyH = textHeight;
        } else {
            // Union bounds
            const right = Math.max(this.dirtyX + this.dirtyW, this.packX + textWidth);
            const bottom = Math.max(this.dirtyY + this.dirtyH, this.packY + textHeight);
            this.dirtyX = Math.min(this.dirtyX, this.packX);
            this.dirtyY = Math.min(this.dirtyY, this.packY);
            this.dirtyW = right - this.dirtyX;
            this.dirtyH = bottom - this.dirtyY;
        }

        // Update packing state
        this.packX += textWidth;
        this.rowHeight = Math.max(this.rowHeight, textHeight);

        // Cache
        const glyphs = [glyph];
        this.glyphCache.set(cacheKey, glyphs);

        return glyphs;
    }

    /**
     * Upload atlas to GPU texture
     */
    uploadToGPU(device: GPUDevice): GPUTexture {
        if (!this.dirty && this.texture && this.device === device) {
            return this.texture;
        }

        // Destroy old texture if device changed
        if (this.texture && this.device !== device) {
            this.texture.destroy();
            this.texture = null;
        }

        this.device = device;

        // Create texture if missing
        if (!this.texture) {
            this.texture = createDebugTexture(device, {
                label: 'TextAtlas',
                size: { width: this.width, height: this.height },
                format: 'rgba8unorm',
                usage: GPUTextureUsage.TEXTURE_BINDING |
                    GPUTextureUsage.COPY_DST |
                    GPUTextureUsage.RENDER_ATTACHMENT
            }, 'TextAtlas');
            // Force full upload on new texture
            this.dirtyX = 0;
            this.dirtyY = 0;
            this.dirtyW = this.width;
            this.dirtyH = this.height;
            this.version++;
        }

        // Optimization: Upload only dirty region
        const w = Math.min(this.dirtyW, this.width - this.dirtyX);
        const h = Math.min(this.dirtyH, this.height - this.dirtyY);

        if (w > 0 && h > 0) {
            const imageData = this.ctx.getImageData(this.dirtyX, this.dirtyY, w, h);
            device.queue.writeTexture(
                {
                    texture: this.texture,
                    origin: { x: this.dirtyX, y: this.dirtyY, z: 0 }
                },
                imageData.data,
                { bytesPerRow: w * 4, rowsPerImage: h },
                { width: w, height: h }
            );
        }

        this.dirty = false;
        // Reset dirty rect
        this.dirtyX = 0;
        this.dirtyY = 0;
        this.dirtyW = 0;
        this.dirtyH = 0;

        return this.texture;
    }

    /**
     * Get the atlas texture (must call uploadToGPU first)
     */
    getTexture(): GPUTexture | null {
        return this.texture;
    }

    /**
     * Get debug canvas for inspection
     */
    getCanvas(): OffscreenCanvas {
        return this.canvas;
    }

    /**
     * Dispose GPU resources
     */
    dispose(): void {
        this.texture?.destroy();
        this.texture = null;
        this.device = null;
    }

    // === Private Methods ===

    private applyStyle(style: TextStyle): void {
        const size = (style.fontSize ?? DEFAULT_FONT_SIZE) * this.renderScale;
        const family = style.fontFamily ?? DEFAULT_FONT_FAMILY;
        const weight = style.fontWeight ?? 'normal';

        this.ctx.font = `${weight} ${size}px ${family}`;

        // FORCE WHITE COLOR for atlas (alpha mask)
        // Color will be applied via vertex attributes
        this.ctx.fillStyle = 'white';

        this.ctx.textBaseline = 'alphabetic';
    }

    private getCacheKey(text: string, style: TextStyle): string {
        const size = style.fontSize ?? DEFAULT_FONT_SIZE;
        const family = style.fontFamily ?? DEFAULT_FONT_FAMILY;
        const weight = style.fontWeight ?? 'normal';
        // Color REMOVED from cache key
        return `${text}|${size}|${family}|${weight}|rs${this.renderScale}`;
    }
}

/**
 * Renders text entries using the atlas texture
 * Note: For full DrawPacket integration, use TextCompiler instead.
 * This class is a simpler helper for direct rendering.
 */
export class TextRenderer {
    private atlas: TextAtlas;
    private entries: TextEntry[] = [];

    constructor(atlas?: TextAtlas) {
        this.atlas = atlas ?? new TextAtlas();
    }

    /**
     * Set text entries to render
     */
    setEntries(entries: TextEntry[]): void {
        this.entries = entries;
    }

    /**
     * Add a single entry
     */
    addEntry(entry: TextEntry): void {
        this.entries.push(entry);
    }

    /**
     * Clear all entries
     */
    clearEntries(): void {
        this.entries = [];
    }

    /**
     * Get all entries
     */
    getEntries(): TextEntry[] {
        return this.entries;
    }

    /**
     * Get the atlas for direct manipulation
     */
    getAtlas(): TextAtlas {
        return this.atlas;
    }

    /**
     * Dispose all resources
     */
    dispose(): void {
        this.atlas.dispose();
    }
}

// === WGSL Shaders ===

export const TEXT_WGSL = `
struct Uniforms {
    screenWidth: f32,
    screenHeight: f32,
    atlasWidth: f32,
    atlasHeight: f32,
}
@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var atlasSampler: sampler;
@group(0) @binding(2) var atlasTexture: texture_2d<f32>;

struct VertexInput {
    @location(0) position: vec2<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) rotation: vec2<f32>,  // cos, sin
    @location(3) pickingId: f32,
    @location(4) offset: vec2<f32>,
    @location(5) color: vec4<f32>,     // Per-vertex color
}

struct VertexOutput {
    @builtin(position) position: vec4<f32>,
    @location(0) uv: vec2<f32>,
    @location(1) @interpolate(flat) pickingId: u32,
    @location(2) color: vec4<f32>,
}

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
    var out: VertexOutput;
    
    // Apply rotation to offset
    let rotatedOffset = vec2<f32>(
        in.offset.x * in.rotation.x - in.offset.y * in.rotation.y,
        in.offset.x * in.rotation.y + in.offset.y * in.rotation.x
    );
    
    // Convert to NDC
    let pos = in.position + rotatedOffset;
    let ndc = vec2<f32>(
        pos.x / u.screenWidth * 2.0 - 1.0,
        1.0 - pos.y / u.screenHeight * 2.0
    );
    
    out.position = vec4<f32>(ndc, 0.0, 1.0);
    out.uv = in.uv;
    out.pickingId = u32(in.pickingId);
    out.color = in.color;
    
    return out;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
    let atlas = textureSample(atlasTexture, atlasSampler, in.uv);
    // Use atlas alpha as coverage/mask. Multiply by vertex color.
    // Assuming atlas is white with variable alpha, or grayscale.
    // Standard approach: out = vertexColor * atlas.a (or atlas.r)
    // Since we use 'white' fillStyle, atlas.r=1, atlas.a=coverage.
    
    let alpha = atlas.a;
    
    if (alpha < 0.01) { discard; }
    
    // Premultiplied alpha output — matches 'one' srcFactor blend
    let outAlpha = in.color.a * alpha;
    return vec4<f32>(in.color.rgb * outAlpha, outAlpha);
}

@fragment
fn fs_picking(in: VertexOutput) -> @location(0) u32 {
    let color = textureSample(atlasTexture, atlasSampler, in.uv);
    if (color.a < 0.01) { discard; }
    return in.pickingId;
}
`;

// === Factory Functions ===

export function createTextAtlas(width?: number, height?: number): TextAtlas {
    return new TextAtlas(width, height);
}

export function createTextRenderer(atlas?: TextAtlas): TextRenderer {
    return new TextRenderer(atlas);
}
