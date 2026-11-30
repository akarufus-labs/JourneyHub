import { useMemo } from "react";
import { format } from "date-fns";
import {
  Calendar,
  Clock,
  DollarSign,
  ExternalLink,
  MapPin,
  Edit,
  MapPinPlus,
  Trash2,
} from "lucide-react";
import { LocationActivity } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface LocationActivityDetailProps {
  activity: LocationActivity;
  // Called when the edit button is pressed; falls back to the
  // "editLocationActivity" window event when not provided
  onEdit?: (activity: LocationActivity) => void;
  // Called when the delete button is pressed; the button is only shown
  // when provided
  onDelete?: (activity: LocationActivity) => void;
  // "wide" puts the map beside the image/info block (full content area);
  // "compact" stacks the map underneath it (e.g. a half-width pane)
  layout?: "wide" | "compact";
}

export default function LocationActivityDetail({
  activity,
  onEdit,
  onDelete,
  layout = "wide",
}: LocationActivityDetailProps) {
  const {
    title,
    description,
    category,
    cost,
    currency,
    status,
    activityDate,
    startTime,
    endTime,
    durationHours,
    isWholeDay,
    link,
    googleMapsUrl,
    googleMapsLink,
    coordinates,
    imageUrl,
  } = activity;

  // Format activity date and time
  const dateTimeInfo = useMemo(() => {
    if (!activityDate) return "No date set";

    const date = new Date(activityDate);
    let result = format(date, "MMM d, yyyy");

    if (isWholeDay === "true") {
      result += " (All day";
      if (durationHours && durationHours >= 24) {
        const days = Math.round(durationHours / 24);
        result += `, ${days} ${days === 1 ? "day" : "days"}`;
      }
      result += ")";
    } else if (startTime) {
      const start = new Date(startTime);
      result += ` at ${format(start, "h:mm a")}`;

      if (durationHours) {
        if (durationHours < 1) {
          result += ` (${Math.round(durationHours * 60)} minutes)`;
        } else if (durationHours === 1) {
          result += ` (1 hour)`;
        } else {
          result += ` (${durationHours} hours)`;
        }
      }
    }

    return result;
  }, [activityDate, startTime, endTime, durationHours, isWholeDay]);

  // Get category icon
  const getCategoryIcon = () => {
    switch (category) {
      case "accommodation":
        return "🏨";
      case "activity":
        return "📸";
      case "food_drinks":
        return "🍽️";
      default:
        return "📍";
    }
  };

  // Get status badge class
  const getStatusBadgeClass = () => {
    switch (status) {
      case "completed":
        return "bg-green-100 text-green-800";
      case "booked":
        return "bg-blue-100 text-blue-800";
      case "confirmed":
        return "bg-purple-100 text-purple-800";
      case "cancelled":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  // Parse coordinates
  const coordinatesData = useMemo(() => {
    if (!coordinates) return null;
    try {
      return JSON.parse(coordinates);
    } catch {
      return null;
    }
  }, [coordinates]);

  // Generate Google Maps URL from coordinates if not provided
  const generatedMapsUrl = useMemo(() => {
    if (!coordinatesData) return undefined;

    const { lat, lng } = coordinatesData;
    if (lat === undefined || lng === undefined) return undefined;

    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }, [coordinatesData]);

  const hasCoordinates =
    !!coordinatesData &&
    coordinatesData.lat !== undefined &&
    coordinatesData.lng !== undefined;

  // A stored Google Maps link wins over one generated from the coordinates
  const mapsUrl = googleMapsUrl || googleMapsLink || generatedMapsUrl;

  // Open the edit modal via the callback, or the legacy window event
  const handleEdit = () => {
    if (onEdit) {
      onEdit(activity);
      return;
    }
    window.dispatchEvent(
      new CustomEvent("editLocationActivity", { detail: activity }),
    );
  };

  return (
    <div className="bg-white rounded-xl p-6">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <h3 className="font-bold text-xl text-muted-foreground flex items-center">
          <span className="text-2xl mr-3">{getCategoryIcon()}</span>
          {title || "Untitled Activity"}
        </h3>
        <div className="flex items-center space-x-3">
          {link && (
            <Button variant="ghost" size="icon" asChild title="Visit website">
              <a href={link} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-4 w-4" />
              </a>
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleEdit}
            title="Edit activity"
          >
            <Edit className="h-4 w-4" />
          </Button>
          {onDelete && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onDelete(activity)}
              title="Delete activity"
              className="hover:text-red-500"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Badge className={getStatusBadgeClass() + " capitalize"}>
            {status}
          </Badge>
        </div>
      </div>

      <div
        className={
          layout === "wide"
            ? "grid grid-cols-1 lg:grid-cols-2 gap-6"
            : "space-y-6"
        }
      >
        {/* Image with the infos underneath */}
        <div className="min-w-0">
          <div className="rounded-lg overflow-hidden">
            <img
              src={
                imageUrl ||
                "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&h=500&q=80"
              }
              alt={title || "Activity"}
              className="w-full h-48 object-cover"
            />
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <p className="text-sm text-gray-500 mb-1">Schedule</p>
              <div className="flex items-center">
                <Calendar className="h-4 w-4 text-primary mr-2" />
                <p className="text-muted-foreground">{dateTimeInfo}</p>
              </div>
            </div>

            {cost && (
              <div>
                <p className="text-sm text-gray-500 mb-1">Cost</p>
                <div className="flex items-center">
                  <DollarSign className="h-4 w-4 text-primary mr-2" />
                  <p className="text-muted-foreground font-medium">
                    {currency || "USD"} {cost}
                  </p>
                </div>
              </div>
            )}

            <div>
              <p className="text-sm text-gray-500 mb-1">Description</p>
              <p className="text-muted-foreground">
                {description || "No description provided."}
              </p>
            </div>
          </div>
        </div>

        {/* Map: beside the block when wide, underneath it when compact */}
        <div className="min-w-0">
          <div className="flex justify-between items-center mb-2 min-h-9">
            <h4 className="text-lg font-semibold">Map</h4>
            {mapsUrl && (
              <Button variant="link" size="sm" className="text-primary" asChild>
                <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
                  Open in Google Maps
                  <ExternalLink className="ml-1 h-3 w-3" />
                </a>
              </Button>
            )}
          </div>

          <div
            className={`rounded-lg overflow-hidden ${
              layout === "wide" ? "h-96" : "h-72"
            }`}
          >
            {hasCoordinates ? (
              <iframe
                src={`https://maps.google.com/maps?q=${coordinatesData.lat},${coordinatesData.lng}&z=15&output=embed`}
                width="100%"
                height="100%"
                title={`Map of ${title}`}
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              ></iframe>
            ) : (
              // No location yet: an "add map" prompt that opens the edit modal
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
