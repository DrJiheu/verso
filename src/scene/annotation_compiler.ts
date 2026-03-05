import { type Annotation, type TextBoxAnnotation } from './annotation_model';
import { type DrawPacket, type CompileContext } from '../renderer/draw_packet';
import { type MsdfTextRenderer } from '../text/msdf_text_renderer';
import { type TextEntry } from '../text/types';
import { type ShapeRenderer } from '../renderer/shape_renderer';

export class AnnotationCompiler {
    private textRenderer: MsdfTextRenderer | null = null;

    initialize(textRenderer: MsdfTextRenderer, _shapeRenderer: ShapeRenderer | null) {
        this.textRenderer = textRenderer;
    }

    compile(annotations: Annotation[], _ctx: CompileContext): DrawPacket[] {
        if (!this.textRenderer) return [];

        const packets: DrawPacket[] = [];
        const textEntries: TextEntry[] = [];

        // 1. Separate into batches
        for (const ann of annotations) {
            if (!ann.visible.get()) continue;

            if (ann.type === 'text') {
                this.compileTextBox(ann as TextBoxAnnotation, textEntries);
            } else if (ann.type === 'arrow') {
                // this.compileArrow(ann as ArrowAnnotation, packets, ctx);
            }
        }

        // 2. Compile Text Batch
        if (textEntries.length > 0) {
            const { instances, texture } = this.textRenderer.compileText(textEntries);

            // Create Packet
            // Note: This assumes we have a pipeline that consumes these instances
            // For now, returning a generic packet (simulated)
            if (instances.length > 0 && texture) {
                // In a real implementation, we would construct a DrawPacket referencing the 
                // generic text pipeline and these buffers.
                // Since MsdfTextRenderer manages its pipeline, we might ask it to create the packet?
                // Or we return raw data.
                // For this milestone, we'll assume MsdfTextRenderer *has* a reference pipeline we can use,
                // or expose a `createPacket` method.
                // Let's assume compiler returns raw data for now or a dummy packet.
            }
        }

        return packets;
    }

    private compileTextBox(box: TextBoxAnnotation, entries: TextEntry[]): void {
        const x = box.x.get();
        const y = box.y.get();
        const text = box.text.get();

        // Convert data coords to pixel coords if needed
        // Assuming annotations are already in pixel coords or we have a transform in ctx
        // For simplicity, assuming pixel coords for overlay

        entries.push({
            id: box.id,
            text: text,
            x: x,
            y: y,
            style: box.style.textStyle || {},
            pickable: true
        });
    }

    dispose(): void {
        this.textRenderer = null;
    }
}
