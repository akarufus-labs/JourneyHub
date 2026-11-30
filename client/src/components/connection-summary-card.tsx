import { useMemo } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Flag,
  Home,
  Info,
  MapPin,
  Route,
  type LucideIcon,
} from "lucide-react";
import {
  ConnectionWithStops,
  Journey,
  Location,
  TransportType,
} from "@shared/schema";
import { cn } from "@/lib/utils";
import {
  formatConnectionDuration,
  summarizeConnection,
  transportColors,
  transportIcons,
  transportNames,
} from "@/lib/connection-utils";
import {
  directionsEmbedUrlFor,
  directionsUrlFor,
  GapEndpoint,
  resolveGap,
  routeWaypointsOf,
} from "@/lib/journey-gaps";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface ConnectionSummaryCardProps {
  journey: Journey;
  locations?: Location[];
  connection: ConnectionWithStops;
}

const endpointIcons: Record<GapEndpoint["kind"], LucideIcon> = {
  start: Home,
  location: MapPin,
  finish: Flag,
};

/**
 * Compact white info card for a travel connection, the counterpart of the
 * location summary card beside the journey timeline: header with the route
 * and actions, travel summary, the legs and stops, directions map below.
 * The full connection page is one click away via the header action.
 */
export default function ConnectionSummaryCard({
  journey,
  locations,
  connection,
}: ConnectionSummaryCardProps) {
  const gapIndex = connection.order;
  const gap = useMemo(
    () => resolveGap(journey, locations, gapIndex),
    [journey, locations, gapIndex],
  );
  const stops = connection.stops ?? [];
  const summary = summarizeConnection(connection);
  const primaryType = (summary.types[0] || "other") as TransportType;
  const PrimaryIcon = transportIcons[primaryType] || Route;

  const waypoints = routeWaypointsOf(stops);
  const canShowMap =
    !!gap &&
    !!(gap.from.coordinates || gap.from.title) &&
    !!(gap.to.coordinates || gap.to.title);
  const embedUrl =
    gap && canShowMap
      ? directionsEmbedUrlFor(gap.from, gap.to, waypoints)
      : null;
  const directionsUrl =
    gap && canShowMap ? directionsUrlFor(gap.from, gap.to, waypoints) : null;

  const title = gap ? `${gap.from.title} → ${gap.to.title}` : "Connection";

  return (
    <div className="bg-white rounded-xl p-6">
      {/* Header */}
      <div className="flex justify-between items-center gap-3 mb-6">
        <h3 className="font-bold text-xl text-muted-foreground flex items-center min-w-0">
          <span
            className={cn(
              "mr-3 h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br flex items-center justify-center",
              transportColors[primaryType],
            )}
          >
            <PrimaryIcon className="h-4 w-4 text-white" />
          </span>
          <span className="truncate" title={title}>
            {title}
          </span>
        </h3>
        <div className="flex items-center space-x-3 shrink-0">
          {/* The full connection page (Details view with this gap selected) */}
          <Button
            variant="ghost"
            size="icon"
            title="Connection details"
            asChild
          >
            <Link href={`/journeys/${journey.id}?connection=${gapIndex}`}>
              <Info className="h-4 w-4" />
            </Link>
          </Button>
          {summary.durationLabel && (
            <Badge className="bg-gray-100 text-gray-800 whitespace-nowrap">
              {summary.durationLabel}
            </Badge>
          )}
        </div>
      </div>

      <div className="space-y-6">
        {/* Route: the two places, the travel summary in between */}
        {gap && (
          <div className="flex items-center gap-3">
            <EndpointChip label="From" endpoint={gap.from} />
            <div className="flex flex-col items-center shrink-0 text-xs text-muted-foreground">
              <ArrowRight className="h-4 w-4 text-primary" />
              {summary.typeLabel && (
                <span className="mt-0.5 whitespace-nowrap">
                  {summary.typeLabel}
                </span>
              )}
            </div>
            <EndpointChip label="To" endpoint={gap.to} />
          </div>
        )}

        {/* Travel summary */}
        <div>
          <p className="text-sm text-gray-500 mb-1">Travel</p>
          <div className="flex items-center">
            <Clock className="h-4 w-4 text-primary mr-2" />
            <p className="text-muted-foreground">
              {summary.label || "No route planned yet"}
            </p>
          </div>
        </div>

        {/* Legs and stops, in travel order */}
        {stops.length > 0 && (
          <div>
            <p className="text-sm text-gray-500 mb-2">Route</p>
            <ul className="space-y-1.5">
              {stops.map((stop, index) => {
                const type = (stop.transportType || "other") as TransportType;
                const Icon = transportIcons[type] || Route;
                const stopName = index > 0 ? stop.name?.trim() : null;
                return (
                  <li key={stop.id ?? index} className="space-y-1.5">
                    {stopName && (
                      <div className="flex items-center gap-2 text-sm text-slate-700">
                        <span className="h-6 w-6 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                          <MapPin className="h-3 w-3" />
                        </span>
                        <span className="truncate font-medium">{stopName}</span>
                      </div>
                    )}
                    <div className="ml-3 flex items-center gap-2 border-l-2 border-dashed border-slate-300 pl-4 text-sm text-slate-600">
                      <span
                        className={cn(
                          "h-6 w-6 shrink-0 rounded-md bg-gradient-to-br flex items-center justify-center",
                          transportColors[type],
                        )}
                      >
                        <Icon className="h-3 w-3 text-white" />
                      </span>
                      <span className="flex-1 truncate">
                        {transportNames[type] || type}
                      </span>
                      {stop.durationHours != null && stop.durationHours > 0 && (
                        <span className="shrink-0 text-slate-500">
                          {formatConnectionDuration(stop.durationHours)}
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Directions map underneath */}
        <div className="min-w-0">
          <div className="flex justify-between items-center mb-2 min-h-9">
            <h4 className="text-lg font-semibold">Map</h4>
            {directionsUrl && (
              <Button variant="link" size="sm" className="text-primary" asChild>
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open in Google Maps
                  <ExternalLink className="ml-1 h-3 w-3" />
                </a>
              </Button>
            )}
          </div>

          <div className="rounded-lg overflow-hidden h-72">
            {embedUrl ? (
              <iframe
                src={embedUrl}
                width="100%"
                height="100%"
                title={`Directions ${title}`}
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              ></iframe>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 text-slate-500">
                <Route className="h-10 w-10" />
                <span className="text-sm font-medium">
                  Add map info to both places to see the route
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** One end of the route: icon, label and the place name */
function EndpointChip({
  label,
  endpoint,
}: {
  label: string;
  endpoint: GapEndpoint;
}) {
  const Icon = endpointIcons[endpoint.kind];
  return (
    <div className="flex-1 min-w-0 flex items-center gap-2.5 rounded-2xl bg-slate-50 px-3 py-2.5 ring-1 ring-black/5">
      <span className="h-8 w-8 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">
          {label}
        </p>
        <p
          className="font-medium text-slate-900 truncate"
          title={endpoint.title}
        >
          {endpoint.title}
        </p>
      </div>
    </div>
  );
}
