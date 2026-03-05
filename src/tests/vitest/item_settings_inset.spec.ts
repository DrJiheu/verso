import { Axis } from '../../scene/axis';
import { ItemSettingsPanel } from '../../ui/item_settings_panel';

describe('ItemSettingsPanel inset controls', () => {
    it('exposes inset-specific controls for linked source boxes', () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        try {
            const axis = new Axis();
            axis.onRequestRender = () => void 0;

            const insetAxis = new Axis({
                viewport: { x: 0.6, y: 0.1, w: 0.3, h: 0.3 },
                backgroundColor: [1, 1, 1, 0.95]
            });
            insetAxis.onRequestRender = () => void 0;

            const sourceBox: any = {
                id: 'source-box',
                type: 'box',
                visible: false
            };
            const linkedBox: any = {
                id: 'linked-box',
                type: 'box',
                insetId: 'inset-1',
                color: '#0078ff',
                edgeColor: '#007bff',
                edgeWidth: 2
            };

            const annotations: any = {
                getAnnotationById: (id: string) => {
                    if (id === linkedBox.id) return linkedBox;
                    if (id === sourceBox.id) return sourceBox;
                    return undefined;
                },
                updateBox: (id: string, partial: any) => {
                    if (id === sourceBox.id) Object.assign(sourceBox, partial);
                    if (id === linkedBox.id) Object.assign(linkedBox, partial);
                },
                getInsetById: (id: string) => {
                    if (id !== 'inset-1') return undefined;
                    return { id, axis: insetAxis, sourceBoxId: sourceBox.id };
                }
            };

            (axis as any).annotations = annotations;

            const panel = new ItemSettingsPanel(axis, host);
            panel.open(linkedBox.id, 'annotation');

            const text = host.textContent || '';
            expect(text.includes('Inset Position & Size')).toBe(true);
            expect(text.includes('Always Show Source Box')).toBe(true);
            expect(text.includes('Inset Appearance')).toBe(true);

            const labels = Array.from(host.querySelectorAll('label'));
            const alwaysShowLabel = labels.find((el) => el.textContent === 'Always Show Source Box');
            expect(alwaysShowLabel).toBeDefined();
            const alwaysShowInput = alwaysShowLabel?.parentElement?.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
            expect(alwaysShowInput).not.toBeNull();
            alwaysShowInput!.checked = true;
            alwaysShowInput!.dispatchEvent(new Event('change'));
            expect(sourceBox.visible).toBe(true);

            const insetXLabel = labels.find((el) => el.textContent === 'Inset X');
            expect(insetXLabel).toBeDefined();
            const insetXSlider = insetXLabel?.parentElement?.parentElement?.querySelector('input[type="range"]') as HTMLInputElement | null;
            expect(insetXSlider).not.toBeNull();
            insetXSlider!.value = '0.72';
            insetXSlider!.dispatchEvent(new Event('input'));
            expect(insetAxis.viewport.x).toBeCloseTo(0.72, 4);
        } finally {
            host.remove();
        }
    });
});
