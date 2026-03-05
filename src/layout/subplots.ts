export interface SubplotPadding {
    top: number;
    right: number;
    bottom: number;
    left: number;
}

export interface SubplotLayoutOptions {
    gapX?: number;
    gapY?: number;
    padding?: Partial<SubplotPadding>;
}

export interface SubplotViewport {
    row: number;
    col: number;
    index: number;
    x: number;
    y: number;
    w: number;
    h: number;
}

const DEFAULT_PADDING: SubplotPadding = {
    top: 0.06,
    right: 0.03,
    bottom: 0.07,
    left: 0.07
};

function clamp01(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.min(1, Math.max(0, value));
}

export function computeSubplotViewports(
    rows: number,
    cols: number,
    options: SubplotLayoutOptions = {}
): SubplotViewport[] {
    if (!Number.isInteger(rows) || rows <= 0) {
        throw new Error(`rows must be a positive integer, got ${rows}`);
    }
    if (!Number.isInteger(cols) || cols <= 0) {
        throw new Error(`cols must be a positive integer, got ${cols}`);
    }

    const padding: SubplotPadding = {
        top: clamp01(options.padding?.top ?? DEFAULT_PADDING.top),
        right: clamp01(options.padding?.right ?? DEFAULT_PADDING.right),
        bottom: clamp01(options.padding?.bottom ?? DEFAULT_PADDING.bottom),
        left: clamp01(options.padding?.left ?? DEFAULT_PADDING.left)
    };

    const gapX = clamp01(options.gapX ?? 0.04);
    const gapY = clamp01(options.gapY ?? 0.05);

    const usableW = 1 - padding.left - padding.right - gapX * (cols - 1);
    const usableH = 1 - padding.top - padding.bottom - gapY * (rows - 1);
    if (usableW <= 0 || usableH <= 0) {
        throw new Error(
            `subplot layout has no usable area (rows=${rows}, cols=${cols}, padding=${JSON.stringify(padding)}, gapX=${gapX}, gapY=${gapY})`
        );
    }

    const cellW = usableW / cols;
    const cellH = usableH / rows;

    const out: SubplotViewport[] = [];
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const index = row * cols + col;
            out.push({
                row,
                col,
                index,
                x: padding.left + col * (cellW + gapX),
                y: padding.top + row * (cellH + gapY),
                w: cellW,
                h: cellH
            });
        }
    }
    return out;
}
