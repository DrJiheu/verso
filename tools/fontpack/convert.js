const fs = require('fs');
const path = require('path');

const inputPath = 'public/assets/fonts/Inter-Regular.json';
const outputPath = 'public/assets/fonts/inter-regular.glyphs.json';
const faceId = 'inter-regular';

if (!fs.existsSync(inputPath)) {
    console.error("Input not found:", inputPath);
    process.exit(1);
}

const bmFont = JSON.parse(fs.readFileSync(inputPath, 'utf8'));

const out = {
    version: 1,
    faceId: faceId,
    atlas: {
        type: 'msdf',
        width: bmFont.common.scaleW,
        height: bmFont.common.scaleH,
        distanceRange: 4, // Was 4 in CLI args
        size: 42 // Was 42 in CLI args
    },
    metrics: {
        unitsPerEm: 1000,
        lineHeight: bmFont.common.lineHeight,
        ascender: bmFont.common.base,
        descender: bmFont.common.base - bmFont.common.lineHeight,
        lineGap: 0
    },
    glyphs: {}
};

bmFont.chars.forEach(char => {
    out.glyphs[char.id] = {
        advance: char.xadvance,
        planeBounds: [char.xoffset, char.yoffset, char.xoffset + char.width, char.yoffset + char.height],
        atlasBounds: [char.x, char.y, char.width, char.height]
    };
});

fs.writeFileSync(outputPath, JSON.stringify(out, null, 2));
console.log("Converted to:", outputPath);

// Rename png to .msdf.png if needed
const pngSrc = 'public/assets/fonts/inter-regular.png';
const pngDst = 'public/assets/fonts/inter-regular.msdf.png';
if (fs.existsSync(pngSrc)) {
    fs.copyFileSync(pngSrc, pngDst);
    console.log("Copied PNG to:", pngDst);
}
