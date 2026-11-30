import { useMemo, useState } from "react";
import { format } from "date-fns";
import {
  Calendar,
  Check,
  Compass,
  Edit,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  MapPin,
} from "lucide-react";
import { Location } from "@shared/schema";
import { Button } from "@/components/ui/button";
import LocationActivities from "@/components/location-activities";

interface LocationDetailProps {
  location: Location & {
    notes?: any;
  };
}

export default function LocationDetail({ location }: LocationDetailProps) {
  const [isMapOpen, setIsMapOpen] = useState(true);
  const {
    title,
    imageUrl,
    startDate,
    endDate,
    coordinates,
    googleMapsUrl,
    notes,
  } = location;

  // Format date range for display
  const dateRange = useMemo(() => {
    const start = new Date(startDate);
    const end = new Date(endDate);

    const dayCount =
      Math.floor((end.getTime() - start.getTime()) / (1000 * 3600 * 24)) + 1;

    if (dayCount === 1) {
      return `1 day (${format(start, "MMM d, yyyy")})`;
    }

    return `${dayCount} days (${format(start, "MMM d")} - ${format(end, "MMM d, yyyy")})`;
  }, [startDate, endDate]);

  // Format coordinates for display
  const formattedCoordinates = useMemo(() => {
    if (!coordinates) return "Not set";

    const { lat, lng } = coordinates;
    if (lat === undefined || lng === undefined) return "Not set";

    return `${lat.toFixed(4)}° ${lat >= 0 ? "N" : "S"}, ${lng.toFixed(4)}° ${lng >= 0 ? "E" : "W"}`;
  }, [coordinates]);

  // Generate Google Maps URL from coordinates if not provided
  const generatedMapsUrl = useMemo(() => {
    if (!coordinates) return undefined;

    const { lat, lng } = coordinates;
    if (lat === undefined || lng === undefined) return undefined;

    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }, [coordinates]);

  const mapsHref = googleMapsUrl || generatedMapsUrl;
  const hasCoordinates =
    !!coordinates &&
    coordinates.lat !== undefined &&
    coordinates.lng !== undefined;

  return (
    <div className="space-y-8">
      {/* Header: title, dates, coordinates, actions — image on the right */}
      <div className="flex flex-col-reverse sm:flex-row-reverse items-center justify-center gap-6 sm:gap-10 py-6 lg:py-10 text-center sm:text-left">
        {/* Round spot image (or a placeholder) */}
        <div className="shrink-0">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={title}
              className="h-44 w-44 lg:h-56 lg:w-56 rounded-full object-cover border-4 border-white ring-[6px] ring-primary"
            />
          ) : (
            <div className="h-44 w-44 lg:h-56 lg:w-56 rounded-full border-2 border-dashed border-slate-300 bg-white/50 flex flex-col items-center justify-center text-center px-4">
              <ImageIcon className="h-8 w-8 text-slate-400 mb-1" />
              <span className="text-sm font-medium text-slate-600 truncate max-w-full">
                {title}
              </span>
              <span className="text-xs text-slate-400">No image</span>
            </div>
          )}
        </div>

        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-2">
            <h2 className="text-3xl font-bold font-heading text-slate-900 leading-tight break-words">
              {title}
            </h2>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-slate-400 hover:text-primary hover:bg-white/60"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("editLocation", { detail: location }),
                )
              }
              title="Edit spot"
            >
              <Edit className="h-4 w-4" />
            </Button>
          </div>

          <div className="mt-2 flex items-center justify-center sm:justify-start gap-2 text-slate-600">
            <Calendar className="h-4 w-4 text-primary shrink-0" />
            <span>{dateRange}</span>
          </div>

          {/* Coordinates (with the map toggle) instead of the description */}
          <div className="mt-2 flex items-center justify-center sm:justify-start gap-2 text-slate-600">
            <MapPin className="h-4 w-4 text-primary shrink-0" />
            <span>{formattedCoordinates}</span>
            {hasCoordinates && (
              <button
                type="button"
                onClick={() => setIsMapOpen(!isMapOpen)}
                className="inline-flex items-center gap-1 text-sm text-slate-400 hover:text-primary transition-colors"
              >
                {isMapOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
                {isMapOpen ? "Hide map" : "Show map"}
              </button>
            )}
          </div>

          {notes && Array.isArray(notes) && notes.length > 0 && (
            <ul className="mt-3 space-y-1 inline-block text-left">
              {notes.map((note: any, index: number) => (
                <li key={index} className="flex items-start text-slate-600">
                  <Check className="text-primary h-4 w-4 mt-1 mr-2 shrink-0" />
                  <span>{String(note)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <Button
              className="rounded-full px-5"
              onClick={() => {
                window.location.href = `/locations/${location.id}`;
              }}
            >
              <Compass className="h-4 w-4 mr-2" />
              Explore Location
            </Button>
            {mapsHref && (
              <Button
                variant="outline"
                className="rounded-full px-5 bg-white/60"
                asChild
              >
                <a href={mapsHref} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Google Maps
                </a>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Map, toggled from the coordinates line */}
      {hasCoordinates && coordinates && isMapOpen && (
        <div className="w-full rounded-2xl h-96 overflow-hidden ring-1 ring-black/5">
          <iframe
            src={`https://maps.google.com/maps?q=${coordinates.lat},${coordinates.lng}&z=15&output=embed`}
            width="100%"
            height="100%"
            title={`Map of ${title}`}
            style={{ border: 0 }}
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          ></iframe>
        </div>
      )}

      {/* Activities & Places, in a soft tinted section */}
      <section className="rounded-3xl bg-white/50 border border-white/70 p-6 shadow-sm">
        <LocationActivities location={location} />
      </section>
    </div>
  );
}
