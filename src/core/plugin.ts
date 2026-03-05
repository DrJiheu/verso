/**
 * Plugin / Extension System
 *
 * Provides a standardized way to extend the chart library with custom
 * functionality. Plugins can register new plot types, add tools,
 * hook into the render lifecycle, and modify chart behavior.
 */

import type { Figure } from '../scene/figure';

// ---- Plugin Interface ----

export interface ChartPlugin {
    /** Unique plugin name. */
    readonly name: string;
    /** Optional version string. */
    readonly version?: string;

    /**
     * Called when the plugin is installed on a figure.
     * Use this to register plot types, add event listeners, etc.
     */
    install(ctx: PluginContext): void;

    /**
     * Called when the plugin is uninstalled.
     * Clean up any resources, event listeners, etc.
     */
    uninstall?(ctx: PluginContext): void;
}

/**
 * Context provided to plugins during install/uninstall.
 */
export interface PluginContext {
    /** The figure instance. */
    figure: Figure;
    /** Register a custom plot type. */
    registerPlotType(name: string, factory: PlotFactory): void;
    /** Register a render hook that runs before each frame. */
    onBeforeRender(hook: RenderHook): () => void;
    /** Register a render hook that runs after each frame. */
    onAfterRender(hook: RenderHook): () => void;
    /** Register a lifecycle hook for dispose. */
    onDispose(hook: () => void): void;
    /** Access shared plugin storage. */
    storage: Map<string, unknown>;
}

export type PlotFactory = (axis: any, ...args: any[]) => any;
export type RenderHook = (figure: Figure) => void;

// ---- Plugin Registry ----

/**
 * Manages plugin installation, lifecycle, and coordination.
 */
export class PluginRegistry {
    private plugins = new Map<string, ChartPlugin>();
    private plotTypes = new Map<string, PlotFactory>();
    private beforeRenderHooks: RenderHook[] = [];
    private afterRenderHooks: RenderHook[] = [];
    private disposeHooks: (() => void)[] = [];
    private storage = new Map<string, unknown>();
    private figure: Figure;

    constructor(figure: Figure) {
        this.figure = figure;
    }

    /**
     * Install a plugin.
     */
    use(plugin: ChartPlugin): this {
        if (this.plugins.has(plugin.name)) {
            console.warn(`Plugin "${plugin.name}" is already installed.`);
            return this;
        }

        const ctx = this.createContext();
        plugin.install(ctx);
        this.plugins.set(plugin.name, plugin);
        return this;
    }

    /**
     * Uninstall a plugin by name.
     */
    remove(name: string): boolean {
        const plugin = this.plugins.get(name);
        if (!plugin) return false;

        if (plugin.uninstall) {
            const ctx = this.createContext();
            plugin.uninstall(ctx);
        }

        this.plugins.delete(name);
        return true;
    }

    /**
     * Check if a plugin is installed.
     */
    has(name: string): boolean {
        return this.plugins.has(name);
    }

    /**
     * Get a registered plot type factory.
     */
    getPlotType(name: string): PlotFactory | undefined {
        return this.plotTypes.get(name);
    }

    /**
     * Get all registered plot type names.
     */
    getPlotTypeNames(): string[] {
        return [...this.plotTypes.keys()];
    }

    /**
     * Run before-render hooks.
     */
    runBeforeRender(): void {
        for (const hook of this.beforeRenderHooks) {
            try {
                hook(this.figure);
            } catch (e) {
                console.error('Plugin before-render hook error:', e);
            }
        }
    }

    /**
     * Run after-render hooks.
     */
    runAfterRender(): void {
        for (const hook of this.afterRenderHooks) {
            try {
                hook(this.figure);
            } catch (e) {
                console.error('Plugin after-render hook error:', e);
            }
        }
    }

    /**
     * Dispose all plugins and clean up.
     */
    dispose(): void {
        // Run dispose hooks
        for (const hook of this.disposeHooks) {
            try {
                hook();
            } catch (e) {
                console.error('Plugin dispose hook error:', e);
            }
        }

        // Uninstall all plugins
        for (const [name, plugin] of this.plugins) {
            if (plugin.uninstall) {
                try {
                    plugin.uninstall(this.createContext());
                } catch (e) {
                    console.error(`Plugin "${name}" uninstall error:`, e);
                }
            }
        }

        this.plugins.clear();
        this.plotTypes.clear();
        this.beforeRenderHooks = [];
        this.afterRenderHooks = [];
        this.disposeHooks = [];
        this.storage.clear();
    }

    /**
     * Number of installed plugins.
     */
    get size(): number {
        return this.plugins.size;
    }

    /**
     * List installed plugin names.
     */
    get names(): string[] {
        return [...this.plugins.keys()];
    }

    private createContext(): PluginContext {
        return {
            figure: this.figure,
            registerPlotType: (name: string, factory: PlotFactory) => {
                this.plotTypes.set(name, factory);
            },
            onBeforeRender: (hook: RenderHook) => {
                this.beforeRenderHooks.push(hook);
                return () => {
                    const idx = this.beforeRenderHooks.indexOf(hook);
                    if (idx >= 0) this.beforeRenderHooks.splice(idx, 1);
                };
            },
            onAfterRender: (hook: RenderHook) => {
                this.afterRenderHooks.push(hook);
                return () => {
                    const idx = this.afterRenderHooks.indexOf(hook);
                    if (idx >= 0) this.afterRenderHooks.splice(idx, 1);
                };
            },
            onDispose: (hook: () => void) => {
                this.disposeHooks.push(hook);
            },
            storage: this.storage
        };
    }
}
