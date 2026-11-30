import { MapPin, ExternalLink } from "lucide-react";
import { normalizeCoordinates } from "@/lib/utils";

interface MapInfoLineProps {
  coordinates?: { lat?: number | null; lng?: number | null } | null;
  mapsUrl?: string | null;
}

// A compact "map info" line: coordinates + Google Maps link. Used under a
// location's title and under the journey's start/finish endpoint chips.
// Renders nothing when there is no map info at all.
export default function MapInfoLine({ coordinates, mapsUrl }: MapInfoLineProps) {
  // Older records can hold a partial/empty coordinates object ({}), so ignore
  // anything that isn't a complete lat/lng pair.
  const coords = normalizeCoordinates(coordinates);
  if (!coords && !mapsUrl) return null;

  return (
    <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
      {coords && (
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3 w-3 shrink-0" />
          {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
        </span>
      )}
      {mapsUrl && (
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <ExternalLink className="h-3 w-3 shrink-0" />
          View on map
        </a>
      )}
    </div>
  );
}
