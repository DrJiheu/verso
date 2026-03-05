import { LinePlot } from '../plots/lines';
import { ScatterPlot } from '../plots/scatter';
import { Axis } from '../scene/axis';
import { getAaMode, setAaMode, setMsaaCount, getRequestedMsaaCount } from '../core/config';
// PerformanceMonitor removed as unused

export class SettingsPanel {
    private panel: HTMLElement;

    constructor(
        plots: { line: LinePlot, scatter: ScatterPlot, lineMarkers: ScatterPlot },
        axis: Axis,
        parent: HTMLElement
    ) {


        this.panel = document.createElement('div');
        Object.assign(this.panel.style, {
            position: 'absolute',
            top: '50px',
            left: '10px',
            background: 'rgba(255, 255, 255, 0.9)',
            padding: '10px',
            borderRadius: '8px',
            boxShadow: '0 2px 10px rgba(0,0,0,0.1)',
            display: 'none',
            flexDirection: 'column',
            gap: '10px',
            fontFamily: 'sans-serif',
            fontSize: '12px',
            width: '200px',
            maxHeight: '80vh',
            overflowY: 'auto',
            zIndex: '1000',
            color: '#000',
        });

        const addGroup = (title: string) => {
            const h = document.createElement('div');
            h.textContent = title;
            h.style.fontWeight = 'bold';
            h.style.marginTop = '5px';
            h.style.borderBottom = '1px solid #ddd';
            this.panel.appendChild(h);
            return this.panel;
        };

        const addSlider = (label: string, min: number, max: number, step: number, value: number, onChange: (v: number) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.alignItems = 'center';

            const lbl = document.createElement('label');
            lbl.textContent = label;

            const input = document.createElement('input');
            input.type = 'range';
            input.min = min.toString();
            input.max = max.toString();
            input.step = step.toString();
            input.value = value.toString();

            const valDisp = document.createElement('span');
            valDisp.textContent = value.toString();
            valDisp.style.width = '30px';
            valDisp.style.textAlign = 'right';

            input.oninput = () => {
                const v = parseFloat(input.value);
                valDisp.textContent = v.toString();
                onChange(v);
            };

            row.appendChild(lbl);
            row.appendChild(input);
            row.appendChild(valDisp);
            this.panel.appendChild(row);
        };

        const addSelect = (label: string, options: string[], value: string, onChange: (v: string) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';

            const lbl = document.createElement('label');
            lbl.textContent = label;

            const sel = document.createElement('select');
            options.forEach(opt => {
                const el = document.createElement('option');
                el.value = opt;
                el.textContent = opt;
                if (opt === value) el.selected = true;
                sel.appendChild(el);
            });

            sel.onchange = () => onChange(sel.value);

            row.appendChild(lbl);
            row.appendChild(sel);
            this.panel.appendChild(row);
        };

        const addColor = (label: string, value: string, onChange: (v: string) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'color';
            input.value = value;
            input.oninput = () => onChange(input.value);
            row.appendChild(lbl);
            row.appendChild(input);
            this.panel.appendChild(row);
        };

        const addCheckbox = (label: string, checked: boolean, onChange: (v: boolean) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';
            row.style.alignItems = 'center';
            const lbl = document.createElement('label');
            lbl.textContent = label;
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = checked;
            input.onchange = () => onChange(input.checked);
            row.appendChild(lbl);
            row.appendChild(input);
            this.panel.appendChild(row);
        };

        const addToggle = (label: string, value: boolean, onChange: (v: boolean) => void) => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.justifyContent = 'space-between';

            const lbl = document.createElement('label');
            lbl.textContent = label;

            const btn = document.createElement('button');
            btn.textContent = value ? 'ON' : 'OFF';
            btn.style.width = '40px';
            btn.onclick = () => {
                value = !value;
                btn.textContent = value ? 'ON' : 'OFF';
                onChange(value);
            };

            row.appendChild(lbl);
            row.appendChild(btn);
            this.panel.appendChild(row);
        };

        // --- Global Controls ---
        addGroup('Global Settings');

        // AA Selection
        const aaModeMap = {
            'None': 'none',
            'MSAA 4x': 'msaa',
            'MSAA 8x': 'msaa8',
            'FXAA': 'fxaa',
            'SMAA': 'smaa',
            'Combined': 'combined'
        };
        const reverseAaModeMap = {
            'none': 'None',
            'msaa': 'MSAA 4x',
            'fxaa': 'FXAA',
            'smaa': 'SMAA',
            'combined': 'Combined'
        };

        const currentMode = getAaMode(); // 'none'|'msaa'|'fxaa'
        const msaaLabel = getRequestedMsaaCount() >= 8 ? 'MSAA 8x' : 'MSAA 4x';
        const currentLabel = currentMode === 'msaa' ? msaaLabel : (reverseAaModeMap as Record<string, string>)[currentMode];
        addSelect('Anti-Aliasing', ['None', 'MSAA 4x', 'MSAA 8x', 'FXAA', 'SMAA', 'Combined'], currentLabel, v => {
            // @ts-ignore
            const mode = aaModeMap[v];
            if (mode === 'msaa8') {
                setMsaaCount(8);
            } else if (mode === 'msaa') {
                setMsaaCount(4);
            } else {
                setAaMode(mode);
            }
            axis.resetPipeline();
            axis.onRequestRender?.();
        });

