# Scientific 3D Workflows

This guide shows practical, reproducible 3D workflows:

1. Surface + isosurface overlays
2. Volume slice-style rendering with clipping
3. Measurement overlays (point, segment distance, plane note)

## 1) Surface + IsoSurface Overlay

```ts
chart.addAxis3D((ax) => {
  ax.enable3D({ projection: 'perspective', distance: 20 })
    .axisBox3D({ showLabels: true, zTitle: 'Intensity' })
    .addSurface3D(surfaceValues, {
      width,
      height,
      xRange: [-5, 5],
      yRange: [-5, 5],
      zScale: 1.8,
      shading: 'lambert',
      wireframe: true
    })
    .addIsoSurface(volumeValues, {
      width: vw,
      height: vh,
      depth: vd,
      isoLevel: 0.45,
      maxFaces: 24000,
      opacity: 0.45
    });
});
```

## 2) Volume Slice + Clipping

```ts
chart.addAxis3D((ax) => {
  ax.addVolume(volumeValues, {
    width: vw,
    height: vh,
    depth: vd,
    mode: 'slice',
    sliceAxis: 'z',
    sliceIndex: Math.floor(vd / 2),
    clip: { xmin: -2, xmax: 2, ymin: -2, ymax: 2 },
    colormap: 'viridis',
    pointSize: 1.8
  });
});
```

## 3) 3D Measurement Overlays

```ts
chart.addAxis3D((ax) => {
  ax.addScatter3D(x, y, z, { size: 2.2 });

  const p = ax.addPointMarker3D([1, 2, 3], { name: 'probe' });
  const d = ax.addSegmentDistance3D([0, 0, 0], [2, 3, 4], { name: 'distance' });
  ax.addPlaneNote3D([0, 0, 0], [3, 0, 0], [0, 3, 0], { name: 'slice plane' });

  console.log('Distance:', d.distance());
  p.setPoint([1.1, 2.2, 3.3]);
});
```

## Reproducibility Checklist

- Lock your camera with presets (`Ctrl/Cmd + 1/2/3`, restore via `1/2/3`).
- Use fixed `sliceAxis` and `sliceIndex` for deterministic slice renders.
- Export state via `exportChartState(...)` for reproducible chart/view snapshots.
- Keep `axisBox3D` visibility and label settings explicit in code.
