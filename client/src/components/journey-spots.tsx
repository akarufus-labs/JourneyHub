import { MapPin, Plus, Home, Flag, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Journey, Location, ConnectionWithStops } from "@shared/schema";
import LocationItem from "@/components/location-item";
import ConnectionLatch from "@/components/connection-latch";
import { DragDropProvider, Droppable } from "@/components/ui/drag-drop-context";

interface JourneySpotsProps {
  journeyId: number;
  journey?: Journey;
  locations?: Location[];
  connections?: ConnectionWithStops[];
  isLoading?: boolean;
  selectedLocationId?: number;
  /** Gap whose connection page is open, if any */
  selectedGapIndex?: number;
  onAddLocation: () => void;
  onAddLocationAbove?: (locationId: number) => void;
  onAddLocationBelow?: (locationId: number) => void;
  onSelectLocation: (locationId: number) => void;
  onReorderLocations?: (locationIds: number[]) => void;
  onMoveUp: (locationId: number) => void;
  onMoveDown: (locationId: number) => void;
  onEditLocation?: (locationId: number) => void;
  onDeleteLocation?: (locationId: number) => void;
  /** Open the connection page for the gap between locations [gapIndex] and [gapIndex + 1] */
  onEditConnection?: (gapIndex: number) => void;
  /** Open the editor for the journey's start/finish endpoint (name + map info) */
  onEditEndpoint?: (endpoint: "start" | "finish") => void;
  /**
   * "card" (default): self-contained bordered card with a fixed viewport height.
   * "sidebar": borderless, fills the height of its flex-column parent; used
   * inside the left panel on the Journey Details page.
   */
  variant?: "card" | "sidebar";
}

