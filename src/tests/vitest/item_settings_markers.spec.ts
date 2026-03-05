import { Axis } from '../../scene/axis';
import { ItemSettingsPanel } from '../../ui/item_settings_panel';

describe('ItemSettingsPanel line marker controls', () => {
    it('shows marker controls for a line child scatter and restores marker size when enabling', () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        try {
            const axis = new Axis();
            axis.onRequestRender = () => void 0;

            const line: any = {
                id: 'line-1',
                name: 'Signal Trace',
                type: 'line',
                opts: { width: 2, color: [0, 0.4, 1, 1], opacity: 1, visible: true },
                setOpts(next: any) {
                    this.opts = { ...this.opts, ...next };
                }
            };

            const markers: any = {
                id: 'markers-1',
                name: 'Signal Markers',
                type: 'scatter',
                opts: {
                    visible: false,
                    size: 0,
                    color: [1, 0, 0, 1],
                    shape: 'circle',
                    opacity: 1
                },
                setOpts(next: any) {
                    this.opts = { ...this.opts, ...next };
                }
            };
            markers.parentId = line.id;
            (axis.plots as any).push(line, markers);

            const panel = new ItemSettingsPanel(axis, host);
            panel.open(line.id, 'plot');

            const labels = Array.from(host.querySelectorAll('label'));
            const showMarkersLabel = labels.find((el) => el.textContent === 'Show Markers') as HTMLLabelElement | undefined;
            expect(showMarkersLabel).toBeDefined();
            const input = showMarkersLabel?.parentElement?.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
            expect(input).not.toBeNull();

            input!.checked = true;
            input!.dispatchEvent(new Event('change'));

            expect(markers.opts.visible).toBe(true);
            expect(typeof markers.opts.size).toBe('number');
            expect((markers.opts.size as number) > 0).toBe(true);
        } finally {
            host.remove();
        }
    });
});
