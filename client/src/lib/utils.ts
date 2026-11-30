import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Coordinates are only usable when both halves are real numbers. A partially
// filled form ({ lat: 12 }) or an empty one ({ lat: undefined, lng: undefined })
// serialises to a truthy-but-broken object, so collapse those to null instead of
// storing/rendering them.
export function normalizeCoordinates(
  coordinates?: { lat?: number | null; lng?: number | null } | null
): { lat: number; lng: number } | null {
  if (!coordinates) return null;
  const { lat, lng } = coordinates;
  if (typeof lat !== "number" || !Number.isFinite(lat)) return null;
  if (typeof lng !== "number" || !Number.isFinite(lng)) return null;
  return { lat, lng };
}
