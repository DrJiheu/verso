
/**
 * Annotation Tool - Handles creation and manipulation of annotations
 */

import { Observable } from '../reactive/observable';
import { ArrowAnnotation, type Annotation, TextBoxAnnotation } from '../scene/annotation_model';

export type InteractionMode = 'select' | 'create-text' | 'create-arrow';

export class AnnotationTool {
    private annotations: Observable<Annotation[]>;
    private mode: Observable<InteractionMode>;
    private selectedAnnotation: Annotation | null = null;

    // Drag state
    private isDragging = false;
    private dragStart: { x: number, y: number } | null = null;
    private activeAnnotationInitialPos: { x: number, y: number } | null = null;
    private activeArrowInitialEnd: { x: number, y: number } | null = null;

    constructor(annotations: Observable<Annotation[]>) {
        this.annotations = annotations;
        this.mode = new Observable<InteractionMode>('select');
    }

    setMode(mode: InteractionMode) {
        this.mode.set(mode);
        if (mode !== 'select') {
            this.clearSelection();
        }
    }

    onMouseDown(x: number, y: number): boolean {
        const mode = this.mode.get();

        if (mode === 'select') {
            // Hit test
            const found = this.hitTest(x, y);
            if (found) {
                this.selectAnnotation(found);
                this.isDragging = true;
                this.dragStart = { x, y };
                this.activeAnnotationInitialPos = { x: found.x.get(), y: found.y.get() };
                if (found.type === 'arrow') {
                    const arrow = found as ArrowAnnotation;
                    this.activeArrowInitialEnd = { x: arrow.endX.get(), y: arrow.endY.get() };
                } else {
                    this.activeArrowInitialEnd = null;
                }
                return true; // Handled
            } else {
                this.clearSelection();
            }
        } else if (mode === 'create-text') {
            this.createTextBox(x, y);
            this.setMode('select'); // Switch back after creation
            return true;
        } else if (mode === 'create-arrow') {
            this.createArrow(x, y);
            this.setMode('select');
            return true;
        }

        return false;
    }

    onMouseMove(x: number, y: number): boolean {
        if (this.isDragging && this.selectedAnnotation && this.dragStart && this.activeAnnotationInitialPos) {
            const dx = x - this.dragStart.x;
            const dy = y - this.dragStart.y;

            // Update position
            this.selectedAnnotation.x.set(this.activeAnnotationInitialPos.x + dx);
            this.selectedAnnotation.y.set(this.activeAnnotationInitialPos.y + dy);

            // Move both tail and head for arrow drags.
            if (this.selectedAnnotation.type === 'arrow') {
                const arrow = this.selectedAnnotation as ArrowAnnotation;
                if (this.activeArrowInitialEnd) {
                    arrow.endX.set(this.activeArrowInitialEnd.x + dx);
                    arrow.endY.set(this.activeArrowInitialEnd.y + dy);
                }
            }
            return true;
        }
        return false;
    }

    onMouseUp(): boolean {
        if (this.isDragging) {
            this.isDragging = false;
            this.dragStart = null;
            this.activeAnnotationInitialPos = null;
            this.activeArrowInitialEnd = null;
            return true;
        }
        return false;
    }

    private hitTest(x: number, y: number): Annotation | null {
        const list = this.annotations.get();
        // Check in reverse order (top first)
        for (let i = list.length - 1; i >= 0; i--) {
            if (list[i].containsPoint(x, y, 5)) {
                return list[i];
            }
        }
        return null;
    }

    private selectAnnotation(ann: Annotation) {
        if (this.selectedAnnotation === ann) return;

        this.clearSelection();
        this.selectedAnnotation = ann;
        ann.selected.set(true);
    }

    private clearSelection() {
        if (this.selectedAnnotation) {
            this.selectedAnnotation.selected.set(false);
            this.selectedAnnotation = null;
        }
    }

    private createTextBox(x: number, y: number) {
        const id = `text-${Date.now()}`;
        const ann = new TextBoxAnnotation(id, x, y, 'New Text');

        const current = this.annotations.get();
        this.annotations.set([...current, ann]);

        this.selectAnnotation(ann);
    }

    private createArrow(x: number, y: number) {
        const id = `arrow-${Date.now()}`;
        const ann = new ArrowAnnotation(id, x, y, x + 40, y);

        const current = this.annotations.get();
        this.annotations.set([...current, ann]);

        this.selectAnnotation(ann);
    }

    dispose(): void {
        this.clearSelection();
        this.isDragging = false;
        this.dragStart = null;
        this.activeAnnotationInitialPos = null;
        this.activeArrowInitialEnd = null;
        this.mode.dispose();
    }
}
