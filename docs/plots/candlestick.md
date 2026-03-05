# Candlestick

- PlotKind: `candlestick`
- Family: Core 2D
- AxisBuilder: `ax.addCandlestick(...)`
- Low-level constructor: `candlestick(axis, ...)`

## Focused Demo

Parity-oriented example showing one setting from each meaningful option group.

```ts
chart.addAxis((ax) => {
  ax.addCandlestick(x, open, high, low, close, {
    color: "#2563eb",
    linewidth: 2,
    marker: "circle",
    markersize: 5,
    depth_shift: 0,
    visible: true,
    transparency: false,
    inspectable: true,
    inspector_label: (ctx) => `idx=${ctx.index}`,
    label: "Candlestick Demo",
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
Status: `n/a`

Not applicable for this plot type.

## Geometry & transforms
Status: `planned`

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
