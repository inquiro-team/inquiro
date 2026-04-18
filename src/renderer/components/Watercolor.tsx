import React from "react";

/*
 * Shared SVG defs for watercolor filters.
 * Mount once at the root of the app (<App />). Elsewhere in the tree,
 * any element can reference `filter="url(#wc-paint-filter)"` to get the
 * same displacement-bleed effect used on the app icon.
 */
export const WatercolorDefs: React.FC = () => (
  <svg
    aria-hidden="true"
    style={{
      position: "absolute",
      width: 0,
      height: 0,
      overflow: "hidden",
    }}
  >
    <defs>
      <filter id="wc-paint-filter" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.025" numOctaves="2" seed="11" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="10" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <filter id="wc-paint-soft" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="3" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="6" xChannelSelector="R" yChannelSelector="G" />
        <feGaussianBlur stdDeviation="0.8" />
      </filter>
      <filter id="wc-grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="5" />
        <feColorMatrix type="matrix" values="0 0 0 0 0.18   0 0 0 0 0.14   0 0 0 0 0.1   0 0 0 0.12 0" />
        <feComposite in2="SourceGraphic" operator="in" />
      </filter>
    </defs>
  </svg>
);

/*
 * A painterly divider — five overlapping brush bars in peach / amber /
 * rose / teal / navy, ~12 px tall. Drop into flow like an <hr>.
 */
export const WatercolorHorizon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 400 14"
    preserveAspectRatio="none"
    aria-hidden="true"
    style={{ display: "block", width: "100%", height: 14 }}
  >
    <g filter="url(#wc-paint-soft)" opacity="0.75">
      <rect x="0" y="5" width="60" height="4" fill="oklch(0.82 0.1 55)" opacity="0.5" />
      <rect x="40" y="4" width="110" height="5" fill="oklch(0.78 0.13 45)" opacity="0.7" />
      <rect x="130" y="5" width="120" height="4" fill="oklch(0.75 0.12 25)" opacity="0.55" />
      <rect x="230" y="4" width="100" height="5" fill="oklch(0.6 0.1 215)" opacity="0.55" />
      <rect x="300" y="5" width="100" height="4" fill="oklch(0.4 0.08 245)" opacity="0.55" />
    </g>
  </svg>
);

/*
 * A small watercolor "ink bloom" glyph — used as an empty-state icon.
 * 32×32, approx the shape of a smeared paint droplet.
 */
export const WatercolorBloom: React.FC<{
  color?: string;
  size?: number;
}> = ({ color = "oklch(0.7 0.15 45)", size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
    <g filter="url(#wc-paint-filter)">
      <ellipse cx="18" cy="19" rx="11" ry="8" fill={color} opacity="0.7" />
      <ellipse cx="14" cy="16" rx="5" ry="3" fill={color} opacity="0.45" />
      <ellipse cx="23" cy="22" rx="4" ry="2.5" fill={color} opacity="0.35" />
    </g>
  </svg>
);
