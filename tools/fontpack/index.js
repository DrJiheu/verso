#!/usr/bin/env node
const generateBMFont = require('msdf-bmfont-xml');
const fs = require('fs-extra');
const path = require('path');
const opentype = require('opentype.js');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');

const argv = yargs(hideBin(process.argv))
    .option('face', { type: 'string', demandOption: true, describe: 'Face ID (e.g. inter-regular)' })
    .option('font', { type: 'string', demandOption: true, describe: 'Path to source font (ttf/otf)' })
    .option('charset', { type: 'string', demandOption: true, describe: 'Path to charset text file' })
    .option('out', { type: 'string', demandOption: true, describe: 'Output directory' })
    .option('size', { type: 'number', default: 42, describe: 'FontSize for atlas generation' })
    .option('distanceRange', { type: 'number', default: 4, describe: 'MSDF distance range' })
    .parse();

async function main() {
    const { face, font, charset, out, size, distanceRange } = argv;

    if (!fs.existsSync(font)) {
        console.error(`Font file not found: ${font}`);
        process.exit(1);
    }
    if (!fs.existsSync(charset)) {
        console.error(`Charset file not found: ${charset}`);
        process.exit(1);
    }

    const charsetText = fs.readFileSync(charset, 'utf8').replace(/\n/g, '');
    const outDir = path.dirname(path.join(out, 'dummy')); // Ensure it's treated as a dir
    fs.ensureDirSync(outDir);

    console.log(`Generating atlas for ${face}...`);
    console.log(`  Font: ${font}`);
    console.log(`  Characters: ${charsetText.length}`);

    generateBMFont(font, {
        outputType: 'json',
        charset: charsetText,
        fontSize: size,
        fieldType: 'msdf',
        distanceRange: distanceRange,
        textureSize: [2048, 2048],
        smartSize: true,
        pot: true
    }, (error, textures, fontData) => {
        if (error) {
            console.error('Generation failed:', error);
            process.exit(1);
        }

        // 1. Save Texture (PNG)
        // 1. Save Texture (PNG)
        // textures is array, usually 1 for single page
        try {
            textures.forEach((texture, index) => {
                const fileName = `${face}.msdf.png`; // Single page assumption for now
                const filePath = path.join(outDir, fileName);
                fs.writeFileSync(filePath, texture.texture);
                console.log(`  Saved texture: ${filePath}`);
            });
            console.log("Texture saved. Processing metadata...");
            console.log("fontData keys:", Object.keys(fontData));
        } catch (e) {
            console.error("Error saving texture or logging:", e);
        }

        // Parse BMFont JSON payload (msdf-bmfont-xml returns Buffer/String in fontData.data)
        let fontJson = fontData;
        if (fontData && fontData.data) {
            try {
                const raw = typeof fontData.data === 'string'
                    ? fontData.data
                    : Buffer.isBuffer(fontData.data)
                        ? fontData.data.toString('utf8')
                        : '';
                if (raw) fontJson = JSON.parse(raw);
            } catch (e) {
                console.error("Failed to parse BMFont JSON payload:", e);
            }
        }

        // 2. Save JSON Metadata (Custom Format)
        // Convert BMFont JSON to our optimized GLYPHS.JSON format
        let unitsPerEm = 1000;
        let lineGap = 0;
        let fontObj = null;
        try {
            fontObj = opentype.loadSync(font);
            unitsPerEm = fontObj.unitsPerEm || unitsPerEm;
            if (fontObj.tables && fontObj.tables.hhea && Number.isFinite(fontObj.tables.hhea.lineGap)) {
                lineGap = fontObj.tables.hhea.lineGap;
            }
        } catch (e) {
            console.error('Failed to parse font via opentype.js:', e);
            process.exit(1);
        }
        const metadata = {
            version: 1,
            faceId: face,
            atlas: {
                type: 'msdf',
                width: fontJson.common.scaleW,
                height: fontJson.common.scaleH,
                distanceRange: distanceRange,
                size: size
            },
            metrics: {
                unitsPerEm: unitsPerEm,
                // generate-bmfont output 'info' has size. 'common' has lineHeight/base.
                // We might need to scale back to em units if we want resolution independence.
                // For now, let's use pixel values produced by the tool and assume renderer scales by fontSize/atlasFontSize.
                lineHeight: fontJson.common.lineHeight,
                ascender: fontJson.common.base, // Approximate 'baseline'
                descender: fontJson.common.base - fontJson.common.lineHeight, // Approximate
                lineGap: lineGap
            },
            glyphs: {}
        };

        // Transform Glyphs
        fontJson.chars.forEach(char => {
            const glyphId = Number.isFinite(char.index)
                ? char.index
                : fontObj.charToGlyphIndex(String.fromCodePoint(char.id));
            if (glyphId === undefined || glyphId === null) return;
            const key = glyphId.toString();
            if (metadata.glyphs[key]) return;

            metadata.glyphs[key] = {
                advance: char.xadvance,
                planeBounds: [char.xoffset, char.yoffset, char.xoffset + char.width, char.yoffset + char.height],
                atlasBounds: [char.x, char.y, char.width, char.height]
            };
        });

        const jsonPath = path.join(outDir, `${face}.glyphs.json`);
        fs.writeFileSync(jsonPath, JSON.stringify(metadata, null, 2));
        console.log(`  Saved metadata: ${jsonPath}`);
    });
}

main().catch(err => {
    console.error(err);
    process.exit(1);
});
