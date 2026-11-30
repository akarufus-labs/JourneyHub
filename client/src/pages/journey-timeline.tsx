import { useState, useMemo, useEffect } from "react";
import { useRoute, useLocation } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addDays } from "date-fns";
import AddLocationModal from "@/components/add-location-modal";
import JourneyPanel, {
  useSelectedConnectionGap,
  useSelectedSpotId,
} from "@/components/journey-panel";
import JourneyHeader from "@/components/journey-header";
import LocationSummaryCard from "@/components/location-summary-card";
import ConnectionSummaryCard from "@/components/connection-summary-card";

import { Journey, Location, ConnectionWithStops } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { DragDropProvider } from "@/components/ui/drag-drop-context";
import EnhancedTimeline from "@/components/timeline/enhanced-timeline";

/**
 * Journey Timeline: the timeline on the left half of the page, a compact
 * info card of the selected location or connection on the right half (like
 * the Activities section on the location page). The selection is carried in
 * the URL as ?spot=<id> (shared with the spots panel) or ?connection=<gap>.
 */
export default function JourneyTimeline() {
  const [_, params] = useRoute("/journeys/:id/timeline");
  const journeyId = params?.id ? parseInt(params.id, 10) : 0;
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const selectedLocationId = useSelectedSpotId();
  const selectedGapIndex = useSelectedConnectionGap();

  const [isAddLocationModalOpen, setIsAddLocationModalOpen] = useState(false);
  const [addLocationDate, setAddLocationDate] = useState<Date | null>(null);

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

  // Fetch journey connections (each belongs to the location it arrives at)
  const { data: connections, isLoading: connectionsLoading } = useQuery<
    ConnectionWithStops[]
  >({
    queryKey: [`/api/journeys/${journeyId}/connections`],
    enabled: !!journeyId,
    refetchInterval: 2000,
  });

  // Mutation to update location order
  const updateLocationOrderMutation = useMutation({
    mutationFn: async (locationIds: number[]) => {
      return apiRequest(`/api/journeys/${journeyId}/locations/reorder`, {
        method: "PATCH",
        body: JSON.stringify({ locationIds }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/journeys/${journeyId}/locations`],
      });
      toast({
        title: "Success",
        description: "Location order updated",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: `Failed to update order: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  // Swap a location with its neighbour in the journey order
  const moveLocation = (locationId: number, delta: -1 | 1) => {
    if (!locations || locations.length < 2) return;

    const locationIds = [...locations]
      .sort((a, b) => a.order - b.order)
      .map((loc) => loc.id);
    const index = locationIds.indexOf(locationId);
    const target = index + delta;
    if (index === -1 || target < 0 || target >= locationIds.length) return;

    [locationIds[index], locationIds[target]] = [
      locationIds[target],
      locationIds[index],
    ];
    updateLocationOrderMutation.mutate(locationIds);
  };

  const selectLocation = (locationId: number) => {
    navigate(`/journeys/${journeyId}/timeline?spot=${locationId}`);
  };

  // A connection is shown in the pane by the gap it sits in
  const selectConnection = (gapIndex: number) => {
    navigate(`/journeys/${journeyId}/timeline?connection=${gapIndex}`);
  };

  // The selected connection, if the URL names one that exists
  const selectedConnection = useMemo(() => {
    if (selectedGapIndex === undefined || !connections) return undefined;
    return connections.find((conn) => conn.order === selectedGapIndex);
  }, [selectedGapIndex, connections]);

  // The selected location, defaulting to the first spot of the journey
  const firstLocation = useMemo(() => {
    if (!locations || locations.length === 0) return undefined;
    return [...locations].sort((a, b) => a.order - b.order)[0];
  }, [locations]);
  // (no location while a connection is shown instead)
  const selectedLocation = useMemo(() => {
    if (!locations || selectedConnection) return undefined;
    return (
      locations.find((loc) => loc.id === selectedLocationId) ?? firstLocation
    );
  }, [selectedLocationId, locations, firstLocation, selectedConnection]);

  // Keep the URL in step with the shown location so the spots panel and the
  // timeline highlight the same spot (also when the selected one is gone)
  useEffect(() => {
    if (selectedLocation && selectedLocation.id !== selectedLocationId) {
      navigate(`/journeys/${journeyId}/timeline?spot=${selectedLocation.id}`, {
        replace: true,
      });
    }
  }, [selectedLocation, selectedLocationId, journeyId, navigate]);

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

  if (journeyLoading || !journey) {
    return (
      <div className="flex min-h-screen">
        {panel}
        <main className="flex-1 min-w-0 px-6 lg:px-10 py-8">
          <div className="flex h-full min-h-[60vh] flex-col items-center justify-center text-center">
            <Calendar className="h-12 w-12 text-gray-400 mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-gray-600 mb-2">
              {journeyLoading
                ? "Loading journey timeline..."
                : "Journey not found"}
            </h3>
          </div>
        </main>
      </div>
    );
  }

  const handleAddLocationAtDay = (dayIndex: number) => {
    // Calculate the date for the selected day
    const date = addDays(new Date(journey.startDate), dayIndex);
    setAddLocationDate(date);
    setIsAddLocationModalOpen(true);
  };

  // Journey endpoints for the first/last timeline rows; on a round trip the
  // finish mirrors the start
  const isRoundTrip =
    journey.finishSameAsStart ||
    !journey.finishLocation ||
    journey.finishLocation === journey.startLocation;
  const startLocationName = journey.startLocation || null;
  const finishLocationName = startLocationName
    ? isRoundTrip
      ? startLocationName
      : journey.finishLocation || null
    : null;

  return (
    <DragDropProvider>
      <div className="flex min-h-screen">
        {panel}

        <main className="flex-1 min-w-0 px-6 lg:px-10 py-8 space-y-8">
          <JourneyHeader journey={journey} />

          {locations && locations.length > 0 ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* Left half: the timeline */}
              <div className="min-w-0">
                <EnhancedTimeline
                  journeyId={journeyId}
                  startDate={new Date(journey.startDate)}
                  endDate={new Date(journey.endDate)}
                  locations={locations}
                  connections={connections}
                  startLocationName={startLocationName}
                  finishLocationName={finishLocationName}
                  selectedLocationId={selectedLocation?.id}
                  selectedConnectionId={selectedConnection?.id}
                  onSelectLocation={selectLocation}
                  onSelectConnection={(connectionId) => {
                    // Show the connection in the pane, by the gap it sits in
                    const connection = connections?.find(
                      (conn) => conn.id === connectionId,
                    );
                    if (connection) selectConnection(connection.order);
                  }}
                  onAddLocation={() => {
                    setAddLocationDate(null);
                    setIsAddLocationModalOpen(true);
                  }}
                  onAddLocationAtDay={handleAddLocationAtDay}
                  onReorderLocations={(locationIds) => {
                    updateLocationOrderMutation.mutate(locationIds);
                  }}
                  onMoveUp={(locationId) => moveLocation(locationId, -1)}
                  onMoveDown={(locationId) => moveLocation(locationId, 1)}
                />
              </div>

              {/* Right half: info card of the selected connection or
                  location, styled like the activity detail pane on the
                  location page */}
              {selectedConnection ? (
                <div className="lg:sticky lg:top-6 min-w-0 rounded-3xl overflow-hidden shadow-sm ring-1 ring-black/5">
                  <ConnectionSummaryCard
                    key={`connection-${selectedConnection.id}`}
                    journey={journey}
                    locations={locations}
                    connection={selectedConnection}
                  />
                </div>
              ) : (
                selectedLocation && (
                  <div className="lg:sticky lg:top-6 min-w-0 rounded-3xl overflow-hidden shadow-sm ring-1 ring-black/5">
                    <LocationSummaryCard
                      key={selectedLocation.id}
                      location={selectedLocation}
                    />
                  </div>
                )
              )}
            </div>
          ) : (
            <div className="flex h-full min-h-[60vh] flex-col items-center justify-center text-center">
              <Calendar className="h-12 w-12 text-gray-400 mx-auto mb-3" />
              <h3 className="text-lg font-semibold text-gray-600 mb-2">
                Timeline will appear here
              </h3>
              <p className="text-gray-500 mb-4">
                Add locations to your journey to see them on the timeline.
              </p>
              <Button
                onClick={() => {
                  setAddLocationDate(null);
                  setIsAddLocationModalOpen(true);
                }}
              >
                Add Your First Location
              </Button>
            </div>
          )}
        </main>

        {/* Add Location Modal */}
        {isAddLocationModalOpen && (
          <AddLocationModal
            isOpen={isAddLocationModalOpen}
            onClose={() => {
              setIsAddLocationModalOpen(false);
              setAddLocationDate(null);
            }}
            journeyId={journeyId}
            journeyDateRange={{
              startDate: new Date(journey.startDate),
              endDate: new Date(journey.endDate),
            }}
            presetDates={
              addLocationDate
                ? {
                    startDate: addLocationDate,
                    endDate: addLocationDate,
                  }
                : undefined
            }
          />
        )}
      </div>
    </DragDropProvider>
  );
}
