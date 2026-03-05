import { ANNOTATION_PICKING_UNIFORM_BYTES, ANNOTATION_SHAPE_WGSL } from '../../ui/annotation_shape_compiler';

describe('Annotation shape picking uniform layout', () => {
    it('allocates enough uniform bytes for PickingUniforms alignment', () => {
        expect(ANNOTATION_SHAPE_WGSL).toContain('struct PickingUniforms');
        expect(ANNOTATION_SHAPE_WGSL).toContain('_pad0: vec3<u32>');
        expect(ANNOTATION_PICKING_UNIFORM_BYTES).toBe(32);
    });
});
