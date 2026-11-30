/**
 * Shared "liquid glass" panel style, used over photo backgrounds on the
 * journey cards (home page) and the journey details header.
 *
 * Deliberately a middle ground between the two styles that existed before:
 * the card status pill (white/10, 3px blur, white/60 border) read lighter and
 * less blue; the details header (white/15, 12px blur, white/40 border) was
 * heavier. Both surfaces now share this one definition.
 */
export const glassPanel =
  "rounded-2xl bg-white/[0.12] backdrop-blur-[8px] backdrop-saturate-150 border border-white/50 [box-shadow:inset_0_1px_0_0_rgba(255,255,255,0.5),0_12px_24px_-6px_rgba(0,0,0,0.2)]";

/** Hairline between segments inside a glass panel. */
export const glassDivider = "border-t border-white/50";

/** Text treatment on top of a glass panel: white with a soft shadow for legibility over photos. */
export const glassText =
  "text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.5)]";
