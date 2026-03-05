import { Axis } from '../../scene/axis';
import { ItemSettingsPanel } from '../../ui/item_settings_panel';

describe('ItemSettingsPanel text annotation opacity controls', () => {
    it('exposes text and background opacity sliders and applies updates', () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        try {
            const axis = new Axis();
            axis.onRequestRender = () => void 0;

            const updates: Array<{ id: string; partial: any }> = [];
            let annotation: any = {
                type: 'text',
                x: 10,
                y: 20,
                color: '#000000',
                fontSize: '14px',
                opacity: 0.9,
                bgColor: '#ffffff',
                bgOpacity: 0.7,
                borderColor: '#cccccc',
                borderWidth: 1,
                boxStyle: 'round',
                padding: '4px'
            };

            axis.annotations = {
                getAnnotationById(queryId: string) {
                    return queryId === 'text-1' ? annotation : undefined;
                },
                updateText(updateId: string, partial: any) {
                    updates.push({ id: updateId, partial });
                    annotation = { ...annotation, ...partial };
                }
            } as any;

            const panel = new ItemSettingsPanel(axis, host);
            panel.open('text-1', 'annotation');

            const labels = Array.from(host.querySelectorAll('label'));
            const textOpacityLabel = labels.find((el) => el.textContent === 'Text Opacity') as HTMLLabelElement | undefined;
            const bgOpacityLabel = labels.find((el) => el.textContent === 'Background Opacity') as HTMLLabelElement | undefined;

            expect(textOpacityLabel).toBeDefined();
            expect(bgOpacityLabel).toBeDefined();

            const textOpacityInput = textOpacityLabel?.parentElement?.parentElement?.querySelector('input[type="range"]') as HTMLInputElement | null;
            const bgOpacityInput = bgOpacityLabel?.parentElement?.parentElement?.querySelector('input[type="range"]') as HTMLInputElement | null;
            expect(textOpacityInput).not.toBeNull();
            expect(bgOpacityInput).not.toBeNull();

            textOpacityInput!.value = '0.35';
            textOpacityInput!.dispatchEvent(new Event('input'));
            bgOpacityInput!.value = '0.25';
            bgOpacityInput!.dispatchEvent(new Event('input'));

            expect(updates.some((u) => u.id === 'text-1' && u.partial.opacity === 0.35)).toBe(true);
            expect(updates.some((u) => u.id === 'text-1' && u.partial.bgOpacity === 0.25)).toBe(true);
        } finally {
            host.remove();
        }
    });
});
