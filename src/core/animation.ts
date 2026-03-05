export interface AnimationFrameInfo {
    timeMs: number;
    progress: number;
    deltaMs: number;
    frame: number;
    playing: boolean;
}

export interface AnimationOptions {
    durationMs: number;
    fps?: number;
    loop?: boolean;
    onFrame?: (info: AnimationFrameInfo) => void;
}

export interface RecordOptions extends AnimationOptions {
    includeFirstFrame?: boolean;
}

export class AnimationController {
    private requestRender?: () => void;
    private captureFrame?: () => Promise<ImageData | null>;
    private running = false;
    private rafId: number | null = null;
    private startTime = 0;
    private lastTick = 0;
    private currentTime = 0;
    private frameIndex = 0;
    private options: AnimationOptions = { durationMs: 1000, fps: 60, loop: false };

    constructor(opts?: {
        requestRender?: () => void;
        captureFrame?: () => Promise<ImageData | null>;
    }) {
        this.requestRender = opts?.requestRender;
        this.captureFrame = opts?.captureFrame;
    }

    isPlaying(): boolean {
        return this.running;
    }

    getTime(): number {
        return this.currentTime;
    }

    play(options?: Partial<AnimationOptions>) {
        this.options = { ...this.options, ...(options || {}) };
        if (this.running) return;
        this.running = true;
        this.startTime = performance.now() - this.currentTime;
        this.lastTick = performance.now();
        this.tick();
    }

    pause() {
        if (!this.running) return;
        this.running = false;
        if (this.rafId !== null) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
    }

    stop() {
        this.pause();
        this.currentTime = 0;
        this.frameIndex = 0;
    }

    seek(timeMs: number) {
        this.currentTime = Math.max(0, timeMs);
        this.frameIndex = Math.floor(this.currentTime / this.getFrameInterval());
        this.emitFrame(0);
        this.requestRender?.();
    }

    async record(options: RecordOptions): Promise<ImageData[]> {
        const opts: AnimationOptions = { ...this.options, ...(options || {}) };
        const frames: ImageData[] = [];
        const fps = opts.fps ?? 60;
        const dt = 1000 / fps;
        const duration = Math.max(1, opts.durationMs);
        const totalFrames = Math.max(1, Math.floor(duration / dt));

        if (options.includeFirstFrame !== false) {
            this.currentTime = 0;
            this.frameIndex = 0;
            opts.onFrame?.(this.buildFrameInfo(0));
            this.requestRender?.();
            if (this.captureFrame) {
                const frame = await this.captureFrame();
                if (frame) frames.push(frame);
            }
        }

        for (let i = 1; i <= totalFrames; i++) {
            this.currentTime = Math.min(duration, i * dt);
            this.frameIndex = i;
            opts.onFrame?.(this.buildFrameInfo(dt));
            this.requestRender?.();
            if (this.captureFrame) {
                const frame = await this.captureFrame();
                if (frame) frames.push(frame);
            }
        }

        return frames;
    }

    private tick = () => {
        if (!this.running) return;
        const now = performance.now();
        const delta = now - this.lastTick;
        this.lastTick = now;

        const duration = Math.max(1, this.options.durationMs);
        this.currentTime = now - this.startTime;

        if (this.currentTime >= duration) {
            if (this.options.loop) {
                this.startTime = now;
                this.currentTime = 0;
            } else {
                this.currentTime = duration;
                this.emitFrame(delta);
                this.pause();
                return;
            }
        }

        this.frameIndex += 1;
        this.emitFrame(delta);
        this.requestRender?.();
        this.rafId = requestAnimationFrame(this.tick);
    };

    private emitFrame(deltaMs: number) {
        this.options.onFrame?.(this.buildFrameInfo(deltaMs));
    }

    private buildFrameInfo(deltaMs: number): AnimationFrameInfo {
        const duration = Math.max(1, this.options.durationMs);
        const progress = Math.min(1, Math.max(0, this.currentTime / duration));
        return {
            timeMs: this.currentTime,
            progress,
            deltaMs,
            frame: this.frameIndex,
            playing: this.running
        };
    }

    private getFrameInterval(): number {
        const fps = this.options.fps ?? 60;
        return 1000 / fps;
    }
}
