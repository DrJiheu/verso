export interface TickTheme {
    visible: boolean;
    color: string;
    width: number; // px
    length: number; // px
    direction: 'in' | 'out' | 'center';
}

export interface GridTheme {
    visible: boolean;
    color: string;
    width: number;
    dash?: number[]; // [line, gap]
}

export interface AxisLineTheme {
    visible: boolean;
    color: string;
    width: number;
}

export interface LabelTheme {
    visible: boolean;
    fontFamily: string;
    fontSize: number; // px
    color: string;
    padding: number;
    precision?: number;
    format?: 'auto' | 'sci' | 'si' | 'eng';
    numeralLocale?: string | 'auto';
}

export interface TypographyTheme {
    fontFamily: string;
    fontFallbacks: string[]; // MSDF face IDs (ordered)
    numeralLocale: string | 'auto';
}

export interface AxisTheme {
    ticks: {
        major: TickTheme;
        minor: TickTheme;
    };
    grid: {
        major: GridTheme;
        minor: GridTheme;
    };
    xAxis: AxisLineTheme;
    yAxis: AxisLineTheme;
    innerBorder: AxisLineTheme;
    outerBorder: AxisLineTheme;
    labels: LabelTheme;
    xLabels: LabelTheme;
    yLabels: LabelTheme;
    typography: TypographyTheme;
}

export type ThemePresetName = 'publication' | 'presentation' | 'minimal';

export const defaultTheme: AxisTheme = {
    ticks: {
        major: { visible: true, color: '#333', width: 1, length: 6, direction: 'out' },
        minor: { visible: false, color: '#333', width: 1, length: 3, direction: 'out' }
    },
    grid: {
        major: { visible: true, color: '#ddd', width: 1 },
        minor: { visible: false, color: '#f5f5f5', width: 1 }
    },
    xAxis: {
        visible: true, color: '#333', width: 1
    },
    yAxis: {
        visible: true, color: '#333', width: 1
    },
    innerBorder: {
        visible: false, color: '#000', width: 1
    },
    outerBorder: {
        visible: true, color: '#000', width: 1
    },
    labels: {
        visible: true, fontFamily: 'sans-serif', fontSize: 11, color: '#333', padding: 5, format: 'auto'
    },
    xLabels: {
        visible: true, fontFamily: 'sans-serif', fontSize: 11, color: '#333', padding: 5, format: 'auto'
    },
    yLabels: {
        visible: true, fontFamily: 'sans-serif', fontSize: 11, color: '#333', padding: 5, format: 'auto'
    },
    typography: {
        fontFamily: 'Inter, sans-serif',
        fontFallbacks: ['inter-regular'],
        numeralLocale: 'auto'
    }
};

