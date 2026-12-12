"use client";

import { useEffect } from "react";
import { useAtomValue } from "jotai";
import { openPortalId, raining } from "@/helpers/StateProvider";

/** The canvas's own opacity transition, below. */
const FADE_MS = 2500;

export default function RainScene() {
  const isRaining = useAtomValue(raining);
  // Inside a portal the glass is simply not there: no 2.5s fade-out over the
  // room, and raindrop.js stops drawing at once. RainController ends the storm
  // on the same edge; this is what makes it vanish rather than linger.
  const portalOpen = useAtomValue(openPortalId) !== null;

  // Four patches live in public/scripts/raindrop.js, all commented there:
  //  - premultipliedAlpha:false on its WebGL context. Its shader's blend()
  //    divides the colour back out by alpha, so it emits STRAIGHT alpha, but
  //    the context defaulted to premultiplied -- the compositor then drew each
  //    droplet's soft antialiased edge at full strength rather than scaled by
  //    its alpha. That was the hard white outline round every drop, brightest
  //    exactly where the drop was most transparent.
  //  - the renderer instance and its foreground canvas stashed on window, for
  //    the live-scene refresh below.
  //  - both of its loops check window.__rainDry and do nothing while it is
  //    set. They have no stop of their own, so after the first shower they
  //    went on drawing a full-screen sheet of glass at opacity 0, every frame,
  //    for the rest of the visit.
  //  - the glass is drawn at 1.5 pixels to the point at most. It is drops.
  useEffect(() => {
    if (document.querySelector("script[data-original-raindrop]")) return;

    const script = document.createElement("script");
    // Served straight out of public/ -- it used to come from an API route
    // that read the file from disk per request and sent Cache-Control:
    // no-store, so 694KB crossed the wire uncached, through a Node function,
    // on every single visit. As a static asset it is edge-cached and
    // compressed like everything else.
    script.src = "/scripts/raindrop.js?v=dry";
    script.async = false;
    script.dataset.originalRaindrop = "true";
    document.body.appendChild(script);
    // No cleanup: this now mounts once for the page's whole lifetime (see
    // page.tsx), and raindrop.js's rAF loops have no dispose method to call
    // even if we wanted to tear it down. The guard above still matters --
    // React Strict Mode double-invokes effects on first mount in dev, and
    // without it that alone would load the 693KB bundle twice.
  }, []);

  // Dry once the fade below has finished, and not before.
  useEffect(() => {
    if (portalOpen) {
      window.__rainDry = true;
      return;
    }
    if (isRaining) {
      window.__rainDry = false;
      return;
    }
    const dried = setTimeout(() => {
      window.__rainDry = true;
    }, FADE_MS);
    return () => clearTimeout(dried);
  }, [isRaining, portalOpen]);

  // The live-scene refresh that used to run here on a setInterval now lives in
  // canvas/RainRefraction.tsx, inside the frame loop. Reading the drawing
  // buffer from a timer is what forced preserveDrawingBuffer on the main
  // Canvas for every frame of every session; doing it right after the
  // composer's render needs no such flag. Same effect, same 120ms cadence.

  return (
    <canvas
      id="bg-canvas"
      className={`pointer-events-none fixed inset-0 z-20 h-full w-full ${portalOpen ? "opacity-0" : `transition-opacity duration-[2500ms] ${isRaining ? "opacity-100" : "opacity-0"}`}`}
      width="1920"
      height="993"
      aria-label="Animated raindrops on glass"
      role="img"
    />
  );
}
