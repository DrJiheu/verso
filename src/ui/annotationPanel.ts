import { Interaction, type ToolType } from './interaction';

export class AnnotationPanel {
    private interaction: Interaction;
    private container: HTMLElement;
    private content: HTMLDivElement;
    private snapSection: HTMLDivElement;
    private gridSnapToggle: HTMLInputElement;
    private dataSnapToggle: HTMLInputElement;
    private angleSnapToggle: HTMLInputElement;
    private gridDivisionsInput: HTMLInputElement;
    private dataThresholdInput: HTMLInputElement;
    private lodSection: HTMLDivElement;
    private lodHideHandlesToggle: HTMLInputElement;
    private lodTextThresholdInput: HTMLInputElement;
    private unsubscribeToolChange?: () => void;


    constructor(interaction: Interaction, parent: HTMLElement) {
        this.interaction = interaction;
        this.container = document.createElement('div');
        this.content = document.createElement('div');
        this.snapSection = document.createElement('div');
        this.gridSnapToggle = document.createElement('input');
        this.dataSnapToggle = document.createElement('input');
        this.angleSnapToggle = document.createElement('input');
        this.gridDivisionsInput = document.createElement('input');
        this.dataThresholdInput = document.createElement('input');
        this.lodSection = document.createElement('div');
        this.lodHideHandlesToggle = document.createElement('input');
        this.lodTextThresholdInput = document.createElement('input');
        this.init(parent);
        this.unsubscribeToolChange = this.interaction.subscribeToolChange(() => this.refreshActiveState());
    }

    private init(parent: HTMLElement) {
        this.container.style.position = 'absolute';
        this.container.style.top = '50px';
        this.container.style.left = '10px';
        this.container.style.background = 'white';
        this.container.style.padding = '12px';
        this.container.style.border = '1px solid #ccc';
        this.container.style.borderRadius = '6px';
        this.container.style.display = 'none';
        this.container.style.zIndex = '1000';
        this.container.style.minWidth = '200px';
        this.container.style.boxShadow = '0 4px 15px rgba(0,0,0,0.15)';
        this.container.style.fontFamily = 'Segoe UI, Tahoma, sans-serif';

        const header = document.createElement('div');
        header.textContent = 'Annotation Tools';
        header.style.fontWeight = 'bold';
        header.style.fontSize = '14px';
        header.style.marginBottom = '12px';
        header.style.borderBottom = '1px solid #eee';
        header.style.paddingBottom = '6px';
        this.container.appendChild(header);

        this.content.style.display = 'flex';
        this.content.style.flexDirection = 'column';
        this.content.style.gap = '8px';
        this.container.appendChild(this.content);

        this.createToolBtn('Select', 'None');
        this.createToolBtn('Draw Rect', 'Rect');
        this.createToolBtn('Erase', 'Erase');
        this.createToolBtn('Line Arrow', 'Line');
        this.createToolBtn('V-Band', 'VBand');
        this.createToolBtn('H-Band', 'HBand');
        this.createToolBtn('Text Box', 'Text');
        this.createToolBtn('Fancy Text Box', 'FancyBox');
        this.createToolBtn('Inset Plot', 'Inset');

        this.initSnapControls();
        this.initLodControls();
        parent.appendChild(this.container);
    }

    private initSnapControls() {
        this.snapSection.style.marginTop = '10px';
        this.snapSection.style.paddingTop = '10px';
        this.snapSection.style.borderTop = '1px solid #eee';

        const title = document.createElement('div');
        title.textContent = 'Snap Settings';
        title.style.fontWeight = 'bold';
        title.style.fontSize = '12px';
        title.style.marginBottom = '6px';
        this.snapSection.appendChild(title);

        this.gridSnapToggle = this.createToggleRow('Grid snap', () => {
            this.interaction.setSnapOptions({ grid: this.gridSnapToggle.checked });
        });
        this.dataSnapToggle = this.createToggleRow('Data snap (Alt)', () => {
            this.interaction.setSnapOptions({ data: this.dataSnapToggle.checked });
        });
        this.angleSnapToggle = this.createToggleRow('Angle snap', () => {
            this.interaction.setSnapOptions({ angle: this.angleSnapToggle.checked });
        });

        this.gridDivisionsInput = this.createNumberRow('Grid divisions', 2, 200, 1, () => {
            const val = parseInt(this.gridDivisionsInput.value, 10);
            if (Number.isFinite(val)) this.interaction.setSnapOptions({ gridDivisions: val });
        });
        this.dataThresholdInput = this.createNumberRow('Data threshold px', 2, 64, 1, () => {
            const val = parseInt(this.dataThresholdInput.value, 10);
            if (Number.isFinite(val)) this.interaction.setSnapOptions({ dataThresholdPx: val });
        });

        this.content.appendChild(this.snapSection);
        this.refreshSnapState();
    }

    private initLodControls() {
        this.lodSection.style.marginTop = '10px';
        this.lodSection.style.paddingTop = '10px';
        this.lodSection.style.borderTop = '1px solid #eee';

        const title = document.createElement('div');
        title.textContent = 'LOD Settings';
        title.style.fontWeight = 'bold';
        title.style.fontSize = '12px';
        title.style.marginBottom = '6px';
        this.lodSection.appendChild(title);

        this.lodHideHandlesToggle = this.createLodToggleRow('Hide line handles in LOD', () => {
            this.interaction.setAnnotationLodPolicy({ hideLineHandles: this.lodHideHandlesToggle.checked });
        });
        this.lodTextThresholdInput = this.createLodNumberRow('Text threshold', 0, 5000, 10, () => {
            const val = parseInt(this.lodTextThresholdInput.value, 10);
            if (Number.isFinite(val)) this.interaction.setAnnotationLodPolicy({ textThreshold: val });
        });

        this.content.appendChild(this.lodSection);
        this.refreshLodState();
    }

