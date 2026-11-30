import { useMemo } from "react";
import { format } from "date-fns";
import {
  Calendar,
  Check,
  Compass,
  Edit,
  ExternalLink,
  Info,
  MapPinPlus,
} from "lucide-react";
import { Link } from "wouter";
import { Location } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { normalizeCoordinates } from "@/lib/utils";

interface LocationSummaryCardProps {
  location: Location;
}

/**
 * Compact white info card for a location, in the style of the activity
 * detail card beside the activities timeline on the location page: header
 * with title and actions, image with the infos underneath, map below.
 * Used in the half-width pane beside the journey timeline.
 */
export default function LocationSummaryCard({
  location,
}: LocationSummaryCardProps) {
  const {
    journeyId,
    title,
    description,
    imageUrl,
    startDate,
    endDate,
    coordinates,
    googleMapsUrl,
    status,
    notes,
  } = location;

  // "3 days (Sep 2 - Sep 4, 2026)" / "1 day (Sep 2, 2026)"
  const dateInfo = useMemo(() => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const dayCount =
      Math.floor((end.getTime() - start.getTime()) / (1000 * 3600 * 24)) + 1;
    if (dayCount === 1) return `1 day (${format(start, "MMM d, yyyy")})`;
    return `${dayCount} days (${format(start, "MMM d")} - ${format(end, "MMM d, yyyy")})`;
  }, [startDate, endDate]);

  const coords = normalizeCoordinates(coordinates);
  const mapsHref =
    googleMapsUrl ||
    (coords
      ? `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`
      : undefined);

  const noteList: string[] =
    Array.isArray(notes) && notes.length > 0 ? notes.map(String) : [];

  const statusBadgeClass = () => {
    switch (status) {
      case "visited":
        return "bg-green-100 text-green-800";
      case "booked":
        return "bg-blue-100 text-blue-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  // The spots panel listens for this and opens the location editor
  const handleEdit = () => {
    window.dispatchEvent(new CustomEvent("editLocation", { detail: location }));
  };

  return (
    <div className="bg-white rounded-xl p-6">
      {/* Header */}
      <div className="flex justify-between items-center gap-3 mb-6">
        <h3 className="font-bold text-xl text-muted-foreground flex items-center min-w-0">
          <span className="text-2xl mr-3 shrink-0">📍</span>
          <span className="truncate" title={title}>
            {title}
          </span>
        </h3>
        <div className="flex items-center space-x-3 shrink-0">
          {/* The full details page (Details view with this spot selected) */}
          <Button variant="ghost" size="icon" title="Location details" asChild>
            <Link href={`/journeys/${journeyId}?spot=${location.id}`}>
              <Info className="h-4 w-4" />
            </Link>
          </Button>
          <Button variant="ghost" size="icon" title="Explore location" asChild>
            <Link href={`/locations/${location.id}`}>
              <Compass className="h-4 w-4" />
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={handleEdit}
            title="Edit spot"
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Badge className={statusBadgeClass() + " capitalize"}>
            {status || "planned"}
          </Badge>
        </div>
      </div>

      <div className="space-y-6">
        {/* Image with the infos underneath */}
        <div className="min-w-0">
          <div className="rounded-lg overflow-hidden">
            <img
              src={
                imageUrl ||
                "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&h=500&q=80"
              }
              alt={title}
              className="w-full h-48 object-cover"
            />
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <p className="text-sm text-gray-500 mb-1">Dates</p>
              <div className="flex items-center">
                <Calendar className="h-4 w-4 text-primary mr-2" />
                <p className="text-muted-foreground">{dateInfo}</p>
              </div>
            </div>

            <div>
              <p className="text-sm text-gray-500 mb-1">Description</p>
              <p className="text-muted-foreground">
                {description || "No description provided."}
              </p>
            </div>

            {noteList.length > 0 && (
              <div>
                <p className="text-sm text-gray-500 mb-1">Notes</p>
                <ul className="space-y-1">
                  {noteList.map((note, index) => (
                    <li
                      key={index}
                      className="flex items-start text-muted-foreground"
                    >
                      <Check className="text-primary h-4 w-4 mt-1 mr-2 shrink-0" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Map underneath */}
        <div className="min-w-0">
          <div className="flex justify-between items-center mb-2 min-h-9">
            <h4 className="text-lg font-semibold">Map</h4>
            {mapsHref && (
              <Button variant="link" size="sm" className="text-primary" asChild>
                <a href={mapsHref} target="_blank" rel="noopener noreferrer">
                  Open in Google Maps
                  <ExternalLink className="ml-1 h-3 w-3" />
                </a>
              </Button>
            )}
          </div>

          <div className="rounded-lg overflow-hidden h-72">
            {coords ? (
              <iframe
                src={`https://maps.google.com/maps?q=${coords.lat},${coords.lng}&z=15&output=embed`}
                width="100%"
                height="100%"
                title={`Map of ${title}`}
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              ></iframe>
            ) : (
              // No coordinates yet: an "add map" prompt that opens the editor
              <button
                type="button"
                onClick={handleEdit}
                title="Add a map location"
                className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 text-slate-500 hover:border-primary hover:text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <MapPinPlus className="h-10 w-10" />
                <span className="text-sm font-medium">Add map location</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
