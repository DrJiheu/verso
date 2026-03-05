import type { GuideSpec } from './types';

export function guides(): GuideSpec[] {
    return [
        {
            id: 'setup',
            title: 'Setup',
            summary: 'Use Vite for fast iteration and typed API workflows.',
            bullets: [
                'Run `npm install` then `npm run dev`.',
                'Open `http://localhost:5173/docs.html` or run `npm run docs:dev`.',
                'Navigate between `/docs-contour.html`, `/docs-api.html`, and `/docs-demos.html`.',
                'Demos require WebGPU-capable browser/runtime.'
            ]
        },
        {
            id: 'builder',
            title: 'Builder Model',
            summary: 'Compose plots through `addAxis` or `addAxis3D` callbacks.',
            bullets: [
                'Chain title/label/theme configuration on axis builders.',
                'Mix multiple plot layers in a single axis.',
                '3D workflows use axis box + camera-aware plot types.'
            ]
        },
        {
            id: 'reactive',
            title: 'Reactive Data',
            summary: 'Use observables for streaming and incremental updates.',
            bullets: [
                'Static arrays work for fixed scenes.',
                'Observable arrays support dynamic updates.',
                'Render path recompiles only dirty packets.'
            ]
        },
        {
            id: 'coverage',
            title: 'Coverage',
            summary: 'Docs include core, raster, statistical, vector, time-series, and 3D categories.',
            bullets: [
                'Contour has its own focused page with API and variants.',
                'Demo gallery is available on a dedicated page.',
                'Cards are lazy-loaded while scrolling.',
                'Code snippets are provided for every demo.'
            ]
        }
    ];
}
