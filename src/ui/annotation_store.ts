import type {
    AnnotationRecord,
    BandAnnotationOptions,
    BoxAnnotationOptions,
    CalloutAnnotationOptions,
    LineAnnotationOptions,
    PathAnnotationOptions,
    TextAnnotationOptions
} from './annotations';

type AnnotationKind = AnnotationRecord['type'];

type OptionsByKind = {
    text: TextAnnotationOptions;
    band: BandAnnotationOptions;
    box: BoxAnnotationOptions;
    line: LineAnnotationOptions;
    callout: CalloutAnnotationOptions;
    path: PathAnnotationOptions;
};

type StoredAnnotation =
    | { id: string; type: 'text'; opts: TextAnnotationOptions }
    | { id: string; type: 'band'; opts: BandAnnotationOptions }
    | { id: string; type: 'box'; opts: BoxAnnotationOptions }
    | { id: string; type: 'line'; opts: LineAnnotationOptions }
    | { id: string; type: 'callout'; opts: CalloutAnnotationOptions }
    | { id: string; type: 'path'; opts: PathAnnotationOptions };

export class AnnotationStore {
    private readonly byId = new Map<string, StoredAnnotation>();
    private order: string[] = [];

    public add<K extends AnnotationKind>(type: K, id: string, opts: OptionsByKind[K]): void {
        const existing = this.byId.get(id);
        if (!existing) {
            this.order.push(id);
        }
        this.byId.set(id, { id, type, opts } as StoredAnnotation);
    }

    public remove(id: string): StoredAnnotation | undefined {
        const existing = this.byId.get(id);
        if (!existing) return undefined;
        this.byId.delete(id);
        const idx = this.order.indexOf(id);
        if (idx !== -1) this.order.splice(idx, 1);
        return existing;
    }

    public has(id: string): boolean {
        return this.byId.has(id);
    }

    public getStored(id: string): StoredAnnotation | undefined {
        return this.byId.get(id);
    }

    public getRecord(id: string): AnnotationRecord | null {
        const entry = this.byId.get(id);
        if (!entry) return null;
        switch (entry.type) {
            case 'text':
                return { type: 'text', ...entry.opts };
            case 'band':
                return { type: 'band', ...entry.opts };
            case 'box':
                return { type: 'box', ...entry.opts };
            case 'line':
                return { type: 'line', ...entry.opts };
            case 'callout':
                return { type: 'callout', ...entry.opts };
            case 'path':
                return { type: 'path', ...entry.opts };
            default:
                return null;
        }
    }

    public getOrder(): readonly string[] {
        return this.order;
    }

    public setOrder(ids: string[]): void {
        const seen = new Set<string>();
        const next: string[] = [];

        for (const id of ids) {
            if (seen.has(id)) continue;
            if (!this.byId.has(id)) continue;
            seen.add(id);
            next.push(id);
        }

        for (const id of this.order) {
            if (seen.has(id)) continue;
            seen.add(id);
            next.push(id);
        }

        this.order = next;
    }

    public move(fromId: string, toId: string): boolean {
        if (fromId === toId) return false;
        const fromIdx = this.order.indexOf(fromId);
        const toIdx = this.order.indexOf(toId);
        if (fromIdx === -1 || toIdx === -1) return false;

        this.order.splice(fromIdx, 1);
        let insertAt = this.order.indexOf(toId);
        if (fromIdx < toIdx) insertAt++;
        this.order.splice(insertAt, 0, fromId);
        return true;
    }

    public getOrderedRecords(): AnnotationRecord[] {
        const out: AnnotationRecord[] = [];
        for (const id of this.order) {
            const rec = this.getRecord(id);
            if (rec) out.push(rec);
        }
        return out;
    }

    public clear(): void {
        this.byId.clear();
        this.order = [];
    }
}
