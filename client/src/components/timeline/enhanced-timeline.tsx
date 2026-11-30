import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Draggable, Droppable } from "@/components/ui/drag-drop-context";
import { Location, ConnectionWithStops } from "@shared/schema";
import { differenceInDays, addDays, format } from "date-fns";
import {
  Plus,
  ChevronUp,
  ChevronDown,
  MoreHorizontal,
  Home,
  Flag,
} from "lucide-react";

// Import sub-components and utilities
import TimelineHeader from "./timeline-header";
import {
  useTimelineDays,
  useDayWidth,
  useLocationsByDay,
  useConnectionsByDay,
  getConnectionIcon,
  getLocationColor,
  rowLabelPosition,
} from "./timeline-utils";

interface EnhancedTimelineProps {
  journeyId: number;
  startDate: Date;
  endDate: Date;
  locations: Location[];
  connections?: ConnectionWithStops[];
  /** Journey start / finish locations, shown as the first and last rows */
  startLocationName?: string | null;
  finishLocationName?: string | null;
  selectedLocationId?: number;
  selectedConnectionId?: number;
  /** Called when a location is clicked (shows it in the detail pane) */
  onSelectLocation: (locationId: number) => void;
  onSelectConnection?: (connectionId: number) => void;
  onAddLocation: () => void;
  onAddLocationAtDay?: (day: number) => void;
  onReorderLocations?: (locationIds: number[]) => void;
  onMoveUp?: (id: number) => void;
  onMoveDown?: (id: number) => void;
}