    private createToggleRow(label: string, onChange: () => void): HTMLInputElement {
        const row = document.createElement('label');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.gap = '8px';
        row.style.fontSize = '12px';
        row.style.cursor = 'pointer';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.onchange = onChange;

        const text = document.createElement('span');
        text.textContent = label;

        row.appendChild(input);
        row.appendChild(text);
        this.snapSection.appendChild(row);
        return input;
    }

    private createNumberRow(
        label: string,
        min: number,
        max: number,
        step: number,
        onCommit: () => void
    ): HTMLInputElement {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.justifyContent = 'space-between';
        row.style.gap = '8px';
        row.style.fontSize = '12px';
        row.style.marginTop = '4px';

        const text = document.createElement('span');
        text.textContent = label;

        const input = document.createElement('input');
        input.type = 'number';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.style.width = '70px';
        input.style.padding = '2px 4px';
        input.style.fontSize = '12px';
        input.onchange = onCommit;

        row.appendChild(text);
        row.appendChild(input);
        this.snapSection.appendChild(row);
        return input;
    }

    private createLodToggleRow(label: string, onChange: () => void): HTMLInputElement {
        const row = document.createElement('label');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.gap = '8px';
        row.style.fontSize = '12px';
        row.style.cursor = 'pointer';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.onchange = onChange;

        const text = document.createElement('span');
        text.textContent = label;

        row.appendChild(input);
        row.appendChild(text);
        this.lodSection.appendChild(row);
        return input;
    }

    private createLodNumberRow(
        label: string,
        min: number,
        max: number,
        step: number,
        onCommit: () => void
    ): HTMLInputElement {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.justifyContent = 'space-between';
        row.style.gap = '8px';
        row.style.fontSize = '12px';
        row.style.marginTop = '4px';

        const text = document.createElement('span');
        text.textContent = label;

        const input = document.createElement('input');
        input.type = 'number';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.style.width = '70px';
        input.style.padding = '2px 4px';
        input.style.fontSize = '12px';
        input.onchange = onCommit;

        row.appendChild(text);
        row.appendChild(input);
        this.lodSection.appendChild(row);
        return input;
    }

    private refreshSnapState() {
        const snap = this.interaction.getSnapOptions();
        this.gridSnapToggle.checked = snap.grid;
        this.dataSnapToggle.checked = snap.data;
        this.angleSnapToggle.checked = snap.angle;
        this.gridDivisionsInput.value = `${snap.gridDivisions}`;
        this.dataThresholdInput.value = `${Math.round(snap.dataThresholdPx)}`;
    }

    private refreshLodState() {
        const lod = this.interaction.getAnnotationLodPolicy();
        this.lodHideHandlesToggle.checked = lod.hideLineHandles;
        this.lodTextThresholdInput.value = `${lod.textThreshold}`;
    }

    private createToolBtn(label: string, tool: ToolType) {
        const btn = document.createElement('button');
        btn.textContent = label;
        btn.style.padding = '8px 12px';
        btn.style.border = '1px solid #eee';
        btn.style.borderRadius = '4px';
        btn.style.background = '#fcfcfc';
        btn.style.cursor = 'pointer';
        btn.style.textAlign = 'left';
        btn.style.fontSize = '12px';
        btn.style.transition = 'all 0.2s';

        btn.onclick = () => {
            this.interaction.setTool(tool);
            this.refreshActiveState();
        };

        this.content.appendChild(btn);
    }

    public show() {
        this.container.style.display = 'block';
        this.refreshActiveState();
        this.refreshSnapState();
        this.refreshLodState();
    }

    public hide() {
        this.container.style.display = 'none';
    }

    public toggle() {
        const isHidden = this.container.style.display === 'none';
        if (isHidden) this.show();
        else this.hide();
    }

    private refreshActiveState() {
        const currentTool = this.interaction.getTool();
        const buttons = Array.from(this.content.querySelectorAll('button'));

        buttons.forEach(btn => {
            const toolType = this.getToolTypeFromLabel(btn.textContent!);
            if (toolType === currentTool) {
                btn.style.background = '#e7f3ff';
                btn.style.borderColor = '#007bff';
                btn.style.color = '#007bff';
                btn.style.fontWeight = 'bold';
            } else {
                btn.style.background = '#fcfcfc';
                btn.style.borderColor = '#eee';
                btn.style.color = '#333';
                btn.style.fontWeight = 'normal';
            }
        });
    }

    private getToolTypeFromLabel(label: string): ToolType {
        if (label === 'V-Band') return 'VBand';
        if (label === 'H-Band') return 'HBand';
        if (label === 'Select') return 'None';
        if (label === 'Draw Rect') return 'Rect';
        if (label === 'Erase') return 'Erase';
        if (label === 'Text Box') return 'Text';
        if (label === 'Fancy Text Box') return 'FancyBox';
        if (label === 'Line Arrow') return 'Line';
        if (label === 'Inset Plot') return 'Inset';
        return 'None';
    }

    public dispose(): void {
        this.unsubscribeToolChange?.();
        this.unsubscribeToolChange = undefined;
        this.container.remove();
    }
}