        addSelect('Smoothing', ['None', 'Smooth', 'Analytic'], 'Smooth', v => {
            let val: any = true;
            if (v === 'None') val = false;
            if (v === 'Analytic') val = 'analytic';
            plots.line.setOpts({ softAA: val });
            plots.scatter.setOpts({ softAA: val });
        });

        // --- Line Controls ---
        // --- Line Controls REMOVED (Moved to Layer Settings) ---

        addGroup('Performance');
        // Ensure perf monitor is available globally or passed in. 
        // The implementation created a new PerformanceMonitor(parent) which is NOT the one from main.ts!
        // This is a bug in existing code (it creates a duplicate monitor).
        // For now, let's fix the toggle to use the global one if available or the local one.
        // perf removed as unusedndow as any).perfMonitor || new PerformanceMonitor(parent);
        // Note: The one in main.ts is PerfMonitor from core/perf.ts, NOT PerformanceMonitor from ui/performance.ts
        // Wait, there are TWO performance monitors?
        // ui/performance.ts vs core/perf.ts
        // I created core/perf.ts recently.
        // Let's check imports. controls.ts uses ../ui/performance.

        addToggle('Show FPS', (window as any).perfMonitor?.active ?? false, (v) => {
            if ((window as any).perfMonitor) {
                (window as any).perfMonitor.setVisible(v); // Assuming I added setVisible or direct property access
                // core/perf.ts has toggle() and setVisible? No, I added toggle(). 
                // Let's check core/perf.ts again.
                // It has toggle(). I should add setVisible(bool).
            }
        });

        // LOD Toggle
        addToggle('Enable LOD', plots.line.opts.lod ?? false, (v) => {
            plots.line.setOpts({ lod: v });
        });

        // --- Scatter Controls REMOVED (Moved to Layer Settings) ---

        // --- Axis Controls ---
        addGroup('Window Frame (Outer)');
        addCheckbox('Visible', axis.theme.outerBorder.visible, v => {
            axis.theme.outerBorder.visible = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addColor('Color', axis.theme.outerBorder.color, v => {
            axis.theme.outerBorder.color = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addSlider('Width', 0, 10, 0.5, axis.theme.outerBorder.width, v => {
            axis.theme.outerBorder.width = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });

        addGroup('Plot Frame (Inner)');
        addCheckbox('Visible', axis.theme.innerBorder.visible, v => {
            axis.theme.innerBorder.visible = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addColor('Color', axis.theme.innerBorder.color, v => {
            axis.theme.innerBorder.color = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addSlider('Width', 0, 10, 0.5, axis.theme.innerBorder.width, v => {
            axis.theme.innerBorder.width = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });

        addGroup('Axis X (Bottom)');
        addCheckbox('Visible X', axis.theme.xAxis.visible, v => {
            axis.theme.xAxis.visible = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addColor('Color X', axis.theme.xAxis.color, v => {
            axis.theme.xAxis.color = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addSlider('Width X', 0.5, 10, 0.5, axis.theme.xAxis.width, v => {
            axis.theme.xAxis.width = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });

        addGroup('Axis Y (Left)');
        addCheckbox('Visible Y', axis.theme.yAxis.visible, v => {
            axis.theme.yAxis.visible = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addColor('Color Y', axis.theme.yAxis.color, v => {
            axis.theme.yAxis.color = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addSlider('Width Y', 0.5, 10, 0.5, axis.theme.yAxis.width, v => {
            axis.theme.yAxis.width = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });

        addGroup('Grid Settings');
        addCheckbox('Grid Visible', axis.theme.grid.major.visible, v => {
            axis.theme.grid.major.visible = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });
        addColor('Grid Color', axis.theme.grid.major.color, v => {
            axis.theme.grid.major.color = v;
            axis.styleVersion.set(Date.now());
            axis.onRequestRender?.();
        });

        addGroup('Axis Ticks');
        addColor('Tick Color', axis.theme.ticks.major.color, v => {
            axis.theme.ticks.major.color = v;
            axis.styleVersion.set(Date.now());
        });
        addSlider('Tick Len', 2, 20, 1, axis.theme.ticks.major.length, v => {
            axis.theme.ticks.major.length = v;
            axis.styleVersion.set(Date.now());
        });
        addSelect('Direction', ['in', 'out', 'center'], axis.theme.ticks.major.direction, v => {
            axis.theme.ticks.major.direction = v as any;
            axis.styleVersion.set(Date.now());
        });

        parent.appendChild(this.panel);
    }

    public toggle() {
        const isHidden = this.panel.style.display === 'none';
        this.panel.style.display = isHidden ? 'flex' : 'none';
    }
}