export default function JourneySpots({
  journeyId,
  journey,
  locations = [],
  connections = [],
  isLoading = false,
  selectedLocationId,
  selectedGapIndex,
  onAddLocation,
  onAddLocationAbove,
  onAddLocationBelow,
  onSelectLocation,
  onReorderLocations,
  onMoveUp,
  onMoveDown,
  onEditLocation,
  onDeleteLocation,
  onEditConnection,
  onEditEndpoint,
  variant = "card",
}: JourneySpotsProps) {
  const isSidebar = variant === "sidebar";

  // Card variant: fixed viewport-relative height.
  // Account for: navbar (64px) + journey header (~184px) + container padding + 8px bottom spacing
  // Sidebar variant: fill the parent flex column and let the list scroll.
  const availableHeight = isSidebar ? undefined : `calc(100vh - 300px - 3rem)`;
  const spotsListHeight = isSidebar ? undefined : `calc(100vh - 300px - 9rem)`; // Additional space for header, padding, and bottom spacing
  const containerClass = isSidebar
    ? "flex flex-col flex-1 min-h-0 p-4 pt-3"
    : "border rounded-xl shadow-sm p-5 flex flex-col";

  // Sort locations by order; connections hang off their owning location
  const sortedLocations = [...(locations || [])].sort(
    (a, b) => a.order - b.order,
  );

  // Look up the connection in the gap between adjacent cards [gapIndex] and [gapIndex + 1]
  const connectionForGap = (gapIndex: number) =>
    connections.find((connection) => connection.order === gapIndex);

  // Journey start/finish endpoints shown around the spots list
  const startLocation = journey?.startLocation || null;
  const isRoundTrip =
    !!journey &&
    (journey.finishSameAsStart ||
      !journey.finishLocation ||
      journey.finishLocation === journey.startLocation);
  const finishLocation = startLocation
    ? isRoundTrip
      ? startLocation
      : journey?.finishLocation || null
    : null;

  if (isLoading) {
    return (
      <div
        className={
          isSidebar
            ? containerClass
            : "bg-white rounded-xl shadow-sm p-5 flex flex-col"
        }
        style={{ height: availableHeight }}
      >
        <div className="flex justify-between items-center mb-4 flex-shrink-0">
          <Skeleton className="h-6 w-24" />
          <Skeleton className="h-8 w-16" />
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto"
          style={{ maxHeight: spotsListHeight }}
        >
          <div className="space-y-3 pr-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="border border-gray-200 rounded-lg p-3">
                <div className="flex items-start">
                  <Skeleton className="h-6 w-6 mr-2" />
                  <div className="flex-1">
                    <div className="flex justify-between mb-2">
                      <Skeleton className="h-5 w-24" />
                      <Skeleton className="h-4 w-16" />
                    </div>
                    <Skeleton className="h-4 w-full mb-2" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Handle the drag-and-drop reordering of locations
  const handleDragEnd = (result: any) => {
    if (!result.destination || sortedLocations.length === 0) return;

    // If item was dropped in a different position
    if (result.destination.index !== result.source.index) {
      const newLocations = Array.from(sortedLocations);
      const [removed] = newLocations.splice(result.source.index, 1);
      newLocations.splice(result.destination.index, 0, removed);

      if (onReorderLocations) {
        onReorderLocations(newLocations.map((location) => location.id));
      }
    }
  };

  return (
    <div className={containerClass} style={{ height: availableHeight }}>
      <div className="flex justify-between items-center mb-4 flex-shrink-0">
        <h3
          className={
            isSidebar
              ? "font-semibold text-xs uppercase tracking-wider text-muted-foreground"
              : "font-bold text-lg text-muted-foreground"
          }
        >
          Journey Spots
        </h3>
        <Button
          size="sm"
          className={isSidebar ? "h-7 px-2 text-xs" : ""}
          onClick={onAddLocation}
          variant="secondary"
        >
          <Plus className="h-4 w-4 mr-1" />
          {isSidebar ? "Add" : "Add Location"}
        </Button>
      </div>

      <div
        className="flex-1 min-h-0 overflow-y-auto"
        style={{ maxHeight: spotsListHeight }}
      >
        {/* Journey start endpoint */}
        {startLocation && (
          <div className="mb-3 pr-2">
            <div className="flex items-start gap-2 rounded-lg border border-dashed border-gray-300 bg-muted/50 px-3 py-2">
              <Home className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Start:</span>{" "}
                  {startLocation}
                </span>
              </div>
              {onEditEndpoint && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 shrink-0 p-0"
                  onClick={() => onEditEndpoint("start")}
                  title="Edit start location"
                >
                  <Pencil className="h-3 w-3 text-muted-foreground" />
                </Button>
              )}
            </div>

            {/* Connection latch in the gap to the first location (gap -1) */}
            {sortedLocations.length > 0 && (
              <div className="relative mt-3 -mb-1.5">
                <div
                  aria-hidden="true"
                  className="absolute left-1/2 -translate-x-1/2 -top-3 h-3 w-0.5 bg-gradient-to-b from-gray-300 to-gray-400 pointer-events-none"
                />
                <ConnectionLatch
                  connection={connectionForGap(-1)}
                  selected={selectedGapIndex === -1}
                  onClick={
                    onEditConnection ? () => onEditConnection(-1) : undefined
                  }
                />
              </div>
            )}
          </div>
        )}

        {sortedLocations.length > 0 ? (
          <DragDropProvider onDragEnd={handleDragEnd}>
            <Droppable id="journey-spots-list">
              <div className="relative">
                <div className="space-y-3 pr-2">
                  {sortedLocations.map((location, index) => {
                    const isLastItem = index === sortedLocations.length - 1;

                    return (
                      <div key={`location-${location.id}`} className="relative">
                        <LocationItem
                          location={location}
                          onClick={() => onSelectLocation(location.id)}
                          isSelected={selectedLocationId === location.id}
                          index={index}
                          isDraggable={true}
                          isFirst={index === 0}
                          isLast={isLastItem}
                          onMoveUp={() => onMoveUp(location.id)}
                          onMoveDown={() => onMoveDown(location.id)}
                          onEdit={
                            onEditLocation
                              ? () => onEditLocation(location.id)
                              : undefined
                          }
                          onDelete={
                            onDeleteLocation
                              ? () => onDeleteLocation(location.id)
                              : undefined
                          }
                          onAddAbove={
                            onAddLocationAbove
                              ? () => onAddLocationAbove(location.id)
                              : undefined
                          }
                          onAddBelow={
                            onAddLocationBelow
                              ? () => onAddLocationBelow(location.id)
                              : undefined
                          }
                          showDates={true}
                        />

                        {/* Connection latch in the gap to the next location */}
                        {!isLastItem && (
                          <div className="relative mt-3 -mb-1.5">
                            <div
                              aria-hidden="true"
                              className="absolute left-1/2 -translate-x-1/2 -top-3 h-3 w-0.5 bg-gradient-to-b from-gray-300 to-gray-400 pointer-events-none"
                            />
                            <ConnectionLatch
                              connection={connectionForGap(index)}
                              selected={selectedGapIndex === index}
                              onClick={
                                onEditConnection
                                  ? () => onEditConnection(index)
                                  : undefined
                              }
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </Droppable>
          </DragDropProvider>
        ) : (
          <div className="text-center py-8 border border-dashed border-gray-300 rounded-lg">
            <MapPin className="h-8 w-8 text-gray-400 mx-auto mb-2" />
            <p className="text-gray-500 mb-3">No spots added yet</p>
            <Button variant="outline" size="sm" onClick={onAddLocation}>
              Add Your First Spot
            </Button>
          </div>
        )}

        {/* Journey finish endpoint */}
        {finishLocation && (
          <div className="mt-3 pr-2">
            {/* Connection latch in the gap from the last location (gap L-1) */}
            {sortedLocations.length > 0 && (
              <div className="relative -mt-1.5 mb-3">
                <ConnectionLatch
                  connection={connectionForGap(sortedLocations.length - 1)}
                  selected={selectedGapIndex === sortedLocations.length - 1}
                  onClick={
                    onEditConnection
                      ? () => onEditConnection(sortedLocations.length - 1)
                      : undefined
                  }
                />
                <div
                  aria-hidden="true"
                  className="absolute left-1/2 -translate-x-1/2 -bottom-3 h-3 w-0.5 bg-gradient-to-b from-gray-300 to-gray-400 pointer-events-none"
                />
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg border border-dashed border-gray-300 bg-muted/50 px-3 py-2">
              <Flag className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <span className="block truncate text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">Finish:</span>{" "}
                  {finishLocation}
                  {isRoundTrip && (
                    <span className="text-muted-foreground/70">
                      {" "}
                      · Round trip
                    </span>
                  )}
                </span>
              </div>
              {/* Round-trip finish mirrors the start, so it's edited via Start */}
              {onEditEndpoint && !isRoundTrip && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 shrink-0 p-0"
                  onClick={() => onEditEndpoint("finish")}
                  title="Edit finish location"
                >
                  <Pencil className="h-3 w-3 text-muted-foreground" />
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
