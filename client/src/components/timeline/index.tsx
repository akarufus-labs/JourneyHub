import { useState, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { Draggable, Droppable } from "@/components/ui/drag-drop-context";
import { Location, ConnectionWithStops } from "@shared/schema";
import { differenceInDays, addDays, format } from "date-fns";
import { MoreHorizontal } from "lucide-react";

// Import sub-components and utilities
import TimelineHeader from "./timeline-header";
import {
  useJourneyDays,
  useDayWidth,
  useLocationsByDay,
  useConnectionsByDay,
  getConnectionIcon,
} from "./timeline-utils";

interface TimelineProps {
  journeyId: number;
  startDate: Date;
  endDate: Date;
  locations: Location[];
  connections?: ConnectionWithStops[];
  selectedLocationId?: number;
  selectedConnectionId?: number;
  onSelectLocation: (locationId: number) => void;
  onSelectConnection?: (connectionId: number) => void;
}

export default function Timeline({
  journeyId,
  startDate,
  endDate,
  locations,
  connections = [],
  selectedLocationId,
  selectedConnectionId,
  onSelectLocation,
  onSelectConnection,
}: TimelineProps) {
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

  // Generate days and calculate positioning
  const days = useJourneyDays(startDate, endDate);
  const dayWidth = useDayWidth(timelineRef, days.length);
  const locationsByDay = useLocationsByDay(locations, startDate);
  const connectionsByDay = useConnectionsByDay(
    connections,
    locations,
    startDate,
  );

  // Location colors (simulated from the original implementation)
  function getLocationColor(locationId: number): string {
    const colors = [
      "text-blue-500",
      "text-green-500",
      "text-yellow-500",
      "text-purple-500",
      "text-pink-500",
      "text-indigo-500",
    ];
    return colors[locationId % colors.length];
  }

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
    if (!draggingLocation) return;

    if (!draggedId.startsWith("location-")) return;

    const locationId = parseInt(draggedId.replace("location-", ""));
    const location = locations.find((loc) => loc.id === locationId);
    if (!location) return;

    const data = locationsByDay[locationId];
    if (!data) return;

    // Calculate new start date (the day it was dropped on)
    const newStartDate = addDays(new Date(startDate), dayIndex);

    // Keep the same duration
    const duration = differenceInDays(
      new Date(location.endDate),
      new Date(location.startDate),
    );

    // Calculate new end date
    const newEndDate = addDays(newStartDate, duration);

    // Update the location dates
    updateLocationDatesMutation.mutate({
      locationId,
      startDate: newStartDate,
      endDate: newEndDate,
    });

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

    setResizingLocationId(locationId);
    setResizeType(type);
    resizeStartPositionRef.current = event.clientX;
    initialDatesRef.current = {
      startDate: new Date(location.startDate),
      endDate: new Date(location.endDate),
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
        const startDay = differenceInDays(newStartDate, journeyStartDateObj);
        const endDay = differenceInDays(newEndDate, journeyStartDateObj);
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

      const newStartDate = addDays(new Date(startDate), startDayIndex);
      const newEndDate = addDays(newStartDate, duration - 1);

      // Only update if changed
      if (
        newStartDate.getTime() !== location.startDate.getTime() ||
        newEndDate.getTime() !== location.endDate.getTime()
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

  return (
    <div className="bg-white rounded-xl shadow-sm p-5 mb-6 overflow-hidden">
      <h3 className="font-bold text-lg text-neutral-dark mb-4">Timeline</h3>

      <div className="overflow-x-auto pb-4" ref={timelineRef}>
        <div className="min-w-max">
          {/* Timeline header with month and day indicators */}
          <TimelineHeader days={days} dayWidth={dayWidth} />

          {/* Timeline grid with day columns for dropping */}
          <div className="relative min-h-[200px]">
            {/* Timeline grid */}
            <div className="absolute inset-0">
              <div className="flex h-full">
                <div className="w-24 flex-shrink-0 border-r border-gray-200"></div>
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

                    return (
                      <Droppable
                        key={index}
                        id={`day-${index}`}
                        onDrop={(draggedId) => handleDrop(index, draggedId)}
                        onDragEnter={() => {
                          // Always update hover index on drag enter to ensure
                          // continuous highlighting when moving between cells
                          setHoverDayIndex(index);
                        }}
                        // We no longer set hover to null on drag leave, as we want
                        // the highlight to persist until a new cell is entered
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
                        <div className="h-full relative">
                          {/* Visual drop zone indicator for all days when dragging */}
                          {draggingLocation !== null && (
                            <div
                              className={cn(
                                "absolute inset-0 border-2 border-dashed border-transparent transition-colors",
                                "bg-primary/5 opacity-50 z-[50] pointer-events-none", // Increased z-index
                                isHovered &&
                                  "!border-primary !bg-primary/10 !opacity-100 shadow-inner",
                              )}
                            >
                              {/* Day number inside the drop zone */}
                              <div
                                className={cn(
                                  "absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-sm font-bold pointer-events-none",
                                  isHovered
                                    ? "text-primary scale-125 transition-transform"
                                    : "text-gray-500",
                                )}
                              >
                                {index + 1}
                              </div>
                            </div>
                          )}

                          {/* Floating date tooltip while dragging */}
                          {draggingLocation !== null && isHovered && (
                            <div className="absolute -top-8 left-1/2 transform -translate-x-1/2 bg-primary text-white rounded-md px-2 py-1 text-xs shadow-lg z-[60] whitespace-nowrap">
                              {format(
                                addDays(new Date(startDate), index),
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

            {/* Create an interleaved layout of locations and connections */}
            <div className="relative">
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

                    const isSelected = location.id === selectedLocationId;
                    const isResizing = location.id === resizingLocationId;

                    return (
                      <div
                        key={`location-row-${location.id}`}
                        className="flex items-start mb-2 py-2 bg-gray-50/50 min-h-[60px]"
                      >
                        <div className="w-24 pr-2 flex-shrink-0 border-r border-gray-200">
                          <div className="text-sm font-medium text-neutral-dark truncate pl-2">
                            {location.title}
                          </div>
                        </div>
                        <div
                          className="flex-1 relative"
                          style={{
                            display: "grid",
                            gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
                            gap: 0,
                          }}
                        >
                          <div
                            id={`location-bar-${location.id}`}
                            className={cn(
                              "px-1 py-1 cursor-move",
                              isResizing && "opacity-80",
                              // When dragging, lower z-index of all location items so they appear below dropzones
                              draggingLocation !== null ? "z-10" : "z-20",
                            )}
                            style={{
                              gridColumn: `${displayStart + 1} / span ${displayDuration}`,
                            }}
                          >
                            <Draggable
                              id={`location-${location.id}`}
                              onDragStart={() => handleDragStart(location)}
                              onDragEnd={handleDragEnd}
                              className="h-full"
                            >
                              <div
                                className={cn(
                                  `${color || getLocationColor(location.id)} border-l-4 border border-l-current border-opacity-20 rounded-md 
                                  shadow-sm p-2 h-full flex flex-col justify-between relative group`,
                                  isSelected &&
                                    "ring-2 ring-primary ring-opacity-50",
                                  "cursor-grab active:cursor-grabbing hover:brightness-110",
                                  draggingLocation?.id === location.id &&
                                    "shadow-lg scale-95 opacity-70",
                                )}
                                onClick={() => onSelectLocation(location.id)}
                              >
                                {/* Drag handle for better visual indicator */}
                                <div
                                  className="absolute left-1/2 top-0 transform -translate-x-1/2 -translate-y-1/2 
                                              bg-white w-6 h-6 rounded-full flex items-center justify-center 
                                              shadow-sm border border-gray-200 opacity-0 group-hover:opacity-100 z-10"
                                >
                                  <svg
                                    className="w-4 h-4 text-gray-500"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth="2"
                                      d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4"
                                    />
                                  </svg>
                                </div>

                                <div className="flex justify-between text-xs">
                                  <div className="font-semibold truncate pr-2 flex-1">
                                    {location.title}
                                  </div>
                                  <div className="flex-shrink-0 opacity-80">
                                    {displayDuration} day
                                    {displayDuration > 1 ? "s" : ""}
                                  </div>
                                </div>

                                {/* Resize handles */}
                                <div
                                  className="absolute left-0 top-0 bottom-0 w-4 cursor-col-resize hover:bg-primary/10"
                                  onMouseDown={(e) =>
                                    handleResizeStart(location.id, "start", e)
                                  }
                                />
                                <div
                                  className="absolute right-0 top-0 bottom-0 w-4 cursor-col-resize hover:bg-primary/10"
                                  onMouseDown={(e) =>
                                    handleResizeStart(location.id, "end", e)
                                  }
                                />
                              </div>
                            </Draggable>
                          </div>
                        </div>
                      </div>
                    );
                  } else {
                    // Connection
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
                    } = connectionData;
                    const isSelected = connection.id === selectedConnectionId;

                    // Check if the day index is within the journey range
                    if (dayIndex < 0 || dayIndex >= days.length) return null;

                    return (
                      <div
                        key={`connection-row-${connection.id}`}
                        className="flex items-start mb-2 py-1"
                      >
                        <div className="w-24 pr-2 flex-shrink-0 border-r border-gray-200">
                          <div className="text-sm font-medium text-neutral-dark truncate pl-2 uppercase text-xs opacity-70"></div>
                        </div>
                        <div
                          className="flex-1 relative"
                          style={{
                            display: "grid",
                            gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
                            gap: 0,
                          }}
                        >
                          <div
                            className={cn(
                              "relative z-10 flex items-center justify-center",
                              isSelected &&
                                "ring-2 ring-primary ring-opacity-50 rounded-full",
                            )}
                            style={{
                              gridColumn: `${dayIndex + 1}`,
                            }}
                            onClick={() => onSelectConnection?.(connection.id)}
                          >
                            <div className="flex flex-col items-center">
                              <div
                                className={cn(
                                  "p-2 rounded-full flex items-center justify-center gap-1",
                                  bgColor,
                                )}
                              >
                                {types.length > 0 ? (
                                  types.map((type) => {
                                    const StepIcon = getConnectionIcon(type);
                                    return (
                                      <StepIcon
                                        key={type}
                                        className={cn("h-5 w-5", fgColor)}
                                      />
                                    );
                                  })
                                ) : (
                                  <MoreHorizontal
                                    className={cn("h-5 w-5", fgColor)}
                                  />
                                )}
                              </div>
                              {durationLabel && (
                                <span className="text-xs mt-1 opacity-80">
                                  {durationLabel}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }
                });
              })()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
