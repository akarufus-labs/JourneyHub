import { useMemo } from "react";
import { useRoute, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import LocationDetail from "@/components/location-detail";
import JourneyPanel, {
  useSelectedSpotId,
  useSelectedConnectionGap,
} from "@/components/journey-panel";
import JourneyDetailsContent from "@/components/journey-details-content";
import ConnectionDetail from "@/components/connection-detail";
import { Journey, Location, ConnectionWithStops } from "@shared/schema";

export default function JourneyDetail() {
  const [_, params] = useRoute("/journeys/:id");
  const journeyId = params?.id ? parseInt(params.id, 10) : 0;

  // A spot or connection selected in the panel is carried in the URL
  // (?spot=<id> / ?connection=<gapIndex>)
  const selectedLocationId = useSelectedSpotId();
  const selectedGapIndex = useSelectedConnectionGap();

  // Fetch journey details
  const { data: journey, isLoading: journeyLoading } = useQuery<Journey>({
    queryKey: [`/api/journeys/${journeyId}`],
    enabled: !!journeyId,
  });

  // Fetch journey locations with higher refetch interval for better real-time updates
  const { data: locations, isLoading: locationsLoading } = useQuery<Location[]>(
    {
      queryKey: [`/api/journeys/${journeyId}/locations`],
      enabled: !!journeyId,
      // Refetch every 2 seconds to ensure timeline and location list are in sync
      refetchInterval: 2000,
    },
  );

  // Fetch journey connections (each sits in the gap between adjacent locations)
  const { data: connections, isLoading: connectionsLoading } = useQuery<
    ConnectionWithStops[]
  >({
    queryKey: [`/api/journeys/${journeyId}/connections`],
    enabled: !!journeyId,
    refetchInterval: 2000,
    staleTime: 0, // Consider data always stale to force refetch
  });

  // Get the selected location
  const selectedLocation = useMemo(() => {
    if (!selectedLocationId || !locations) return undefined;
    return locations.find((loc) => loc.id === selectedLocationId);
  }, [selectedLocationId, locations]);

  if (!journeyLoading && !journey) {
    return <JourneyNotFound />;
  }

  return (
    <div className="flex min-h-screen">
      <JourneyPanel
        journeyId={journeyId}
        journey={journey}
        locations={locations}
        connections={connections}
        isLoading={journeyLoading}
        locationsLoading={locationsLoading}
        connectionsLoading={connectionsLoading}
      />

      {/* Content: the selected connection or spot, or the journey itself, plain on the page background */}
      <main className="flex-1 min-w-0 px-6 lg:px-10 py-8">
        {journeyLoading || !journey ? (
          <LocationDetailSkeleton />
        ) : selectedGapIndex !== undefined ? (
          locationsLoading ? (
            <LocationDetailSkeleton />
          ) : (
            <ConnectionDetail
              key={selectedGapIndex}
              journey={journey}
              locations={locations}
              connections={connections}
              gapIndex={selectedGapIndex}
            />
          )
        ) : selectedLocation ? (
          <LocationDetail location={selectedLocation} />
        ) : selectedLocationId && locationsLoading ? (
          <LocationDetailSkeleton />
        ) : selectedLocationId ? (
          <div className="flex h-full min-h-[60vh] flex-col items-center justify-center text-center">
            <MapPin className="h-12 w-12 text-gray-400 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-gray-600 mb-2">
              Spot not found
            </h3>
            <p className="text-gray-500">
              This spot no longer exists. Pick another one from the list.
            </p>
          </div>
        ) : (
          <JourneyDetailsContent journey={journey} locations={locations} />
        )}
      </main>
    </div>
  );
}

function LocationDetailSkeleton() {
  return (
    <>
      <div className="flex justify-between items-center mb-6">
        <Skeleton className="h-6 w-32" />
        <div className="flex items-center space-x-3">
          <Skeleton className="h-4 w-4" />
          <Skeleton className="h-5 w-16 rounded-full" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div>
          <Skeleton className="h-60 w-full rounded-lg mb-4" />
          <div className="space-y-3">
            {[...Array(2)].map((_, i) => (
              <div key={i}>
                <Skeleton className="h-4 w-20 mb-1" />
                <div className="flex items-center">
                  <Skeleton className="h-4 w-4 mr-2" />
                  <Skeleton className="h-4 w-40" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <Skeleton className="h-5 w-32 mb-3" />
          <Skeleton className="h-4 w-full mb-1" />
          <Skeleton className="h-4 w-full mb-1" />
          <Skeleton className="h-4 w-2/3 mb-4" />

          <Skeleton className="h-5 w-24 mb-3" />
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="flex items-start">
                <Skeleton className="h-4 w-4 mt-1 mr-2" />
                <Skeleton className="h-4 w-56" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function JourneyNotFound() {
  return (
    <div className="text-center py-12">
      <div className="bg-red-100 inline-flex rounded-full p-4 mb-4">
        <AlertCircle className="h-10 w-10 text-red-500" />
      </div>
      <h3 className="text-xl font-semibold mb-2">Journey Not Found</h3>
      <p className="text-gray-600 mb-6">
        The journey you are looking for does not exist or has been removed.
      </p>
      <Link href="/">
        <Button>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Journeys
        </Button>
      </Link>
    </div>
  );
}
