# Roadmap (GlMakie-Quality)

Start date: February 4, 2026.
End date: February 4, 2026.

---

# Roadmap v2 (Beyond GlMakie Parity)

Start date: February 4, 2026.

**Legend**
- [ ] Not started
- [x] Done

**Phase 5: Layout + Theming System (Makie-level ergonomics)**
- [x] Full layout engine parity: grids, rows/cols, nested layouts, auto sizing, anchors.
- [x] Axis linking + shared limits across subplots (linkx/linky).
- [x] Global theme registry + per-axis overrides.
- [x] Reusable figure templates (dashboard presets).
- [x] Centralized typography (font fallback chain, locale-aware numerals).

**Phase 6: 2D Plot Expansion**
- [x] Band / fill_between plot.
- [x] `contourf` fills with banded + smooth shading.
- [x] `surface2d` (heightmap-like) with lighting.
- [x] Vector fields (`quiver`, `streamplot`) with arrow styling.
- [x] `errorbars`, `fill_between` variants, `step` plots.
- [x] `bar`/`hist`/`heatmap` categorical axes support.
- [x] Image shaders: gamma, contrast, colormap + alpha masks.

**Phase 7: 3D Core**
- [ ] 3D camera (orbit/pan/zoom), perspective + orthographic.
- [ ] 3D primitives: `mesh`, `surface`, `volume` (basic raymarch).
- [ ] 3D axes, grid, tick labels, billboarding for text.
- [ ] Depth-aware picking + selection in 3D.

**Phase 8: Interaction & UX**
- [x] Data inspector (hover tooltips with custom formatters).
- [x] Brushing + lasso selection.
- [x] Crosshair + slice tools (linked readouts).
- [x] Animation API (recording frames, timeline control).
- [x] Keyboard shortcuts + navigation presets.

**Phase 9: Performance & Rendering Quality**
- [x] GPU-driven text layout caching (multi-atlas, glyph eviction).
- [x] Render graph & pass scheduling (reduce redundant passes).
- [x] GPU instancing for annotations + legends.
- [x] Subpixel snap + pixel ratio adaptive rendering.
- [x] Memory profiling + resource lifetime dashboard.

**Phase 10: Export & Interop**
- [ ] Vector export (SVG/PDF for text + lines).
- [ ] HiDPI raster export (PNG/WebP).
- [ ] WebGPU capture/trace hooks for bug reports.
- [ ] Dataframe interop helpers + schema validation.

**Phase 11: Demo Coverage & Docs**
- [x] Basic plot demos: line/scatter/bars/hist/step/errorbars/band + categorical axes.
- [x] Interaction demo: brush/lasso/slice/crosshair/selection + data inspector.
- [x] Vector field demos: quiver + streamplot.
- [x] Text/UI demos: text annotations, legend, colorbar (DOM vs GPU).
- [x] Export/interop demos: export panel + CSV load example.

**Legend**
- [ ] Not started
- [x] Done

**Phase 0: Stability & Baselines**
- [x] Fix WGSL float literal overflow in Heatmap/Datashader/Contourf.
- [x] Add R32Float texture upload alignment helper and use it in heatmap/datashader/contourf.
- [x] Batch pan/zoom limit updates to avoid redundant renders.
- [x] Add dispose guards to renderer/annotations to prevent post-dispose access.
- [x] Add a render/perf HUD (frame time, compile time, draw calls).
- [x] Add a repeatable perf test scene (overlay demo + large data).
- [x] Add validation error scopes + debug labels for pipelines, bind groups, buffers.
- [x] Add a regression test for resource disposal (no post-dispose updates).

**Phase 1: Interaction Smoothness**
- [x] Decouple input sampling from render loop (coalesce events).
- [x] Cache axis tick labels and only recompute when limits/format change.
- [x] Move annotation layout to incremental updates and cached glyph atlases.
- [x] Reduce forced layout reads on pan/zoom (avoid DOM measurements in frame).
- [x] Add LOD fallback for dense overlays during interaction.

**Phase 2: Rendering Correctness & Robustness**
- [x] Centralize pipeline caching and bind group layouts with strict validation.
- [x] Validate buffer sizes vs WGSL structs at build time (generated constants).
- [x] Unit tests for WGSL packing and uniform layouts.
- [x] Optional GPU validation mode toggles in dev.

**Phase 3: Feature Parity**
- [x] Colormaps, normalized scaling, log/linear/soft range mapping.
- [x] Heatmap, image, contourf parity with Makie features.
- [x] Contour labels + per-level styling (colors/widths/opacities).
- [x] Image plot (RGBA textures) with extent/origin support.
- [x] Image demo + usage snippet.
- [x] Contour labels demo.
- [x] Legends, colorbars, annotations parity.
- [x] Log/symlog-aware colorbar ticks and normalized positioning.
- [x] Pick/hover tooltips, selection, crosshair.

**Phase 4: API/Docs/Examples**
- [x] Solidify API surface (plot registry + consistent option naming).
- [x] Tutorial gallery and performance notes.
- [x] Dataset loaders + streaming examples.
