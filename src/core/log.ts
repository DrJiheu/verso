import { getDebugConfig, type LogLevel } from './config';

type LogMethod = (...args: unknown[]) => void;

interface Logger {
    debug: LogMethod;
    info: LogMethod;
    warn: LogMethod;
    error: LogMethod;
}

const LOG_PRIORITY: Record<LogLevel, number> = {
    silent: 0,
    error: 1,
    warn: 2,
    info: 3,
    debug: 4
};

function shouldLog(level: LogLevel): boolean {
    const current = getDebugConfig().logLevel;
    return LOG_PRIORITY[current] >= LOG_PRIORITY[level] && current !== 'silent';
}

function emit(level: 'debug' | 'info' | 'warn' | 'error', scope: string, args: unknown[]): void {
    if (!shouldLog(level)) return;
    const prefix = `[${scope}]`;
    if (level === 'debug') console.debug(prefix, ...args);
    else if (level === 'info') console.info(prefix, ...args);
    else if (level === 'warn') console.warn(prefix, ...args);
    else console.error(prefix, ...args);
}

export function createLogger(scope: string): Logger {
    return {
        debug: (...args: unknown[]) => emit('debug', scope, args),
        info: (...args: unknown[]) => emit('info', scope, args),
        warn: (...args: unknown[]) => emit('warn', scope, args),
        error: (...args: unknown[]) => emit('error', scope, args)
    };
}
