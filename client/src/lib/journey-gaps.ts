import { ConnectionStop, Journey, Location } from "@shared/schema";
import { normalizeCoordinates } from "@/lib/utils";

/**
 * One end of a travel connection: the journey's start, one of its spots,
 * or the journey's finish.
 */
export interface GapEndpoint {
  kind: "start" | "location" | "finish";
  title: string;
  coordinates: { lat: number; lng: number } | null;
  mapsUrl: string | null;
  /** Set for spots only */
  location?: Location;
}

export interface ResolvedGap {
  gapIndex: number;
  from: GapEndpoint;
  to: GapEndpoint;
}

/** Locations in travel order */
export const sortLocations = (locations: Location[] | undefined) =>
  [...(locations || [])].sort((a, b) => a.order - b.order);

const locationEndpoint = (location: Location): GapEndpoint => ({
  kind: "location",
  title: location.title,
  coordinates: normalizeCoordinates(location.coordinates),
  mapsUrl: location.googleMapsUrl || null,
  location,
});

const startEndpoint = (journey: Journey): GapEndpoint | null =>
  journey.startLocation
    ? {
        kind: "start",
        title: journey.startLocation,
        coordinates: normalizeCoordinates(journey.startCoordinates),
        mapsUrl: journey.startLocationMapsUrl || null,
      }
    : null;

const finishEndpoint = (journey: Journey): GapEndpoint | null => {
  const isRoundTrip =
    journey.finishSameAsStart ||
    !journey.finishLocation ||
    journey.finishLocation === journey.startLocation;
  const title = isRoundTrip ? journey.startLocation : journey.finishLocation;
  if (!title) return null;
  return {
    kind: "finish",
    title,
    coordinates: normalizeCoordinates(
      isRoundTrip ? journey.startCoordinates : journey.finishCoordinates,
    ),
    mapsUrl:
      (isRoundTrip
        ? journey.startLocationMapsUrl
        : journey.finishLocationMapsUrl) || null,
  };
};

/**
 * Resolve a gap index to the two places it connects. Gap -1 departs the
 * journey's start location, gaps 0..L-2 sit between adjacent spots and gap
 * L-1 arrives at the journey's finish location. Returns null when the gap
 * doesn't exist (e.g. no spots, or an endpoint without a name).
 */
export function resolveGap(
  journey: Journey | undefined,
  locations: Location[] | undefined,
  gapIndex: number,
): ResolvedGap | null {
  if (!journey) return null;
  const sorted = sortLocations(locations);
  if (sorted.length === 0) return null;
  const lastGap = sorted.length - 1;
  if (gapIndex < -1 || gapIndex > lastGap) return null;

  const from =
    gapIndex === -1
      ? startEndpoint(journey)
      : locationEndpoint(sorted[gapIndex]);
  const to =
    gapIndex === lastGap
      ? finishEndpoint(journey)
      : locationEndpoint(sorted[gapIndex + 1]);
  if (!from || !to) return null;

  return { gapIndex, from, to };
}

/** Every gap of the journey in travel order */
export function resolveAllGaps(
  journey: Journey | undefined,
  locations: Location[] | undefined,
): ResolvedGap[] {
  const sorted = sortLocations(locations);
  if (!journey || sorted.length === 0) return [];
  const gaps: ResolvedGap[] = [];
  for (let gapIndex = -1; gapIndex <= sorted.length - 1; gapIndex++) {
    const gap = resolveGap(journey, sorted, gapIndex);
    if (gap) gaps.push(gap);
  }
  return gaps;
}

/** Anything Google Maps can route to: coordinates when known, else a name */
export interface MapPlace {
  title: string;
  coordinates: { lat: number; lng: number } | null;
}

/**
 * The inline stops of a connection that Google Maps should route through:
 * only those with coordinates, since a bare stop name ("Rest stop") is too
 * ambiguous to route by. The first leg departs the origin, so its row
 * carries no stop.
 */
export const routeWaypointsOf = (stops: ConnectionStop[]): MapPlace[] =>
  stops
    .slice(1)
    .map((stop) => ({
      title: stop.name?.trim() || "Stop",
      coordinates: normalizeCoordinates(stop.coordinates),
    }))
    .filter(
      (
        stop,
      ): stop is MapPlace & {
        coordinates: NonNullable<MapPlace["coordinates"]>;
      } => !!stop.coordinates,
    );

/** "lat,lng" when known, otherwise the place name — what Google Maps accepts */
export const mapsQueryFor = (place: MapPlace) =>
  place.coordinates
    ? `${place.coordinates.lat},${place.coordinates.lng}`
    : place.title;

/** Google Maps directions link from → (via stops) → to */
export const directionsUrlFor = (
  from: MapPlace,
  to: MapPlace,
  via: MapPlace[] = [],
) => {
  const params = new URLSearchParams({
    api: "1",
    origin: mapsQueryFor(from),
    destination: mapsQueryFor(to),
    travelmode: "driving",
  });
  if (via.length > 0) {
    params.set("waypoints", via.map(mapsQueryFor).join("|"));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
};

/**
 * A text place in Google's embed format: percent-encoded like a URL, but
 * with "+" for spaces and "*21" / "*2A" for the reserved "!" and "*"
 * (mirrors what Google's own share dialog produces).
 */
const embedTextFor = (text: string) =>
  encodeURIComponent(text.replace(/\*/g, "*2A").replace(/!/g, "*21"))
    .replace(/%2A/g, "*")
    .replace(/%20/g, "+")
    .replace(/%2C/g, ",")
    .replace(/%2F/g, "/");

/** One point of the route in Google's embed format */
const embedPointFor = (place: MapPlace) =>
  place.coordinates
    ? `!4m3!3m2!1d${place.coordinates.lat}!2d${place.coordinates.lng}`
    : `!4m1!2s${embedTextFor(place.title)}`;

/**
 * Embeddable Google Maps directions from → (via stops) → to, in Google's
 * direct embed format (the one its share dialog produces). It loads without
 * a redirect and draws the route through every waypoint; coordinates are
 * used where known, names are geocoded by Google otherwise.
 */
export const directionsEmbedUrlFor = (
  from: MapPlace,
  to: MapPlace,
  via: MapPlace[] = [],
) => {
  const points = [from, ...via, to].map(embedPointFor);
  // Each point contributes its own token count: 4 for coordinates, 2 for text
  const tokens = points.reduce(
    (sum, point) => sum + point.split("!").length - 1,
    0,
  );
  return `https://www.google.com/maps/embed?pb=!1m${tokens + 1}!4m${tokens}${points.join("")}`;
};
