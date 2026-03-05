/**
 * Accessibility Layer
 *
 * Provides ARIA labels, keyboard navigation, and screen reader support
 * for chart elements. Generates an accessible DOM overlay that mirrors
 * the chart content for assistive technologies.
 */

import type { Axis } from '../scene/axis';
import type { Figure } from '../scene/figure';

// ---- ARIA Label Generation ----

/**
 * Generate an ARIA label for an axis (title, scale, limits).
 */
export function generateAxisLabel(axis: Axis): string {
    const parts: string[] = [];

    const title = axis.title ?? '';
    if (title) parts.push(`Axis: ${title}`);

    const xmin = axis.limits.xmin.get();
    const xmax = axis.limits.xmax.get();
    const ymin = axis.limits.ymin.get();
    const ymax = axis.limits.ymax.get();

    parts.push(`X range: ${formatRange(xmin, xmax)}`);
    parts.push(`Y range: ${formatRange(ymin, ymax)}`);

    if (axis.xScale !== 'linear') parts.push(`X scale: ${axis.xScale}`);
    if (axis.yScale !== 'linear') parts.push(`Y scale: ${axis.yScale}`);

    return parts.join('. ');
}

/**
 * Generate a summary of the data in a chart for screen readers.
 */
export function generateChartSummary(figure: Figure): string {
    const axes = figure.axes;
    const parts: string[] = [];

    parts.push(`Chart with ${axes.length} ${axes.length === 1 ? 'axis' : 'axes'}`);

    for (let i = 0; i < axes.length; i++) {
        const axis = axes[i];
        const plotCount = axis.plots?.length ?? 0;
        const title = axis.title || `Axis ${i + 1}`;
        parts.push(`${title}: ${plotCount} ${plotCount === 1 ? 'plot' : 'plots'}`);
    }

    return parts.join('. ');
}

function formatRange(min: number, max: number): string {
    const fmtMin = formatAccessibleNumber(min);
    const fmtMax = formatAccessibleNumber(max);
    return `${fmtMin} to ${fmtMax}`;
}

function formatAccessibleNumber(value: number): string {
    if (!Number.isFinite(value)) return 'undefined';
    const abs = Math.abs(value);
    if (abs >= 1e6 || (abs > 0 && abs < 0.001)) {
        return value.toExponential(2);
    }
    return value.toFixed(2).replace(/\.?0+$/, '');
}

// ---- Keyboard Navigation ----

export interface KeyboardNavState {
    /** Currently focused axis index. */
    axisIndex: number;
    /** Currently focused plot index within the axis. */
    plotIndex: number;
    /** Currently focused data point index within the plot. */
    pointIndex: number;
    /** Whether keyboard navigation is active. */
    active: boolean;
}

/**
 * Keyboard navigation handler for chart elements.
 * Allows users to Tab between axes/plots and Arrow key through data points.
 */
export class KeyboardNavigator {
    private state: KeyboardNavState = {
        axisIndex: 0,
        plotIndex: 0,
        pointIndex: 0,
        active: false
    };
    private figure: Figure;
    private announceEl: HTMLElement | null = null;
    private onNavigate?: (state: KeyboardNavState) => void;

    constructor(figure: Figure, opts?: { onNavigate?: (state: KeyboardNavState) => void }) {
        this.figure = figure;
        this.onNavigate = opts?.onNavigate;
    }

    /**
     * Create the ARIA live region for announcements.
     */
    mount(container: HTMLElement): void {
        this.announceEl = document.createElement('div');
        this.announceEl.setAttribute('role', 'status');
        this.announceEl.setAttribute('aria-live', 'polite');
        this.announceEl.setAttribute('aria-atomic', 'true');
        this.announceEl.style.cssText =
            'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;';
        container.appendChild(this.announceEl);
    }

    /**
     * Handle a keyboard event. Returns true if the event was consumed.
     */
    handleKeyDown(e: KeyboardEvent): boolean {
        if (!this.state.active && e.key !== 'Enter') return false;

        const axes = this.figure.axes;
        if (axes.length === 0) return false;

        switch (e.key) {
            case 'Enter':
                this.state.active = !this.state.active;
                if (this.state.active) {
                    this.announce(generateChartSummary(this.figure));
                } else {
                    this.announce('Keyboard navigation disabled');
                }
                return true;

            case 'Tab':
                if (e.shiftKey) {
                    // Move to previous axis
                    this.state.axisIndex = Math.max(0, this.state.axisIndex - 1);
                } else {
                    // Move to next axis
                    this.state.axisIndex = Math.min(axes.length - 1, this.state.axisIndex + 1);
                }
                this.state.plotIndex = 0;
                this.state.pointIndex = 0;
                this.announceCurrentPosition();
                e.preventDefault();
                return true;

            case 'ArrowUp':
            case 'ArrowDown': {
                const axis = axes[this.state.axisIndex];
                const plotCount = axis?.plots?.length ?? 0;
                if (e.key === 'ArrowUp') {
                    this.state.plotIndex = Math.max(0, this.state.plotIndex - 1);
                } else {
                    this.state.plotIndex = Math.min(plotCount - 1, this.state.plotIndex + 1);
                }
                this.state.pointIndex = 0;
                this.announceCurrentPosition();
                e.preventDefault();
                return true;
            }

            case 'ArrowLeft':
            case 'ArrowRight': {
                const step = e.key === 'ArrowLeft' ? -1 : 1;
                this.state.pointIndex = Math.max(0, this.state.pointIndex + step);
                this.announceCurrentPosition();
                e.preventDefault();
                return true;
            }

            case 'Escape':
                this.state.active = false;
                this.announce('Keyboard navigation disabled');
                return true;
        }

        return false;
    }

    private announceCurrentPosition(): void {
        const axes = this.figure.axes;
        const axis = axes[this.state.axisIndex];
        if (!axis) return;

        const label = generateAxisLabel(axis);
        const plotInfo = axis.plots?.[this.state.plotIndex];
        const plotName = (plotInfo as any)?.name ?? `Plot ${this.state.plotIndex + 1}`;

        this.announce(`${label}. ${plotName}. Point ${this.state.pointIndex + 1}`);
        this.onNavigate?.(this.state);
    }

    private announce(text: string): void {
        if (this.announceEl) {
            this.announceEl.textContent = text;
        }
    }

    getState(): KeyboardNavState {
        return { ...this.state };
    }

    dispose(): void {
        this.announceEl?.remove();
        this.announceEl = null;
    }
}

// ---- Accessible Overlay ----

/**
 * Create an accessible description element for the chart.
 * Appends hidden DOM elements with ARIA attributes.
 */
export function createAccessibleOverlay(figure: Figure, container: HTMLElement): HTMLElement {
    const wrapper = document.createElement('div');
    wrapper.setAttribute('role', 'img');
    wrapper.setAttribute('aria-label', generateChartSummary(figure));
    wrapper.setAttribute('tabindex', '0');
    wrapper.style.cssText =
        'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;';

    // Add axis descriptions
    for (let i = 0; i < figure.axes.length; i++) {
        const axis = figure.axes[i];
        const desc = document.createElement('div');
        desc.setAttribute('role', 'group');
        desc.setAttribute('aria-label', generateAxisLabel(axis));
        desc.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;';
        wrapper.appendChild(desc);
    }

    container.appendChild(wrapper);
    return wrapper;
}
