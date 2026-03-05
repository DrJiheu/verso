import { describe, expect, it, vi } from 'vitest';
import { Camera3D } from '../../scene/camera3d';
import { Camera3DController } from '../../interaction/camera3d_controller';

function pointerEventLike(clientX: number, clientY: number, extras: Record<string, unknown> = {}): PointerEvent {
    return {
        clientX,
        clientY,
        button: 0,
        shiftKey: false,
        preventDefault: () => { },
        stopPropagation: () => { },
        ...extras
    } as unknown as PointerEvent;
}

function wheelEventLike(clientX: number, clientY: number, deltaY: number): WheelEvent {
    return {
        clientX,
        clientY,
        deltaY,
        preventDefault: () => { },
        stopPropagation: () => { }
    } as unknown as WheelEvent;
}

describe('camera3d controller', () => {
    it('applies deterministic orbit/pan/dolly interactions on 3D axes', () => {
        const canvas = document.createElement('canvas');
        (canvas as any).getBoundingClientRect = () => ({
            left: 10,
            top: 20,
            width: 200,
            height: 100,
            right: 210,
            bottom: 120,
            x: 10,
            y: 20,
            toJSON: () => ({})
        });

        const camera = new Camera3D({
            target: [0, 0, 0],
            yaw: 0,
            pitch: 0,
            distance: 10,
            orbitSensitivity: 0.01,
            zoomSensitivity: 0.01
        });
        const onRequestRender = vi.fn();
        const axis = {
            is3D: true,
            camera3D: camera,
            viewport: { x: 0, y: 0, w: 1, h: 1 },
            onRequestRender
        };
        const figure = {
            canvas,
            axes: [axis]
        };

        const controller = new Camera3DController(figure as any);

        (controller as any).onPointerDown(pointerEventLike(40, 50));
        (controller as any).onPointerMove(pointerEventLike(60, 30));
        (controller as any).onPointerUp(pointerEventLike(60, 30));
        expect(camera.yaw).toBeCloseTo(-0.2, 6);
        expect(camera.pitch).toBeCloseTo(0.2, 6);

        const beforePan = [...camera.target] as [number, number, number];
        (controller as any).onPointerDown(pointerEventLike(60, 30, { shiftKey: true }));
        (controller as any).onPointerMove(pointerEventLike(70, 40, { shiftKey: true }));
        (controller as any).onPointerUp(pointerEventLike(70, 40));
        expect(camera.target).not.toEqual(beforePan);

        const beforeDolly = camera.distance;
        (controller as any).onWheel(wheelEventLike(70, 40, 100));
        expect(camera.distance).toBeGreaterThan(beforeDolly);
        expect(onRequestRender).toHaveBeenCalled();

        const beforeDisposeWheel = camera.distance;
        controller.dispose();
        (controller as any).onWheel(wheelEventLike(70, 40, -100));
        expect(camera.distance).toBeCloseTo(beforeDisposeWheel, 8);
    });
});