const themePresets: Record<ThemePresetName, Partial<AxisTheme>> = {
    publication: {
        ticks: {
            major: { visible: true, color: '#2f2f2f', width: 1, length: 5, direction: 'out' },
            minor: { visible: false, color: '#666', width: 1, length: 3, direction: 'out' }
        },
        grid: {
            major: { visible: true, color: '#d9d9d9', width: 1 },
            minor: { visible: false, color: '#ececec', width: 1 }
        },
        xAxis: { visible: true, color: '#1f1f1f', width: 1.2 },
        yAxis: { visible: true, color: '#1f1f1f', width: 1.2 },
        outerBorder: { visible: false, color: '#1f1f1f', width: 1 },
        innerBorder: { visible: false, color: '#1f1f1f', width: 1 },
        labels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 12, color: '#1f1f1f', padding: 6, format: 'auto' },
        xLabels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 12, color: '#1f1f1f', padding: 6, format: 'auto' },
        yLabels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 12, color: '#1f1f1f', padding: 6, format: 'auto' },
        typography: {
            fontFamily: 'Inter, sans-serif',
            fontFallbacks: ['inter-regular'],
            numeralLocale: 'auto'
        }
    },
    presentation: {
        ticks: {
            major: { visible: true, color: '#1b2a41', width: 1.5, length: 7, direction: 'out' },
            minor: { visible: false, color: '#1b2a41', width: 1, length: 4, direction: 'out' }
        },
        grid: {
            major: { visible: true, color: '#c7d5e8', width: 1.2 },
            minor: { visible: false, color: '#dfe8f3', width: 1 }
        },
        xAxis: { visible: true, color: '#1b2a41', width: 1.5 },
        yAxis: { visible: true, color: '#1b2a41', width: 1.5 },
        outerBorder: { visible: false, color: '#1b2a41', width: 1 },
        innerBorder: { visible: false, color: '#1b2a41', width: 1 },
        labels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 13, color: '#13213b', padding: 7, format: 'auto' },
        xLabels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 13, color: '#13213b', padding: 7, format: 'auto' },
        yLabels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 13, color: '#13213b', padding: 7, format: 'auto' },
        typography: {
            fontFamily: 'Inter, sans-serif',
            fontFallbacks: ['inter-regular'],
            numeralLocale: 'auto'
        }
    },
    minimal: {
        ticks: {
            major: { visible: false, color: '#666', width: 1, length: 4, direction: 'out' },
            minor: { visible: false, color: '#666', width: 1, length: 2, direction: 'out' }
        },
        grid: {
            major: { visible: false, color: '#e5e5e5', width: 1 },
            minor: { visible: false, color: '#f0f0f0', width: 1 }
        },
        xAxis: { visible: true, color: '#333', width: 1 },
        yAxis: { visible: true, color: '#333', width: 1 },
        outerBorder: { visible: false, color: '#333', width: 1 },
        innerBorder: { visible: false, color: '#333', width: 1 },
        labels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 11, color: '#333', padding: 4, format: 'auto' },
        xLabels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 11, color: '#333', padding: 4, format: 'auto' },
        yLabels: { visible: true, fontFamily: 'Inter, sans-serif', fontSize: 11, color: '#333', padding: 4, format: 'auto' },
        typography: {
            fontFamily: 'Inter, sans-serif',
            fontFallbacks: ['inter-regular'],
            numeralLocale: 'auto'
        }
    }
};

let globalTheme: Partial<AxisTheme> = {};
type ThemeListener = (theme: Partial<AxisTheme>) => void;
const themeListeners = new Set<ThemeListener>();

export function setGlobalTheme(theme: Partial<AxisTheme>): void {
    globalTheme = theme;
    themeListeners.forEach(listener => listener(globalTheme));
}

export function getGlobalTheme(): Partial<AxisTheme> {
    return globalTheme;
}

export function onGlobalThemeChange(listener: ThemeListener): () => void {
    themeListeners.add(listener);
    return () => themeListeners.delete(listener);
}

export function listThemePresets(): ThemePresetName[] {
    return ['publication', 'presentation', 'minimal'];
}

export function getThemePreset(name: ThemePresetName): Partial<AxisTheme> {
    const preset = themePresets[name];
    if (!preset) {
        throw new Error(`Unknown theme preset "${name}"`);
    }
    return JSON.parse(JSON.stringify(preset));
}

export function setGlobalThemePreset(name: ThemePresetName): void {
    setGlobalTheme(getThemePreset(name));
}

export function resolveTypography(theme: AxisTheme, labelTheme?: LabelTheme): TypographyTheme & { numeralLocale?: string | 'auto' } {
    const base = theme.typography ?? {
        fontFamily: 'sans-serif',
        fontFallbacks: ['inter-regular'],
        numeralLocale: 'auto'
    };
    return {
        fontFamily: labelTheme?.fontFamily || base.fontFamily,
        fontFallbacks: base.fontFallbacks,
        numeralLocale: labelTheme?.numeralLocale ?? base.numeralLocale
    };
}
