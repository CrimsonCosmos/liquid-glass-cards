# liquid-glass-cards

An Apple-"Liquid Glass"-style card: `backdrop-filter` glass with a real
cursor-tracking hover *dent* (an SVG `feDisplacementMap` filter, not a CSS
trick) plus a spring-physics press-squish. Live demo:
`npm install && npm run dev`.

Extracted from [ramandu.com](https://www.ramandu.com)'s homepage
(`blue.ramandu.com`, the plain/phone side of the site — see
[wintern-next](https://github.com/CrimsonCosmos/wintern-next)'s
`middleware.ts` for the device-class routing that picks it).

## How it works

Three nested layers, each owning exactly one effect, because an SVG filter
and `backdrop-filter` can't safely share a compositing layer with each other
or with a `transform`:

- **`.glass-wrap`** — the press-driven squish `transform` + drop shadow.
- **`.glass-dent`** — the SVG displacement filter (the hover dent), clipped
  to the card's rounded silhouette.
- **`.glass-inner`** (`LiquidGlassCard.tsx`'s actual `<section>`) —
  `backdrop-filter: blur() saturate()` + tint + border. The real "glass."

Every frame, a tiny `<canvas>` renders a radial displacement map (a
grayscale normal-map-like gradient centered on the cursor) into a data URL
fed to an `feImage`/`feDisplacementMap` pair — so the dent follows the
cursor and its strength eases in/out via a hand-rolled critically-damped
spring (`stiffness`/`damping` constants in the component), not a CSS
transition.

## Known limitation: broken in Safari

**The hover dent does not render in Safari** — confirmed directly: forcing
an extreme uniform displacement on a live card visibly distorts it in
Chrome/Firefox and does *nothing* in Safari, even with `feImage`/`xlink:href`
and the filter reference individually verified working via console
diagnostics. WebKit just doesn't apply `feDisplacementMap` output when the
filter is attached via CSS `filter` on an HTML element, as opposed to native
SVG content.

Two rewrites were attempted and **both were reverted** for not reproducing
the real "poke gel and it dents" look:

1. A WebGL rewrite that warped only the card's own gradient background,
   leaving DOM text/buttons untouched — worked, but warping a smooth
   two-color gradient with no text/edges to displace read as nothing.
2. A pure-CSS lens (a masked, scaled-up duplicate of the card following the
   cursor via `mask-image` + `transform: scale`) — also Safari-compatible,
   but visually wrong on sight.

Until revisited, Safari users get the static glass styling and the
press-squish (pure CSS `transform`, unaffected) but not the hover dent. The
likely fix, if picked back up: rasterize the card to a texture and distort
*that* in WebGL/Canvas2D, rather than reconstructing content from scratch.
Full history is in the comment block at the top of
`src/LiquidGlassCard.tsx`.

## Note on sync

This is a periodic snapshot of the source published from the
[wintern-next](https://github.com/CrimsonCosmos/wintern-next) monorepo, not
a live two-way mirror.
