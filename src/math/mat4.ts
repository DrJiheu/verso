export type Mat3 = Float32Array; // 9 elements
export type Mat4 = Float32Array; // 16 elements
export type Rect = { x: number; y: number; w: number; h: number };

export function mat4Identity(): Mat4 {
    return new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1
    ]);
}

export function mat4Ortho(left: number, right: number, bottom: number, top: number, near: number, far: number): Mat4 {
    const lr = 1 / (left - right);
    const bt = 1 / (bottom - top);
    const nf = 1 / (near - far);
    const out = new Float32Array(16);
    out[0] = -2 * lr;
    out[5] = -2 * bt;
    out[10] = 2 * nf;
    out[12] = (left + right) * lr;
    out[13] = (top + bottom) * bt;
    out[14] = (far + near) * nf;
    out[15] = 1;
    return out;
}

export function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4 + 0];
        const b1 = b[c * 4 + 1];
        const b2 = b[c * 4 + 2];
        const b3 = b[c * 4 + 3];
        out[c * 4 + 0] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
}

export function mat4Perspective(fovyRad: number, aspect: number, near: number, far: number): Mat4 {
    const f = 1.0 / Math.tan(fovyRad * 0.5);
    const nf = 1.0 / (near - far);
    const out = new Float32Array(16);
    out[0] = f / Math.max(1e-6, aspect);
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = (2 * far * near) * nf;
    return out;
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
    const len = Math.hypot(x, y, z);
    if (len <= 1e-12) return [0, 0, 0];
    return [x / len, y / len, z / len];
}

function cross3(ax: number, ay: number, az: number, bx: number, by: number, bz: number): [number, number, number] {
    return [
        ay * bz - az * by,
        az * bx - ax * bz,
        ax * by - ay * bx
    ];
}

export function mat4LookAt(
    eye: [number, number, number],
    target: [number, number, number],
    up: [number, number, number] = [0, 1, 0]
): Mat4 {
    const [ex, ey, ez] = eye;
    const [tx, ty, tz] = target;
    const [ux, uy, uz] = up;

    const [fx, fy, fz] = normalize3(tx - ex, ty - ey, tz - ez);
    let [rx, ry, rz] = cross3(fx, fy, fz, ux, uy, uz);
    [rx, ry, rz] = normalize3(rx, ry, rz);
    let [ux2, uy2, uz2] = cross3(rx, ry, rz, fx, fy, fz);
    [ux2, uy2, uz2] = normalize3(ux2, uy2, uz2);

    const out = new Float32Array(16);
    out[0] = rx; out[4] = ry; out[8] = rz; out[12] = -(rx * ex + ry * ey + rz * ez);
    out[1] = ux2; out[5] = uy2; out[9] = uz2; out[13] = -(ux2 * ex + uy2 * ey + uz2 * ez);
    out[2] = -fx; out[6] = -fy; out[10] = -fz; out[14] = fx * ex + fy * ey + fz * ez;
    out[3] = 0; out[7] = 0; out[11] = 0; out[15] = 1;
    return out;
}

export function mat3FromMat4(m4: Mat4): Mat3 {
    // Take top-left 3x3 (ignoring z mostly for 2D, but useful for 2D transforms)
    const out = new Float32Array(9);
    out[0] = m4[0]; out[1] = m4[1]; out[2] = 0;
    out[3] = m4[4]; out[4] = m4[5]; out[5] = 0;
    out[6] = m4[12]; out[7] = m4[13]; out[8] = 1;
    return out;
}

// 2D Transform Helpers
export function transformPoint(px: number, py: number, m: Mat4): { x: number, y: number } {
    const x = px * m[0] + py * m[4] + m[12];
    const y = px * m[1] + py * m[5] + m[13];
    return { x, y };
}
