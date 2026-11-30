import { useMemo } from "react";
import { useRoute, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  MapPin,
  ExternalLink,
  Navigation,
  Home,
  Flag,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Journey, Location, ConnectionWithStops } from "@shared/schema";
import {
  formatConnectionDuration,
  summarizeConnection,
  transportIcons,
  transportColors,
  transportNames,
} from "@/lib/connection-utils";
import { cn } from "@/lib/utils";
import { directionsUrlFor, routeWaypointsOf } from "@/lib/journey-gaps";
import JourneyHeader from "@/components/journey-header";
import MapInfoLine from "@/components/map-info-line";
import JourneyPanel from "@/components/journey-panel";

// One endpoint of a route: a journey start/finish or a normal location
interface RouteEndpoint {
  title: string;
  coordinates: { lat: number; lng: number } | null;
  icon: LucideIcon;
}

// One gap of the journey: from -> to, with the connection planned for it (if any)
interface GapRoute {
  gapIndex: number;
  from: RouteEndpoint;
  to: RouteEndpoint;
  connection: ConnectionWithStops | null;
}

// Directions link for the gap, routed through the stops that have coordinates
const routeDirectionsUrl = (route: GapRoute) =>
  directionsUrlFor(
    route.from,
    route.to,
    routeWaypointsOf(route.connection?.stops || []),
  );

// Compact origin/destination row, mirroring the connection modal
function EndpointRow({
  label,
  endpoint,
}: {
  label: string;
  endpoint: RouteEndpoint;
}) {
  const Icon = endpoint.icon;
  return (
    <div className="flex items-center gap-2 rounded-lg border border-dashed border-gray-300 bg-muted/50 px-3 py-2">
      <Icon className="h-4 w-4 flex-shrink-0 text-primary" />
      <span className="text-sm text-muted-foreground truncate">
        <span className="font-medium text-foreground">{label}:</span>{" "}
        {endpoint.title}
      </span>
    </div>
  );
}

