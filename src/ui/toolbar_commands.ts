import { Observable } from '../reactive/observable';
import type { ToolType } from './interaction';

export interface Command {
    id: string;
    label: string;
    icon?: string;
    shortcut?: string;
    isEnabled?: () => boolean;
    isActive?: () => boolean;
    run: () => void;
}

export class CommandRegistry {
    private commands: Map<string, Command> = new Map();

    register(command: Command) {
        this.commands.set(command.id, command);
    }

    get(id: string): Command | undefined {
        return this.commands.get(id);
    }

    getAll(): Command[] {
        return Array.from(this.commands.values());
    }

    execute(id: string) {
        const cmd = this.commands.get(id);
        if (cmd && (!cmd.isEnabled || cmd.isEnabled())) {
            cmd.run();
        }
    }
}

export interface ToolbarState {
    activeTool: Observable<ToolType>;
    panels: Observable<{
        layers: boolean;
        annotations: boolean;
        settings: boolean;
        save: boolean;
    }>;
}
