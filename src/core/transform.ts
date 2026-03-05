export const TRANSFORM_WGSL = `
struct Scale {
    x_type: f32,    // 0=Linear, 1=Log, 2=Symlog
    y_type: f32,
    x_thresh: f32,  // Linear threshold for Symlog (or base for Log if needed)
    y_thresh: f32,
};

fn transform_val(v: f32, t: f32, thresh: f32) -> f32 {
    // Linear (0.0)
    if (t < 0.5) {
        return v;
    }
    
    // Log (1.0)
    if (t < 1.5) {
        // Ln match
        return log(max(v, 1e-10)); 
    }
    
    // Symlog (2.0)
    if (t < 2.5) {
        // sign(v) * ln(1 + |v|/thresh)
        let s = sign(v);
        let safe_thresh = max(thresh, 0.001);
        return s * log(1.0 + abs(v) / safe_thresh); 
    }

    return v;
}

fn transform_x(v: f32, s: Scale) -> f32 {
    return transform_val(v, s.x_type, s.x_thresh);
}

fn transform_y(v: f32, s: Scale) -> f32 {
    return transform_val(v, s.y_type, s.y_thresh);
}
`;
