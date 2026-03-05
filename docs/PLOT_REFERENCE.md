# Plot Reference

This section is organized per plot type, similar to Makie-style references:

- What the plot is for
- `AxisBuilder` and low-level constructor signatures
- Minimal and advanced code examples
- Full option API with defaults and notes

## Usage Style

Two equivalent APIs are supported:

```ts
// Fluent AxisBuilder API
chart.addAxis((ax) => {
  ax.addContour(values, { width, height });
});
```

```ts
// Low-level plot constructor API
import { contour } from 'webgpu-chart';
contour(axis, values, { width, height });
```

## Plot Pages

## Core 2D

- [Contour](./plots/contour.md)
- [Option Parity Matrix](./OPTION_PARITY_MATRIX.md)
- [All Plot Option Pages](./plots/README.md)

Per-plot Phase 25 pages now live under `docs/plots/*` and include:
- grouped option tables by parity target group
- focused parity demo snippet per plot
- support status per option group synced from `docs/OPTION_PARITY_MATRIX.md`
