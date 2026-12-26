"use client";

import { useEffect, useState } from "react";

export interface VisualViewportRect {
  /** Top of the visible area, in layout-viewport (position: fixed) coordinates. */
  top: number;
  height: number;
}

/**
 * Tracks the visible area of the page. iOS Safari anchors `position: fixed` to the
 * layout viewport, which drifts away from what is on screen while the keyboard is
 * open or the visual viewport pans: bottom-pinned UI floats mid-screen and
 * full-height sheets get pushed partly off screen. Position against this instead.
 * Null until measured (SSR, disabled, or no visualViewport support).
 */
export function useVisualViewport(enabled = true): VisualViewportRect | null {
  const [rect, setRect] = useState<VisualViewportRect | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!enabled || !vv) return;
    const update = () =>
      setRect((prev) =>
        prev && prev.top === vv.offsetTop && prev.height === vv.height
          ? prev
          : { top: vv.offsetTop, height: vv.height },
      );
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [enabled]);

  return enabled ? rect : null;
}
