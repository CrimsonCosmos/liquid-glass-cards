"use client";
import { useEffect, useId, useRef } from "react";

// KNOWN ISSUE: the hover dent below (an SVG `feDisplacementMap` filter applied via
// CSS `filter`) does not render in Safari. Confirmed directly: forcing an extreme
// uniform +255px displacement on a live card produced zero visible effect in Safari,
// even though the same forced value clearly distorts the card in Chrome/Firefox — so
// this isn't a subtlety or timing issue, Safari's WebKit engine just doesn't apply
// feDisplacementMap output when the filter is attached to an HTML element via CSS
// `filter` (as opposed to native SVG content). Pointer events, the `filter` reference,
// and the underlying `feImage`/`xlink:href` data URL were all individually verified
// working correctly in Safari via console diagnostics — only the actual displacement
// output fails to paint.
//
// Two rewrites were attempted to fix this and BOTH WERE REVERTED because neither
// reproduced the real "poke gel and it dents" look:
//   1. A WebGL rewrite (shader-based) that reconstructed each card's own gradient and
//      warped only that, leaving the real DOM text/buttons untouched (for click-safety
//      and Safari-compat, since it doesn't use feDisplacementMap at all). It worked
//      correctly end-to-end, but warping only a smooth two-color gradient — with no
//      text or edges to visibly displace — reads as nothing; a follow-up specular
//      highlight fixed the "invisible" problem but looked like a flashlight, not a lens.
//   2. A pure-CSS lens (masked, scaled-up duplicate of the real content, following the
//      cursor via `mask-image` + `transform: scale`) — also Safari-compatible, but the
//      visual result still didn't match the original and was rejected on sight.
//   Both attempts are gone; this file is back to the original SVG version (Chrome/
//   Firefox: working, Safari: broken) as of 2026-07-19. If revisiting, the likely path
//   is warping the actual rendered text/content (not just the background) using a
//   technique Safari genuinely supports — e.g. rasterizing the card to a texture and
//   distorting that in WebGL/Canvas2D — rather than reconstructing content from scratch.
//
// Until then, Safari users simply don't get the hover dent; the press-squish (pure CSS
// transform, unaffected by this) and static glass styling still work everywhere.