// The route of one gap, read-only: From → leg → stop → … → leg → To
function RouteCard({
  route,
  journeyId,
}: {
  route: GapRoute;
  journeyId: number;
}) {
  const stops = route.connection?.stops || [];
  const summary = route.connection
    ? summarizeConnection(route.connection)
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2 min-w-0">
            <Navigation className="h-4 w-4 flex-shrink-0 text-primary" />
            <span className="truncate">
              {route.from.title} → {route.to.title}
            </span>
          </span>
          <span className="flex items-center gap-2 flex-shrink-0">
            <Button asChild size="sm" variant="ghost">
              <Link
                href={`/journeys/${journeyId}?connection=${route.gapIndex}`}
              >
                Details
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a
                href={routeDirectionsUrl(route)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                Route on Google Maps
              </a>
            </Button>
          </span>
        </CardTitle>
        {summary && summary.label && (
          <CardDescription>{summary.label}</CardDescription>
        )}
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          <EndpointRow label="From" endpoint={route.from} />

          {stops.length > 0 ? (
            stops.map((stop, index) => {
              const type = stop.transportType || "other";
              const Icon = transportIcons[type];
              const gradient = transportColors[type];

              return (
                <div key={stop.id} className="space-y-2">
                  {/* A named stop sits before every leg except the first */}
                  {index > 0 && (
                    <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-muted/30 px-3 py-1.5">
                      <MapPin className="h-4 w-4 flex-shrink-0 text-primary" />
                      <div className="min-w-0">
                        <span className="block text-sm text-muted-foreground truncate">
                          {stop.name || "Stop"}
                        </span>
                        <MapInfoLine
                          coordinates={stop.coordinates}
                          mapsUrl={stop.googleMapsUrl}
                        />
                      </div>
                    </div>
                  )}

                  {/* The leg: how you travel this segment of the route */}
                  <div className="flex items-center gap-2 rounded-lg border border-gray-200 p-2">
                    <div
                      className={cn(
                        "w-8 h-8 flex-shrink-0 bg-gradient-to-br rounded-lg flex items-center justify-center",
                        gradient,
                      )}
                    >
                      <Icon className="w-4 h-4 text-white" />
                    </div>
                    <span className="flex-1 text-sm font-medium text-muted-foreground">
                      {transportNames[type] || type}
                    </span>
                    {stop.durationHours != null && stop.durationHours > 0 && (
                      <span className="text-sm text-gray-500 flex-shrink-0">
                        {formatConnectionDuration(stop.durationHours)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="rounded-lg border border-dashed border-gray-300 px-3 py-2 text-center text-sm text-muted-foreground">
              No connection planned yet
            </div>
          )}

          <EndpointRow label="To" endpoint={route.to} />

          {summary && summary.totalHours > 0 && (
            <p className="text-xs text-gray-500 text-right">
              Total: {formatConnectionDuration(summary.totalHours)}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function JourneyMap() {
  const [_, params] = useRoute("/journeys/:id/map");
  const journeyId = params?.id ? parseInt(params.id, 10) : 0;

  // Fetch journey details
  const { data: journey, isLoading: journeyLoading } = useQuery<Journey>({
    queryKey: [`/api/journeys/${journeyId}`],
    enabled: !!journeyId,
  });

  // Fetch journey locations
  const { data: locations, isLoading: locationsLoading } = useQuery<Location[]>(
    {
      queryKey: [`/api/journeys/${journeyId}/locations`],
      enabled: !!journeyId,
    },
  );

  // Fetch journey connections (each sits in the gap between adjacent locations)
  const { data: connections, isLoading: connectionsLoading } = useQuery<
    ConnectionWithStops[]
  >({
    queryKey: [`/api/journeys/${journeyId}/connections`],
    enabled: !!journeyId,
  });

  // Build one route per gap: start -> first location (gap -1), between each
  // adjacent pair (gaps 0..L-2) and last location -> finish (gap L-1).
  const routes = useMemo<GapRoute[]>(() => {
    if (!journey || !locations || locations.length === 0) return [];

    const sortedLocations = [...locations].sort((a, b) => a.order - b.order);
    const connectionForGap = (gapIndex: number) =>
      connections?.find((connection) => connection.order === gapIndex) ?? null;

    const locationEndpoint = (location: Location): RouteEndpoint => ({
      title: location.title,
      coordinates: location.coordinates || null,
      icon: MapPin,
    });

    const result: GapRoute[] = [];

    // Journey start -> first location
    if (journey.startLocation) {
      result.push({
        gapIndex: -1,
        from: {
          title: journey.startLocation,
          coordinates: journey.startCoordinates || null,
          icon: Home,
        },
        to: locationEndpoint(sortedLocations[0]),
        connection: connectionForGap(-1),
      });
    }

    // Between each pair of adjacent locations
    for (let i = 0; i < sortedLocations.length - 1; i++) {
      result.push({
        gapIndex: i,
        from: locationEndpoint(sortedLocations[i]),
        to: locationEndpoint(sortedLocations[i + 1]),
        connection: connectionForGap(i),
      });
    }

    // Last location -> journey finish (a round trip returns to the start)
    const isRoundTrip =
      journey.finishSameAsStart ||
      !journey.finishLocation ||
      journey.finishLocation === journey.startLocation;
    const finishTitle = isRoundTrip
      ? journey.startLocation
      : journey.finishLocation;
    if (finishTitle) {
      result.push({
        gapIndex: sortedLocations.length - 1,
        from: locationEndpoint(sortedLocations[sortedLocations.length - 1]),
        to: {
          title: finishTitle,
          coordinates:
            (isRoundTrip
              ? journey.startCoordinates
              : journey.finishCoordinates) || null,
          icon: Flag,
        },
        connection: connectionForGap(sortedLocations.length - 1),
      });
    }

    return result;
  }, [journey, locations, connections]);

  const panel = (
    <JourneyPanel
      journeyId={journeyId}
      journey={journey}
      locations={locations}
      connections={connections}
      isLoading={journeyLoading}
      locationsLoading={locationsLoading}
      connectionsLoading={connectionsLoading}
    />
  );

  if (journeyLoading || locationsLoading || connectionsLoading) {
    return (
      <div className="flex min-h-screen">
        {panel}
        <main className="flex-1 min-w-0 px-6 lg:px-10 py-8">
          <Skeleton className="h-96 w-full" />
        </main>
      </div>
    );
  }

  if (!journey) {
    return (
      <div className="flex min-h-screen">
        {panel}
        <main className="flex-1 min-w-0 px-6 lg:px-10 py-8">
          <Alert>
            <AlertDescription>Journey not found.</AlertDescription>
          </Alert>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      {panel}

      {/* Journey header, then one route per connection gap */}
      <main className="flex-1 min-w-0 px-6 lg:px-10 py-8 space-y-8">
        <JourneyHeader journey={journey} />
        {!locations || locations.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Navigation className="h-5 w-5" />
                Routes
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Alert>
                <AlertDescription>
                  No locations found. Add some locations to your journey to see
                  its routes.
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {routes.map((route) => (
              <RouteCard
                key={route.gapIndex}
                route={route}
                journeyId={journeyId}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
