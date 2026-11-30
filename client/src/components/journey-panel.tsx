import { useState, useMemo, useEffect, useCallback } from "react";
import { useLocation, useRoute, useSearch } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Journey, Location, ConnectionWithStops } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import JourneyInfo from "@/components/journey-info";
import JourneySpots from "@/components/journey-spots";
import { SidebarAccount } from "@/components/app-sidebar";
import AddLocationModal from "@/components/add-location-modal";
import EditLocationModal from "@/components/edit-location-modal";
import EditEndpointModal from "@/components/edit-endpoint-modal";

interface JourneyPanelProps {
  journeyId: number;
  journey?: Journey;
  locations?: Location[];
  connections?: ConnectionWithStops[];
  /** Journey itself still loading — renders the skeleton panel */
  isLoading?: boolean;
  locationsLoading?: boolean;
  connectionsLoading?: boolean;
}

/** Selected spot on the journey pages, carried in the URL as ?spot=<id> */
export function useSelectedSpotId(): number | undefined {
  const search = useSearch();
  const raw = new URLSearchParams(search).get("spot");
  const id = raw ? parseInt(raw, 10) : NaN;
  return Number.isNaN(id) ? undefined : id;
}

/**
 * Selected travel connection on the journey pages, carried in the URL as
 * ?connection=<gapIndex> (-1 = from the journey start, L-1 = to its finish)
 */
export function useSelectedConnectionGap(): number | undefined {
  const search = useSearch();
  const raw = new URLSearchParams(search).get("connection");
  const gap = raw ? parseInt(raw, 10) : NaN;
  return Number.isNaN(gap) ? undefined : gap;
}

/**
 * The left lane on the journey pages: journey header (title, actions, view
 * tabs), the Journey Spots list and the account control at the foot. Owns
 * all spot-related interactions (add / edit / reorder / delete, endpoint
 * editing, connection selection) and their modals so pages only need to
 * render content.
 */