export default function EnhancedTimeline({
  journeyId,
  startDate,
  endDate,
  locations,
  connections = [],
  startLocationName = null,
  finishLocationName = null,
  selectedLocationId,
  selectedConnectionId,
  onSelectLocation,
  onSelectConnection,
  onAddLocation,
  onAddLocationAtDay,
  onReorderLocations,
  onMoveUp,
  onMoveDown,
}: EnhancedTimelineProps) {
  const { toast } = useToast();
  const [resizingLocationId, setResizingLocationId] = useState<number | null>(
    null,
  );
  const [draggingLocation, setDraggingLocation] = useState<Location | null>(
    null,
  );
  const [hoverDayIndex, setHoverDayIndex] = useState<number | null>(null);
  const [resizeType, setResizeType] = useState<"start" | "end" | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const resizeStartPositionRef = useRef<number>(0);
  const initialDatesRef = useRef<{ startDate: Date; endDate: Date } | null>(
    null,
  );

  // Generate days and calculate positioning. The days include a few
  // padding days before and after the journey; all day indices are
  // relative to `rangeStart`, the first padding day
  const { rangeStart, days, padding, isPadding } = useTimelineDays(
    startDate,
    endDate,
  );
  // No label gutter: the labels trail the chips, so the columns get the
  // whole width
  const dayWidth = useDayWidth(timelineRef, days.length, 0);
  const locationsByDay = useLocationsByDay(locations, rangeStart);
  const connectionsByDay = useConnectionsByDay(
    connections,
    locations,
    rangeStart,
  );

  // When the timeline overflows, start scrolled to the journey's first day
  // so the padding is reachable by scrolling left, not shown up front
  const initialScrollDone = useRef(false);
  useEffect(() => {
    const el = timelineRef.current;
    if (!el || initialScrollDone.current) return;
    if (el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = padding * dayWidth;
    initialScrollDone.current = true;
  }, [dayWidth, padding]);

  // Update location order mutation
  const updateLocationOrderMutation = useMutation({
    mutationFn: async (locationIds: number[]) => {
      const response = await apiRequest(
        `/api/journeys/${journeyId}/locations/reorder`,
        {
          method: "PATCH",
          body: JSON.stringify({ locationIds }),
        },
      );
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/journeys/${journeyId}/locations`],
      });
      toast({
        title: "Timeline updated",
        description: "Location order has been updated successfully.",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to update location order: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  // Update location dates mutation
  const updateLocationDatesMutation = useMutation({
    mutationFn: async ({
      locationId,
      startDate,
      endDate,
    }: {
      locationId: number;
      startDate: Date;
      endDate: Date;
    }) => {
      const response = await apiRequest(`/api/locations/${locationId}`, {
        method: "PATCH",
        body: JSON.stringify({ startDate, endDate }),
      });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/journeys/${journeyId}/locations`],
      });
      toast({
        title: "Location updated",
        description: "Location dates have been updated successfully.",
      });
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to update location: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  // Drag and Drop handlers
  const handleDragStart = (location: Location) => {
    setDraggingLocation(location);
  };

  const handleDragEnd = () => {
    setDraggingLocation(null);
    setHoverDayIndex(null);
  };

  const handleDrop = (dayIndex: number, draggedId: string) => {
    if (!draggedId.startsWith("location-")) return;

    const locationId = parseInt(draggedId.replace("location-", ""));
    const location = locations.find((loc) => loc.id === locationId);
    if (!location) return;

    const data = locationsByDay[locationId];
    if (!data) return;

    // Calculate new start date (the day it was dropped on)
    const newStartDate = addDays(rangeStart, dayIndex);

    // Keep the same duration
    const locationStartDate = new Date(location.startDate);
    const locationEndDate = new Date(location.endDate);
    const duration = differenceInDays(locationEndDate, locationStartDate);

    // Calculate new end date
    const newEndDate = addDays(newStartDate, duration);

    // Update the location dates
    updateLocationDatesMutation.mutate({
      locationId,
      startDate: newStartDate,
      endDate: newEndDate,
    });

    // If the reordering callback is provided, update the location order
    if (onReorderLocations) {
      // Sort locations by startDate
      const newOrder = [...locations]
        .sort((a, b) => {
          if (a.id === locationId) {
            return newStartDate.getTime() - new Date(b.startDate).getTime();
          } else if (b.id === locationId) {
            return new Date(a.startDate).getTime() - newStartDate.getTime();
          } else {
            return (
              new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
            );
          }
        })
        .map((loc) => loc.id);

      onReorderLocations(newOrder);
    }

    // Clean up
    setDraggingLocation(null);
    setHoverDayIndex(null);
  };

  // Resize handlers
  const handleResizeStart = (
    locationId: number,
    type: "start" | "end",
    event: React.MouseEvent,
  ) => {
    event.stopPropagation();

    const location = locations.find((loc) => loc.id === locationId);
    if (!location) return;

    // Ensure we're working with Date objects
    const locationStartDate = new Date(location.startDate);
    const locationEndDate = new Date(location.endDate);

    setResizingLocationId(locationId);
    setResizeType(type);
    resizeStartPositionRef.current = event.clientX;
    initialDatesRef.current = {
      startDate: locationStartDate,
      endDate: locationEndDate,
    };

    const handleResizeMove = (moveEvent: MouseEvent) => {
      if (!initialDatesRef.current) return;

      const deltaX = moveEvent.clientX - resizeStartPositionRef.current;
      const dayDelta = Math.round(deltaX / dayWidth);

      if (dayDelta === 0) return;

      const location = locations.find((loc) => loc.id === locationId);
      if (!location) return;

      const journeyStartDateObj = new Date(startDate);
      const journeyEndDateObj = new Date(endDate);

      let newStartDate = new Date(initialDatesRef.current.startDate);
      let newEndDate = new Date(initialDatesRef.current.endDate);

      if (type === "start") {
        newStartDate = addDays(initialDatesRef.current.startDate, dayDelta);

        // Don't allow start date to go beyond end date or journey boundaries
        if (newStartDate > newEndDate) {
          newStartDate = newEndDate;
        }
        if (newStartDate < journeyStartDateObj) {
          newStartDate = journeyStartDateObj;
        }
      } else {
        newEndDate = addDays(initialDatesRef.current.endDate, dayDelta);

        // Don't allow end date to go before start date or journey boundaries
        if (newEndDate < newStartDate) {
          newEndDate = newStartDate;
        }
        if (newEndDate > journeyEndDateObj) {
          newEndDate = journeyEndDateObj;
        }
      }

      // Update location dates in real-time using CSS Grid
      const targetElement = document.getElementById(
        `location-bar-${locationId}`,
      );
      if (targetElement) {
        const startDay = differenceInDays(newStartDate, rangeStart);
        const endDay = differenceInDays(newEndDate, rangeStart);
        const duration = endDay - startDay + 1;

        targetElement.style.gridColumn = `${startDay + 1} / span ${duration}`;
      }
    };

    const handleResizeEnd = () => {
      if (!initialDatesRef.current || !location) return;

      // Reset refs and state
      setResizingLocationId(null);
      setResizeType(null);

      const targetElement = document.getElementById(
        `location-bar-${locationId}`,
      );
      if (!targetElement) return;

      // Compute final dates based on grid position
      const gridColumnStyle = targetElement.style.gridColumn;
      const [startCol, span] = gridColumnStyle.split(" / span ");
      const startDayIndex = parseInt(startCol) - 1;
      const duration = parseInt(span);

      const newStartDate = addDays(rangeStart, startDayIndex);
      const newEndDate = addDays(newStartDate, duration - 1);

      // Only update if changed
      if (
        newStartDate.getTime() !== new Date(location.startDate).getTime() ||
        newEndDate.getTime() !== new Date(location.endDate).getTime()
      ) {
        updateLocationDatesMutation.mutate({
          locationId,
          startDate: newStartDate,
          endDate: newEndDate,
        });
      }

      // Clean up event listeners
      window.removeEventListener("mousemove", handleResizeMove);
      window.removeEventListener("mouseup", handleResizeEnd);
    };

    window.addEventListener("mousemove", handleResizeMove);
    window.addEventListener("mouseup", handleResizeEnd);
  };

  // The callback expects the day relative to the journey's start date
  const handleAddLocationAtDay = (dayIndex: number) => {
    if (onAddLocationAtDay) {
      onAddLocationAtDay(dayIndex - padding);
    }
  };

  // Clicking a location selects it; the page shows it in the detail pane
  const handleLocationClick = (locationId: number) => {
    onSelectLocation(locationId);
  };

  // Handle moving locations up and down
  const handleMoveLocation = (locationId: number, direction: "up" | "down") => {
    if (direction === "up" && onMoveUp) {
      onMoveUp(locationId);
    } else if (direction === "down" && onMoveDown) {
      onMoveDown(locationId);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm p-5 mb-6 overflow-hidden">
      <div className="flex justify-between items-center mb-4">
        <h3 className="font-bold text-lg text-muted-foreground">Timeline</h3>
        <Button
          variant="secondary"
          size="sm"
          className=""
          onClick={onAddLocation}
        >
          <Plus className="h-4 w-4 mr-1" />
          Add Location
        </Button>
      </div>

      <div className="overflow-x-auto pb-4 relative" ref={timelineRef}>
        <div className="min-w-max">
          {/* Timeline header with month and day indicators */}
          <TimelineHeader
            days={days}
            dayWidth={dayWidth}
            gutterClassName={null}
            isPadding={isPadding}
          />

          {/* Timeline grid with day columns for dropping */}
          <div className="relative min-h-[200px]">
            {/* Timeline grid */}
            <div className="absolute inset-0">
              <div className="flex h-full">
                <div
                  className="flex-1 h-full relative"
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
                    gap: 0,
                    position: "relative",
                    zIndex: draggingLocation ? 10 : 0, // Raise z-index during drag
                  }}
                >
                  {days.map((day, index) => {
                    // Add special styling for weekends
                    const isWeekend = [0, 6].includes(day.getDay());
                    const isHovered =
                      hoverDayIndex === index && draggingLocation !== null;

                    // Padding days outside the journey are inert: nothing
                    // can be dropped on or added to them
                    if (isPadding(index)) {
                      return (
                        <div
                          key={index}
                          className={cn(
                            "border-r border-gray-200 h-full bg-slate-100/70",
                            draggingLocation && "border-dashed border-gray-300",
                          )}
                        />
                      );
                    }

                    return (
                      <Droppable
                        key={index}
                        id={`day-${index}`}
                        onDrop={(draggedId) => handleDrop(index, draggedId)}
                        onDragEnter={() => {
                          // Always update hover index on drag enter
                          setHoverDayIndex(index);
                        }}
                        // We no longer set hover to null on drag leave to maintain highlight
                        className={cn(
                          "border-r border-gray-200 h-full transition-colors relative",
                          isWeekend && "bg-gray-50/50",
                          draggingLocation && "border-dashed border-gray-300",
                          isHovered
                            ? "bg-primary/10 border-primary"
                            : draggingLocation
                              ? "hover:bg-primary/5"
                              : "hover:bg-blue-50/50",
                          // Add styles to make drop zone sit above other content
                          draggingLocation ? "z-40" : "z-1", // Increased z-index for dropzones
                        )}
                        acceptDrop={(draggedId) =>
                          draggedId.startsWith("location-")
                        }
                      >
                        <div
                          className="h-full relative cursor-pointer"
                          onClick={() => handleAddLocationAtDay(index)}
                        >
                          {/* Visual drop zone indicator for all days */}
                          <div
                            className={cn(
                              "absolute inset-0 border-2 border-dashed border-transparent transition-colors",
                              draggingLocation
                                ? "bg-primary/5 opacity-50 z-[50] pointer-events-none"
                                : "hover:border-primary/30",
                              isHovered &&
                                "!border-primary !bg-primary/10 !opacity-100 shadow-inner",
                            )}
                          >
                            {/* Add a subtle visual indicator instead of day numbers */}
                            {isHovered && (
                              <div
                                className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 
                                w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center pointer-events-none"
                              >
                                <Plus className="h-4 w-4 text-primary" />
                              </div>
                            )}
                          </div>

                          {/* Floating date tooltip while dragging */}
                          {draggingLocation !== null && isHovered && (
                            <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-primary text-white rounded-md px-2 py-1 text-xs shadow-lg z-[60] whitespace-nowrap">
                              {format(
                                addDays(rangeStart, index),
                                "MMM d, yyyy",
                              )}
                            </div>
                          )}
                        </div>
                      </Droppable>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Create an interleaved layout of locations and connections,
                framed by the journey's start and finish locations */}
            <div className="relative">
              {startLocationName && (
                <EndpointRow
                  label="Start"
                  name={startLocationName}
                  Icon={Home}
                  dayIndex={padding}
                  daysCount={days.length}
                  dayWidth={dayWidth}
                />
              )}

              {/* First create a combined array of spots */}
              {(() => {
                // Sort locations by order
                const sortedLocations = [...locations].sort(
                  (a, b) => a.order - b.order,
                );

                // Create an array to represent the journey spots in order
                const journeySpots: {
                  type: "location" | "connection";
                  id: number;
                }[] = [];

                // The connection in the gap before each location (gap index
                // `index - 1`) renders just before the location itself
                sortedLocations.forEach((location, index) => {
                  const connection = connections.find(
                    (conn) => conn.order === index - 1,
                  );

                  if (connection) {
                    journeySpots.push({
                      type: "connection",
                      id: connection.id,
                    });
                  }

                  journeySpots.push({
                    type: "location",
                    id: location.id,
                  });
                });

                // The finish-gap connection (last location -> journey finish)
                // renders after the last location
                const finishConnection = connections.find(
                  (conn) => conn.order === sortedLocations.length - 1,
                );
                if (finishConnection) {
                  journeySpots.push({
                    type: "connection",
                    id: finishConnection.id,
                  });
                }

                // Return the elements
                return journeySpots.map((spot) => {
                  if (spot.type === "location") {
                    // Render location
                    const location = locations.find(
                      (loc) => loc.id === spot.id,
                    );
                    if (!location) return null;

                    const locationData = locationsByDay[location.id];
                    if (!locationData) return null;

                    const {
                      start: originalStart,
                      duration,
                      color,
                    } = locationData;

                    // Calculate display start based on whether location starts within journey range
                    let displayStart = originalStart;
                    let displayDuration = duration;

                    // If location starts before journey, adjust start and duration
                    if (displayStart < 0) {
                      displayDuration = Math.max(1, duration + displayStart);
                      displayStart = 0;
                    }

                    // If location extends past journey end, cap the duration
                    const journeyDays = days.length;
                    if (displayStart + displayDuration > journeyDays) {
                      displayDuration = Math.max(1, journeyDays - displayStart);
                    }

                    return (
                      <Draggable
                        key={`location-${location.id}`}
                        id={`location-${location.id}`}
                        data-location-id={location.id}
                        onDragStart={() => handleDragStart(location)}
                        onDragEnd={handleDragEnd}
                      >
                        <div className="flex items-center mt-4 relative group">
                          <div
                            className="flex-1 h-6 relative"
                            style={{
                              display: "grid",
                              gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
                              gridTemplateRows: "1fr",
                              gap: 0,
                            }}
                          >
                            <div
                              id={`location-bar-${location.id}`}
                              style={{
                                gridColumn: `${displayStart + 1} / span ${displayDuration}`,
                                gridRow: 1,
                              }}
                              className={cn(
                                "h-full rounded-lg flex items-center justify-center relative cursor-pointer transition-all bg-accent text-primary hover:bg-primary",
                                location.id === selectedLocationId
                                  ? "ring-2 ring-primary shadow-md"
                                  : "hover:ring-2 hover:ring-primary/50",
                              )}
                              onClick={() => handleLocationClick(location.id)}
                            >
                              {/* Resize handle for start date */}
                              <div
                                className={cn(
                                  "absolute left-0 w-3 h-full cursor-ew-resize opacity-0 hover:opacity-100 group",
                                  resizingLocationId === location.id &&
                                    resizeType === "start"
                                    ? "opacity-100"
                                    : "",
                                )}
                                onMouseDown={(e) =>
                                  handleResizeStart(location.id, "start", e)
                                }
                              >
                                <div className="absolute left-0 w-1 h-full bg-primary rounded-l group-hover:w-1.5 transition-all"></div>
                              </div>

                              {/* Resize handle for end date */}
                              <div
                                className={cn(
                                  "absolute right-0 w-3 h-full cursor-ew-resize opacity-0 hover:opacity-100 group",
                                  resizingLocationId === location.id &&
                                    resizeType === "end"
                                    ? "opacity-100"
                                    : "",
                                )}
                                onMouseDown={(e) =>
                                  handleResizeStart(location.id, "end", e)
                                }
                              >
                                <div className="absolute right-0 w-1 h-full bg-primary rounded-r group-hover:w-1.5 transition-all"></div>
                              </div>
                            </div>

                            {/* Name (and the move arrows) trail the chip */}
                            <RowLabel
                              startCol={displayStart}
                              endCol={displayStart + displayDuration}
                              daysCount={days.length}
                              dayWidth={dayWidth}
                              title={location.title}
                              onClick={() => handleLocationClick(location.id)}
                              className={cn(
                                "cursor-pointer",
                                location.id === selectedLocationId &&
                                  "text-primary",
                              )}
                            >
                              <span className="truncate font-medium hover:underline">
                                {location.title}
                              </span>
                              <div
                                className={cn(
                                  "flex flex-col shrink-0 transition-opacity",
                                  location.id === selectedLocationId
                                    ? "opacity-100"
                                    : "opacity-0 group-hover:opacity-100",
                                )}
                              >
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-3 w-4 p-0"
                                  title="Move location up"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveLocation(location.id, "up");
                                  }}
                                >
                                  <ChevronUp className="h-3 w-3" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-3 w-4 p-0"
                                  title="Move location down"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveLocation(location.id, "down");
                                  }}
                                >
                                  <ChevronDown className="h-3 w-3" />
                                </Button>
                              </div>
                            </RowLabel>
                          </div>
                        </div>
                      </Draggable>
                    );
                  } else if (spot.type === "connection") {
                    // Render connection
                    const connection = connections.find(
                      (conn) => conn.id === spot.id,
                    );
                    if (!connection) return null;

                    const connectionData = connectionsByDay[connection.id];
                    if (!connectionData) return null;

                    const {
                      dayIndex,
                      types,
                      bgColor,
                      fgColor,
                      durationLabel,
                      locationId,
                    } = connectionData;

                    // Skip connections that are outside the journey timeframe
                    if (dayIndex < 0 || dayIndex >= days.length) return null;

                    // The connection arrives at its owning location
                    const toLocation = locations.find(
                      (loc) => loc.id === locationId,
                    );

                    if (!toLocation) return null;

                    return (
                      <div
                        key={`connection-${connection.id}`}
                        className="flex items-center mt-2 mb-2 relative"
                      >
                        <div
                          className="flex-1 h-8 relative"
                          style={{
                            display: "grid",
                            gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
                            gridTemplateRows: "1fr",
                            gap: 0,
                          }}
                        >
                          <div
                            style={{
                              gridColumn: `${dayIndex + 1} / span 1`,
                              gridRow: 1,
                            }}
                            className={cn(
                              "h-8 w-full flex items-center justify-center cursor-pointer relative",
                            )}
                            onClick={() =>
                              onSelectConnection &&
                              onSelectConnection(connection.id)
                            }
                          >
                            <div
                              className={cn(
                                "h-8 min-w-8 px-2 rounded-full flex items-center justify-center gap-1",
                                bgColor,
                                connection.id === selectedConnectionId
                                  ? "ring-2 ring-primary"
                                  : "",
                              )}
                            >
                              {types.length > 0 ? (
                                types.map((type) => {
                                  const StepIcon = getConnectionIcon(type);
                                  return (
                                    <StepIcon
                                      key={type}
                                      className={cn("h-4 w-4", fgColor)}
                                    />
                                  );
                                })
                              ) : (
                                <MoreHorizontal
                                  className={cn("h-4 w-4", fgColor)}
                                />
                              )}
                            </div>
                          </div>

                          {/* "Connection · 5 hrs" trails the chip */}
                          <RowLabel
                            startCol={dayIndex}
                            endCol={dayIndex + 1}
                            daysCount={days.length}
                            dayWidth={dayWidth}
                            className="cursor-pointer"
                            onClick={() =>
                              onSelectConnection &&
                              onSelectConnection(connection.id)
                            }
                          >
                            <span className="truncate">Connection</span>
                            {durationLabel && (
                              <span className="shrink-0 opacity-80">
                                · {durationLabel}
                              </span>
                            )}
                          </RowLabel>
                        </div>
                      </div>
                    );
                  }
                  return null;
                });
              })()}

              {finishLocationName && (
                <EndpointRow
                  label="Finish"
                  name={finishLocationName}
                  Icon={Flag}
                  dayIndex={days.length - 1 - padding}
                  daysCount={days.length}
                  dayWidth={dayWidth}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface RowLabelProps {
  /** Grid columns (0-based, end exclusive) the chip occupies */
  startCol: number;
  endCol: number;
  daysCount: number;
  dayWidth: number;
  className?: string;
  title?: string;
  onClick?: () => void;
  children: React.ReactNode;
}

/**
 * A row's label, sitting right behind its chip (or in front of it when the
 * chip ends too close to the right edge of the grid). Must be a child of
 * the row's relative grid container.
 */
function RowLabel({
  startCol,
  endCol,
  daysCount,
  dayWidth,
  className,
  title,
  onClick,
  children,
}: RowLabelProps) {
  const { placeBefore, style } = rowLabelPosition(
    startCol,
    endCol,
    daysCount,
    dayWidth,
  );
  return (
    <div
      style={style}
      className={cn(
        "absolute inset-y-0 flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground min-w-0",
        placeBefore ? "justify-end" : "justify-start",
        className,
      )}
      title={title}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

interface EndpointRowProps {
  label: "Start" | "Finish";
  name: string;
  Icon: React.ComponentType<{ className?: string }>;
  /** Day column the endpoint sits on (first day for start, last for finish) */
  dayIndex: number;
  daysCount: number;
  dayWidth: number;
}

/**
 * A row for the journey's start or finish location: a chip on the first /
 * last day with "Start: <name>" / "Finish: <name>" trailing it, like the
 * location bars. Purely informational — the endpoints are edited from the
 * spots panel.
 */
function EndpointRow({
  label,
  name,
  Icon,
  dayIndex,
  daysCount,
  dayWidth,
}: EndpointRowProps) {
  return (
    <div className="flex items-center mt-4 relative">
      <div
        className="flex-1 h-6 relative"
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${daysCount}, ${dayWidth}px)`,
          gridTemplateRows: "1fr",
          gap: 0,
        }}
      >
        <div
          style={{
            gridColumn: `${dayIndex + 1} / span 1`,
            gridRow: 1,
          }}
          className="h-full rounded-lg border border-dashed border-primary/60 bg-muted/60 text-primary flex items-center justify-center"
          title={`${label}: ${name}`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
        </div>

        <RowLabel
          startCol={dayIndex}
          endCol={dayIndex + 1}
          daysCount={daysCount}
          dayWidth={dayWidth}
          title={`${label}: ${name}`}
        >
          <span className="shrink-0">{label}:</span>
          <span className="truncate font-medium">{name}</span>
        </RowLabel>
      </div>
    </div>
  );
}
