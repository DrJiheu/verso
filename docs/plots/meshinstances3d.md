# MeshInstances3D

- PlotKind: `meshinstances3d`
- Family: 3D
- AxisBuilder: `ax.addMeshInstances3D(...)`
- Low-level constructor: `meshInstances3d(axis, ...)`

## Focused Demo

Parity-oriented example showing one setting from each meaningful option group.

```ts
chart.addAxis((ax) => {
  ax.addMeshInstances3D(vertices, indices, instances, {
    color: "#2563eb",
    linewidth: 2,
    marker: "circle",
    markersize: 5,
    colormap: "viridis",
    colorrange: [0, 1],
    depth_shift: 0,
    visible: true,
    transparency: false,
    inspectable: true,
    inspector_label: (ctx) => `idx=${ctx.index}`,
    label: "MeshInstances3D Demo",
    zorder: 3,
  });
});
```

## Option Groups

## Stroke & appearance
Status: `done`

| Option | Type | Notes |
|---|---|---|
| `color` | `Color` | Primary stroke/tint color. |
| `linewidth` | `number` | Stroke width for line-like primitives. |
| `linestyle` | `string` | Stroke pattern for line-like plots. |

## Fill & marker
Status: `done`

| Option | Type | Notes |
|---|---|---|
| `fillcolor` | `Color` | Primary fill color for area/cell/marker fills. |
| `marker` | `string` | Marker glyph for point-like plots. |
| `markersize` | `number` | Marker size alias for point-like plots. |

## Color mapping
Status: `done`

| Option | Type | Notes |
|---|---|---|
| `colormap` | `ColormapName` | Scalar-to-color mapping palette. |
| `colorrange / vmin / vmax` | `[number, number] | number` | Scalar normalization range controls. |
| `lowclip / highclip / nan_color` | `Color` | Out-of-range and NaN override colors. |

## Geometry & transforms
Status: `done`

| Option | Type | Notes |
|---|---|---|
| `model / space` | `transform options` | Object-space or projection-space transform controls. |
| `depth_shift` | `number` | Depth-bias control for overlay ordering. |
| `clip / clip_planes` | `clip options` | Spatial clipping controls when supported. |

## Rendering & visibility
Status: `partial`

| Option | Type | Notes |
|---|---|---|
| `visible` | `boolean` | Visibility toggle. |
| `transparency` | `boolean` | Enable transparency-aware blending mode. |
| `overdraw / fxaa` | `boolean` | Rasterization and edge-smoothing controls. |

## Interaction
Status: `partial`

| Option | Type | Notes |
|---|---|---|
| `inspectable` | `boolean` | Enable/disable picker/tooltip participation. |
| `inspector_label` | `string | fn` | Custom inspector label formatter. |
| `inspector_hover / inspector_clear` | `fn` | Inspector hover lifecycle callbacks. |

## Plot metadata & layout
Status: `done`

| Option | Type | Notes |
|---|---|---|
| `label / name` | `string` | Legend and inspector display name controls. |
| `zorder / zOrder` | `number` | Draw-order override aliases. |
| `axis / figure / cycle / legendgroup` | `layout options` | Plot placement and grouping metadata. |