export default function JourneyPanel({
  journeyId,
  journey,
  locations,
  connections,
  isLoading = false,
  locationsLoading = false,
  connectionsLoading = false,
}: JourneyPanelProps) {
  const { toast } = useToast();
  const [, navigate] = useLocation();

  // The selected spot is carried in the URL as ?spot=<id>. Highlighting a
  // spot keeps the current page (the Timeline has its own detail pane;
  // every other view shows the Details view); it is used when editing,
  // moving or deleting a spot. Clicking a spot in the list opens its
  // details page instead, from every view; clicking it again there
  // deselects it.
  const [isTimelineView] = useRoute("/journeys/:id/timeline");
  const detailsPath = `/journeys/${journeyId}`;
  const basePath = isTimelineView
    ? `/journeys/${journeyId}/timeline`
    : detailsPath;
  const selectedLocationId = useSelectedSpotId();
  const highlightLocation = useCallback(
    (locationId: number) => {
      navigate(`${basePath}?spot=${locationId}`);
    },
    [navigate, basePath],
  );
  const openLocationDetails = useCallback(
    (locationId: number) => {
      navigate(
        !isTimelineView && locationId === selectedLocationId
          ? detailsPath
          : `${detailsPath}?spot=${locationId}`,
      );
    },
    [navigate, detailsPath, isTimelineView, selectedLocationId],
  );
  // Selecting a connection opens its page (/journeys/:id?connection=<gap>);
  // selecting it again there returns to the journey details. (The Timeline
  // shows the selected connection in its own pane, so from there the page
  // always opens.)
  const selectedGapIndex = useSelectedConnectionGap();
  const onSelectConnection = useCallback(
    (gapIndex: number) => {
      navigate(
        !isTimelineView && gapIndex === selectedGapIndex
          ? `/journeys/${journeyId}`
          : `/journeys/${journeyId}?connection=${gapIndex}`,
      );
    },
    [navigate, journeyId, isTimelineView, selectedGapIndex],
  );
  const onLocationDeleted = useCallback(
    (locationId: number) => {
      if (locationId === selectedLocationId) navigate(basePath);
    },
    [navigate, basePath, selectedLocationId],
  );

  const [isEditJourneyModalOpen, setIsEditJourneyModalOpen] = useState(false);
  const [isAddLocationModalOpen, setIsAddLocationModalOpen] = useState(false);
  const [insertLocationData, setInsertLocationData] = useState<{
    locationId?: number;
    position?: "above" | "below";
  }>({});
  const [editingLocationId, setEditingLocationId] = useState<
    number | undefined
  >(undefined);
  // Which journey endpoint (start/finish) is being edited, if any
  const [editingEndpoint, setEditingEndpoint] = useState<
    "start" | "finish" | undefined
  >(undefined);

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
      toast({ title: "Success", description: "Location order updated" });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: `Failed to update order: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  // Mutation to delete a location
  const deleteLocationMutation = useMutation({
    mutationFn: async (locationId: number) => {
      await apiRequest(`/api/locations/${locationId}`, { method: "DELETE" });
      return locationId;
    },
    onSuccess: (locationId) => {
      onLocationDeleted(locationId);
      queryClient.invalidateQueries({
        queryKey: [`/api/journeys/${journeyId}/locations`],
      });
      toast({ title: "Success", description: "Location deleted successfully" });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: `Failed to delete location: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  // Other components (e.g. the location detail's edit button) ask for the
  // location editor via a window event
  useEffect(() => {
    const handleEditLocation = (event: CustomEvent<Location>) => {
      highlightLocation(event.detail.id);
      setEditingLocationId(event.detail.id);
    };
    window.addEventListener(
      "editLocation",
      handleEditLocation as EventListener,
    );
    return () => {
      window.removeEventListener(
        "editLocation",
        handleEditLocation as EventListener,
      );
    };
  }, [highlightLocation]);

  const editingLocation = useMemo(
    () => locations?.find((loc) => loc.id === editingLocationId),
    [editingLocationId, locations],
  );

  // Swap a location with its neighbour in the sorted order
  const moveLocation = (locationId: number, delta: -1 | 1) => {
    if (!locations || locations.length < 2) return;
    highlightLocation(locationId);

    const sortedIds = [...locations]
      .sort((a, b) => a.order - b.order)
      .map((loc) => loc.id);
    const index = sortedIds.indexOf(locationId);
    const target = index + delta;
    if (index === -1 || target < 0 || target >= sortedIds.length) return;

    [sortedIds[index], sortedIds[target]] = [
      sortedIds[target],
      sortedIds[index],
    ];
    updateLocationOrderMutation.mutate(sortedIds);
  };

  const openAddLocation = (
    insert: { locationId?: number; position?: "above" | "below" } = {},
  ) => {
    setInsertLocationData(insert);
    setIsAddLocationModalOpen(true);
  };

  return (
    <aside className="sticky top-0 z-30 flex h-screen w-80 xl:w-96 shrink-0 flex-col border-r border-gray-200 bg-muted/50">
      <JourneyInfo
        variant="sidebar"
        onEdit={() => setIsEditJourneyModalOpen(true)}
        journeyId={journeyId}
        journey={journey}
        locations={locations}
        locationsLoading={locationsLoading}
        isLoading={isLoading || !journey}
        isEditModalOpen={isEditJourneyModalOpen}
        onCloseEditModal={() => setIsEditJourneyModalOpen(false)}
      />

      <JourneySpots
        variant="sidebar"
        journeyId={journeyId}
        journey={journey}
        locations={locations}
        connections={connections}
        isLoading={isLoading || locationsLoading || connectionsLoading}
        selectedLocationId={selectedLocationId}
        selectedGapIndex={selectedGapIndex}
        onAddLocation={() => openAddLocation()}
        onAddLocationAbove={(locationId) =>
          openAddLocation({ locationId, position: "above" })
        }
        onAddLocationBelow={(locationId) =>
          openAddLocation({ locationId, position: "below" })
        }
        onSelectLocation={openLocationDetails}
        onReorderLocations={(locationIds) => {
          if (locationIds.length > 0) {
            updateLocationOrderMutation.mutate(locationIds);
          }
        }}
        onMoveUp={(locationId) => moveLocation(locationId, -1)}
        onMoveDown={(locationId) => moveLocation(locationId, 1)}
        onEditLocation={(locationId) => {
          highlightLocation(locationId);
          setEditingLocationId(locationId);
        }}
        onDeleteLocation={(locationId) => {
          if (
            window.confirm("Are you sure you want to delete this location?")
          ) {
            deleteLocationMutation.mutate(locationId);
          }
        }}
        onEditConnection={onSelectConnection}
        onEditEndpoint={(endpoint) => setEditingEndpoint(endpoint)}
      />

      {/* Account, visually separated at the foot of the lane */}
      <div className="shrink-0 border-t border-gray-200 bg-muted/60 px-2.5 py-2">
        <SidebarAccount />
      </div>

      {/* Modals */}
      <AddLocationModal
        isOpen={isAddLocationModalOpen}
        onClose={() => {
          setIsAddLocationModalOpen(false);
          setInsertLocationData({});
        }}
        journeyId={journeyId}
        journeyDateRange={
          journey
            ? {
                startDate: new Date(journey.startDate),
                endDate: new Date(journey.endDate),
              }
            : undefined
        }
        insertPosition={insertLocationData}
      />

      {editingLocation && (
        <EditLocationModal
          isOpen={!!editingLocation}
          onClose={() => setEditingLocationId(undefined)}
          location={editingLocation}
        />
      )}

      {/* Edit the journey's start/finish name + map info */}
      {editingEndpoint && journey && (
        <EditEndpointModal
          isOpen={!!editingEndpoint}
          onClose={() => setEditingEndpoint(undefined)}
          journey={journey}
          endpoint={editingEndpoint}
        />
      )}
    </aside>
  );
}
