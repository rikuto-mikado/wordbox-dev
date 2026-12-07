/**
 * Kinetic ambient background for the hero band: Signal Orange / Warm Amber
 * contour ribbons drifting over a breathing radial glow.
 *
 * Performance: each layer is a static SVG painted once; motion is pure CSS
 * `transform` / `opacity` animation, so it runs on the compositor with zero
 * per-frame JS or repaint. Paused while off-screen; static under
 * `prefers-reduced-motion` (see `.hero-flow` in index.css).
 */
import { memo, useEffect, useId, useRef } from "react";
import { ribbonPath, VIEW_H, VIEW_W, wavePath, type Bundle } from "./heroWaves";

interface Layer {
  bundle: Bundle;
  /** Seconds per seamless loop */
  duration: number;
  reverse: boolean;
  /** Seconds per vertical swell (alternating) */
  swell: number;
  strokeWidth: number;
  opacity: number;
}

const LAYERS: readonly Layer[] = [
  {
    bundle: {
      lines: 11,
      baseY: 150,
      spacing: 7,
      twist: 0.09,
      harmonics: [
        { amp: 54, cycles: 1, phase: 0.4 },
        { amp: 20, cycles: 2, phase: 1.9 },
        { amp: 7, cycles: 5, phase: 0.2 },
      ],
    },
    duration: 64,
    reverse: false,
    swell: 9,
    strokeWidth: 1,
    opacity: 0.9,
  },
  {
    bundle: {
      lines: 8,
      baseY: 225,
      spacing: 9,
      twist: -0.12,
      harmonics: [
        { amp: 40, cycles: 1, phase: 2.6 },
        { amp: 24, cycles: 3, phase: 0.7 },
      ],
    },
    duration: 92,
    reverse: true,
    swell: 12,
    strokeWidth: 0.9,
    opacity: 0.6,
  },
  {
    bundle: {
      lines: 5,
      baseY: 110,
      spacing: 14,
      twist: 0.2,
      harmonics: [
        { amp: 70, cycles: 1, phase: 4.1 },
        { amp: 12, cycles: 4, phase: 2.2 },
      ],
    },
    duration: 130,
    reverse: false,
    swell: 15,
    strokeWidth: 1.4,
    opacity: 0.4,
  },
];

// Geometry is static: build every path once at module load.
const PATHS = LAYERS.map((l) => ({
  lines: Array.from({ length: l.bundle.lines }, (_, i) => wavePath(l.bundle, i)),
  ribbon: ribbonPath(l.bundle),
}));

export const HeroFlow = memo(function HeroFlow() {
  const root = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, "");

  // Pause the drift while the hero is scrolled out of view.
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry) el.toggleAttribute("data-paused", !entry.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={root} aria-hidden="true" className="hero-flow pointer-events-none absolute inset-0 -z-10">
      <div className="hero-flow-glow absolute inset-0" />
      <div className="hero-flow-lines absolute inset-0">
        {LAYERS.map((layer, li) => {
          const grad = `hero-grad-${uid}-${li}`;
          const paths = PATHS[li];
          if (!paths) return null;
          return (
            <div key={li} className="hero-flow-swell absolute inset-0" style={{ animationDuration: `${layer.swell}s` }}>
              <div
                className="hero-flow-drift absolute inset-y-0 left-0 w-[200%]"
                style={{ animationDuration: `${layer.duration}s`, animationDirection: layer.reverse ? "reverse" : "normal" }}
              >
                <svg
                  className="size-full overflow-visible"
                  viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
                  preserveAspectRatio="none"
                  style={{ opacity: layer.opacity }}
                >
                  <defs>
                    {/* Periodic gradient (identical at 0, ½ and 1) so the loop seam is invisible */}
                    <linearGradient id={grad} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={VIEW_W} y2="0">
                      <stop offset="0" stopColor="var(--wb-hero-a)" />
                      <stop offset="0.25" stopColor="var(--wb-hero-b)" />
                      <stop offset="0.5" stopColor="var(--wb-hero-a)" />
                      <stop offset="0.75" stopColor="var(--wb-hero-b)" />
                      <stop offset="1" stopColor="var(--wb-hero-a)" />
                    </linearGradient>
                  </defs>
                  <path d={paths.ribbon} fill={`url(#${grad})`} style={{ opacity: "var(--wb-hero-fill)" }} />
                  <g fill="none" stroke={`url(#${grad})`} strokeWidth={layer.strokeWidth} strokeLinecap="round">
                    {paths.lines.map((d, i) => (
                      <path
                        key={i}
                        d={d}
                        vectorEffect="non-scaling-stroke"
                        // Contour falloff: the bundle's edges fade, its core glows.
                        strokeOpacity={0.25 + 0.75 * Math.sin((Math.PI * (i + 0.5)) / paths.lines.length)}
                      />
                    ))}
                  </g>
                </svg>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
