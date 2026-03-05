
import type { GlyphAtlas, GlyphInfo } from './types';
import { createDebugTexture } from '../core/gpu_debug';
import { createLogger } from '../core/log';

/**
 * JSON Schema for the .glyphs.json file
 */
interface FontManifest {
    version: number;
    faceId: string;
    atlas: {
        type: string;
        width: number;
        height: number;
        distanceRange: number;
        size: number;
    };
    metrics: {
        unitsPerEm: number;
        ascender: number;
        descender: number;
        lineGap: number;
    };
    glyphs: Record<string, {
        advance: number;
        planeBounds?: [number, number, number, number];
        atlasBounds?: [number, number, number, number];
    }>;
}

/**
 * Loader for offline-generated font assets.
 */
export class FontAssetLoader {
    private device: GPUDevice;
    private static readonly VERSION = 'hb1';
    private static readonly log = createLogger('FontLoader');

    constructor(device: GPUDevice) {
        this.device = device;
    }

    /**
     * Loads a font face from the assets directory.
     * Expects {name}.glyphs.json and {name}.msdf.png to exist.
     */
    async loadFace(faceId: string, baseUrl: string = '/assets/fonts'): Promise<GlyphAtlas> {
        const v = FontAssetLoader.VERSION;
        const jsonUrl = `${baseUrl}/${faceId}.glyphs.json?v=${v}`;
        const imgUrl = `${baseUrl}/${faceId}.msdf.png?v=${v}`;

        FontAssetLoader.log.info(`Loading ${faceId} from ${baseUrl}...`);

        const [manifest, imageBitmap] = await Promise.all([
            fetch(jsonUrl).then(r => {
                if (!r.ok) throw new Error(`Failed to load font manifest: ${jsonUrl}`);
                return r.json() as Promise<FontManifest>;
            }),
            this.loadImage(imgUrl)
        ]);

        // Create GPU Texture
        const texture = createDebugTexture(this.device, {
            size: [manifest.atlas.width, manifest.atlas.height],
            format: 'rgba8unorm',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        }, `FontAtlas.${faceId}`);

        this.device.queue.copyExternalImageToTexture(
            { source: imageBitmap },
            { texture: texture },
            [manifest.atlas.width, manifest.atlas.height]
        );

        // Parse Glyphs
        const glyphMap = new Map<number, GlyphInfo>();
        for (const [key, data] of Object.entries(manifest.glyphs)) {
            const id = parseInt(key, 10);
            glyphMap.set(id, {
                id,
                advance: data.advance,
                planeBounds: data.planeBounds || null,
                atlasBounds: data.atlasBounds || null
            });
        }

        return {
            faceId: manifest.faceId,
            unitsPerEm: manifest.metrics.unitsPerEm,
            emSize: manifest.atlas.size,
            ascender: manifest.metrics.ascender,
            descender: manifest.metrics.descender,
            lineGap: manifest.metrics.lineGap,
            atlasWidth: manifest.atlas.width,
            atlasHeight: manifest.atlas.height,
            distanceRange: manifest.atlas.distanceRange,
            texture: texture,
            getGlyph: (id: number) => glyphMap.get(id) || null
        };
    }

    private async loadImage(url: string): Promise<ImageBitmap> {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to load atlas image: ${url}`);
        const blob = await res.blob();
        return createImageBitmap(blob, { colorSpaceConversion: 'none' });
    }

    /**
     * Loads the binary font file (TTF/OTF) for shaping.
     */
    async loadFontBlob(faceId: string, baseUrl: string = '/assets/fonts'): Promise<ArrayBuffer> {
        const v = FontAssetLoader.VERSION;
        const url = `${baseUrl}/${faceId}.ttf?v=${v}`;
        FontAssetLoader.log.info(`Loading blob ${faceId} from ${url}...`);
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Failed to load font blob: ${url}`);
        return res.arrayBuffer();
    }
}
