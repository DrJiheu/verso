# Surface2D

- PlotKind: `surface2d`
- Family: Field/Raster/Vector
- AxisBuilder: `ax.addSurface2D(...)`
- Low-level constructor: `surface2d(axis, ...)`

## Focused Demo

Parity-oriented example showing one setting from each meaningful option group.

```ts
chart.addAxis((ax) => {
  ax.addSurface2D(values, {
    marker: "circle",
    markersize: 5,
    colormap: "viridis",
    colorrange: [0, 1],
    depth_shift: 0,
    visible: true,
    transparency: false,
    inspectable: true,
    inspector_label: (ctx) => `idx=${ctx.index}`,
    label: "Surface2D Demo",
    zorder: 3,
  });
});
```

## Option Groups

## Stroke & appearance
Status: `n/a`

Not applicable for this plot type.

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
Status: `done`

| Option | Type | Notes |
|---|---|---|
| `visible` | `boolean` | Visibility toggle. |
| `transparency` | `boolean` | Enable transparency-aware blending mode. |
| `overdraw / fxaa` | `boolean` | Rasterization and edge-smoothing controls. |

## Interaction
Status: `done`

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
