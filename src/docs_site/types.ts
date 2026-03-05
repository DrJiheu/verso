export type DemoDisposer = () => void;

export interface DemoSpec {
    id: string;
    title: string;
    section: string;
    summary: string;
    code: string;
    mount: (containerId: string) => Promise<DemoDisposer | void>;
}

export interface GuideSpec {
    id: string;
    title: string;
    summary: string;
    bullets: string[];
}

export interface PlotOptionSpec {
    name: string;
    type: string;
    defaultValue?: string;
    notes: string;
}

export interface PlotRefSpec {
    id: string;
    title: string;
    summary: string;
    intro?: string[];
    possibilities?: string[];
    signatures: string[];
    example: string;
    options: PlotOptionSpec[];
    liveDemoIds?: Array<{ id: string; label: string }>;
    notes?: string[];
}

export type DocsPage = 'overview' | 'plot' | 'api' | 'demos';
export type Extent2D = { xmin: number; xmax: number; ymin: number; ymax: number };

export interface DocsRenderContext {
    page: DocsPage;
    plotId?: string;
}