interface LiquidGlassCardProps {
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

const CW = 48;
const CH = 36;
const MAX_STRENGTH = 10; // subtle hover dent, in px
const MAX_SQUISH = 0.03; // +/-3% scale, subtle press squish
const RADIUS_FRAC = 0.5; // dent radius relative to the card's shorter side

export default function LiquidGlassCard({ className, style, children }: LiquidGlassCardProps) {
  const filterId = "lg-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const wrapRef = useRef<HTMLDivElement>(null);
  const dentRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const dispSourceRef = useRef<SVGFEImageElement>(null);
  const dispMapRef = useRef<SVGFEDisplacementMapElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const dent = dentRef.current;
    const card = cardRef.current;
    const dispSource = dispSourceRef.current;
    const dispMap = dispMapRef.current;
    if (!wrap || !dent || !card || !dispSource || !dispMap) return;

    const canvas = document.createElement("canvas");
    canvas.width = CW;
    canvas.height = CH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let hovering = false;
    let curU = 0.5, curV = 0.5;
    let pressing = false;
    let downX = 0, downY = 0;
    let moved = false;

    let strength = 0, velocity = 0, target = 0;
    let squishX = 0, squishY = 0, squishVX = 0, squishVY = 0, squishTargetX = 0, squishTargetY = 0;

    let rafId: number | null = null;
    let cardW = 0, cardH = 0, geometrySet = false;

    function measureCard() {
      const rect = dent!.getBoundingClientRect();
      cardW = rect.width;
      cardH = rect.height;
      // Set the feImage's destination geometry exactly once per size — mutating
      // x/y/width/height every frame thrashes the filter subregion and leaves
      // stale/duplicated paint behind in Chromium.
      dispSource!.setAttribute("width", String(cardW));
      dispSource!.setAttribute("height", String(cardH));
      geometrySet = true;
    }

    function renderDisplacementMap(u: number, v: number, strengthPx: number) {
      if (!geometrySet) measureCard();
      const w = CW, h = CH;
      const img = ctx!.createImageData(w, h);
      const data = img.data;
      const radius = Math.min(cardW, cardH) * RADIUS_FRAC;
      const cx = u * cardW, cy = v * cardH;

      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const px = (i + 0.5) / w * cardW;
          const py = (j + 0.5) / h * cardH;
          const dx = px - cx, dy = py - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          let r = 128, g = 128;
          if (dist < radius && dist > 0.001) {
            let falloff = 1 - dist / radius;
            falloff = falloff * falloff * (3 - 2 * falloff); // smoothstep
            const nx = -dx / dist, ny = -dy / dist;
            r = Math.max(0, Math.min(255, 128 + nx * strengthPx * falloff));
            g = Math.max(0, Math.min(255, 128 + ny * strengthPx * falloff));
          }
          const idx = (j * w + i) * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = 128;
          data[idx + 3] = 255;
        }
      }
      ctx!.putImageData(img, 0, 0);
      const dataUrl = canvas.toDataURL();
      // Safari doesn't reliably support the plain SVG2 `href` attribute on
      // feImage — it needs the legacy xlink:href or the image silently never
      // loads, which decodes as fully transparent (0) rather than our
      // neutral-gray (128) baseline. That reads as a large constant
      // displacement across the whole card instead of no displacement at
      // all, which is exactly the "card looks shifted, no localized dent"
      // bug this was causing. Setting both covers every browser.
      dispSource!.setAttribute("href", dataUrl);
      dispSource!.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", dataUrl);
    }

    // The filter is attached once, permanently — toggling `filter` on/off
    // forces the browser to create/destroy a whole compositing layer, which
    // causes a one-frame position snap and a slight color pop right as the
    // dent settles. Instead the displacement map itself decays to a true
    // no-op (uniform neutral 128,128,128) so the filter is a continuous
    // identity transform at rest.
    dent.style.filter = `url(#${filterId})`;
    renderDisplacementMap(0.5, 0.5, 0);

    const ro = new ResizeObserver(() => {
      geometrySet = false;
    });
    ro.observe(dent);

    function applyFrame() {
      dispMap!.setAttribute("scale", "255");
      renderDisplacementMap(curU, curV, strength);

      const sx = 1 - squishX;
      const sy = 1 - squishY;
      wrap!.style.transform = `scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
    }

    function stepSpring() {
      const stiffness = 0.22, damping = 0.72;

      const force = (target - strength) * stiffness;
      velocity = (velocity + force) * damping;
      strength += velocity;

      const fx = (squishTargetX - squishX) * stiffness;
      squishVX = (squishVX + fx) * damping;
      squishX += squishVX;

      const fy = (squishTargetY - squishY) * stiffness;
      squishVY = (squishVY + fy) * damping;
      squishY += squishVY;

      applyFrame();

      const settled = !hovering && !pressing &&
        Math.abs(strength) < 0.05 && Math.abs(velocity) < 0.02 &&
        Math.abs(squishX) < 0.001 && Math.abs(squishVX) < 0.001 &&
        Math.abs(squishY) < 0.001 && Math.abs(squishVY) < 0.001;

      if (!settled) {
        rafId = requestAnimationFrame(stepSpring);
      } else {
        strength = 0; velocity = 0;
        squishX = 0; squishY = 0; squishVX = 0; squishVY = 0;
        applyFrame();
        rafId = null;
      }
    }

    function ensureLoop() {
      if (rafId === null) rafId = requestAnimationFrame(stepSpring);
    }

    function onPointerEnter(e: PointerEvent) {
      hovering = true;
      const rect = dent!.getBoundingClientRect();
      curU = (e.clientX - rect.left) / rect.width;
      curV = (e.clientY - rect.top) / rect.height;
      target = MAX_STRENGTH;
      ensureLoop();
    }

    function onPointerMoveHover(e: PointerEvent) {
      if (!hovering) return;
      const rect = dent!.getBoundingClientRect();
      curU = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      curV = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      ensureLoop();
    }

    function onPointerLeave() {
      hovering = false;
      target = 0;
      ensureLoop();
    }

    function onPointerDown(e: PointerEvent) {
      pressing = true;
      moved = false;
      downX = e.clientX;
      downY = e.clientY;
      card!.classList.add("grabbing");
      // Deliberately NOT calling setPointerCapture here — capturing on every
      // press (even a plain click) breaks native <a>/<button> activation in
      // most browsers once capture is engaged. Only capture once we've
      // confirmed an actual drag, in onPointerMovePress below.
      ensureLoop();
    }

    function onPointerMovePress(e: PointerEvent) {
      if (!pressing) return;
      const dx = e.clientX - downX, dy = e.clientY - downY;
      if (!moved && Math.sqrt(dx * dx + dy * dy) > 3) {
        moved = true;
        card!.setPointerCapture(e.pointerId);
      }
      squishTargetX = Math.max(-1, Math.min(1, dx / 140)) * MAX_SQUISH;
      squishTargetY = Math.max(-1, Math.min(1, dy / 140)) * MAX_SQUISH * -1;
      ensureLoop();
    }

    function release() {
      if (!pressing) return;
      pressing = false;
      card!.classList.remove("grabbing");
      squishTargetX = 0;
      squishTargetY = 0;
      ensureLoop();
      if (moved) {
        // suppress the click that follows a drag so links don't fire accidentally
        const suppress = (ev: Event) => {
          ev.preventDefault();
          ev.stopPropagation();
          card!.removeEventListener("click", suppress, true);
        };
        card!.addEventListener("click", suppress, true);
      }
    }

    card.addEventListener("pointerenter", onPointerEnter);
    card.addEventListener("pointermove", onPointerMoveHover);
    card.addEventListener("pointermove", onPointerMovePress);
    card.addEventListener("pointerleave", onPointerLeave);
    card.addEventListener("pointerdown", onPointerDown);
    card.addEventListener("pointerup", release);
    card.addEventListener("pointercancel", release);

    return () => {
      ro.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
      card.removeEventListener("pointerenter", onPointerEnter);
      card.removeEventListener("pointermove", onPointerMoveHover);
      card.removeEventListener("pointermove", onPointerMovePress);
      card.removeEventListener("pointerleave", onPointerLeave);
      card.removeEventListener("pointerdown", onPointerDown);
      card.removeEventListener("pointerup", release);
      card.removeEventListener("pointercancel", release);
    };
  }, [filterId]);

  return (
    <div className="glass-wrap" ref={wrapRef}>
      <div className="glass-dent" ref={dentRef}>
        <section
          className={["glass-inner", "card", className].filter(Boolean).join(" ")}
          style={style}
          ref={cardRef as React.RefObject<HTMLElement>}
        >
          {children}
        </section>
      </div>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <filter
            id={filterId}
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            filterUnits="objectBoundingBox"
            colorInterpolationFilters="sRGB"
          >
            <feImage ref={dispSourceRef} result="dispmap" x="0" y="0" preserveAspectRatio="none" />
            <feDisplacementMap
              ref={dispMapRef}
              in="SourceGraphic"
              in2="dispmap"
              scale={0}
              xChannelSelector="R"
              yChannelSelector="G"
              x="0"
              y="0"
            />
          </filter>
        </defs>
      </svg>
    </div>
  );
}
