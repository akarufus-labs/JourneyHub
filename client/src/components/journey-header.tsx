import { useMemo, useState } from "react";
import { differenceInDays, format } from "date-fns";
import {
  ArrowRight,
  Calendar,
  Edit,
  Flag,
  Home,
  Image as ImageIcon,
} from "lucide-react";
import { Journey } from "@shared/schema";
import { Button } from "@/components/ui/button";
import EditJourneyModal from "@/components/edit-journey-modal";
import MapInfoLine from "@/components/map-info-line";

interface JourneyHeaderProps {
  journey: Journey;
}

/**
 * The journey's content header: round image, title (with quick edit),
 * date range and start / finish endpoints. Shared by the details,
 * timeline and map views so the journey is introduced the same way on
 * each of them.
 */
export default function JourneyHeader({ journey }: JourneyHeaderProps) {
  const [isEditOpen, setIsEditOpen] = useState(false);

  const start = new Date(journey.startDate);
  const end = new Date(journey.endDate);
  const dayCount = differenceInDays(end, start) + 1;
  const dateRange =
    dayCount === 1
      ? `1 day (${format(start, "MMM d, yyyy")})`
      : `${dayCount} days (${format(start, "MMM d")} – ${format(end, "MMM d, yyyy")})`;

  // Start / finish endpoints (a round trip returns to the start)
  const route = useMemo(() => {
    if (!journey.startLocation) return null;
    const isRoundTrip =
      journey.finishSameAsStart ||
      !journey.finishLocation ||
      journey.finishLocation === journey.startLocation;
    return {
      start: journey.startLocation,
      finish: isRoundTrip ? journey.startLocation : journey.finishLocation!,
      isRoundTrip,
      startCoordinates: journey.startCoordinates || null,
      startMapsUrl: journey.startLocationMapsUrl || null,
      finishCoordinates: isRoundTrip
        ? journey.startCoordinates || null
        : journey.finishCoordinates || null,
      finishMapsUrl: isRoundTrip
        ? journey.startLocationMapsUrl || null
        : journey.finishLocationMapsUrl || null,
    };
  }, [journey]);

  return (
    <>
      {/* Header: title, dates, endpoints — image right */}
      <div className="flex flex-col-reverse sm:flex-row-reverse items-center justify-center gap-6 sm:gap-10 py-6 lg:py-10 text-center sm:text-left">
        {/* Round journey image (or placeholder) */}
        <div className="shrink-0">
          {journey.imageUrl ? (
            <img
              src={journey.imageUrl}
              alt={journey.title}
              className="h-44 w-44 lg:h-56 lg:w-56 rounded-full object-cover border-4 border-white ring-[6px] ring-primary"
            />
          ) : (
            <div className="h-44 w-44 lg:h-56 lg:w-56 rounded-full border-2 border-dashed border-slate-300 bg-white/50 flex flex-col items-center justify-center text-center px-4">
              <ImageIcon className="h-8 w-8 text-slate-400 mb-1" />
              <span className="text-sm font-medium text-slate-600 truncate max-w-full">
                {journey.title}
              </span>
              <span className="text-xs text-slate-400">No image</span>
            </div>
          )}
        </div>

        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-2">
            <h2 className="text-3xl font-bold font-heading text-slate-900 leading-tight break-words">
              {journey.title}
            </h2>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-full text-slate-400 hover:text-primary hover:bg-white/60"
              onClick={() => setIsEditOpen(true)}
              title="Edit journey"
            >
              <Edit className="h-4 w-4" />
            </Button>
          </div>

          <div className="mt-2 flex items-center justify-center sm:justify-start gap-2 text-slate-600">
            <Calendar className="h-4 w-4 text-primary shrink-0" />
            <span>{dateRange}</span>
          </div>

          {/* Start / finish */}
          <div className="mt-4 flex flex-wrap items-start justify-center sm:justify-start gap-x-8 gap-y-3">
            {route ? (
              <>
                <div className="min-w-0 text-left">
                  <p className="text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Home className="h-3.5 w-3.5 text-primary" /> Start
                  </p>
                  <p className="font-medium text-slate-900 truncate">
                    {route.start}
                  </p>
                  <MapInfoLine
                    coordinates={route.startCoordinates}
                    mapsUrl={route.startMapsUrl}
                  />
                </div>
                <ArrowRight className="hidden sm:block h-5 w-5 mt-5 text-slate-300 shrink-0" />
                <div className="min-w-0 text-left">
                  <p className="text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Flag className="h-3.5 w-3.5 text-primary" /> Finish
                  </p>
                  <p className="font-medium text-slate-900 truncate">
                    {route.finish}
                  </p>
                  <MapInfoLine
                    coordinates={route.finishCoordinates}
                    mapsUrl={route.finishMapsUrl}
                  />
                </div>
              </>
            ) : (
              <p className="text-sm text-slate-500">
                No start / finish location set yet.
              </p>
            )}
          </div>
        </div>
      </div>

      {isEditOpen && (
        <EditJourneyModal
          isOpen={isEditOpen}
          onClose={() => setIsEditOpen(false)}
          journey={journey}
        />
      )}
    </>
  );
}
