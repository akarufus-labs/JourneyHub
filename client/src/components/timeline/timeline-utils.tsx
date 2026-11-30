import { useEffect, useMemo, useState } from "react";
import { addDays, differenceInDays } from "date-fns";
import { Location, ConnectionWithStops, TransportType } from "@shared/schema";
import { summarizeConnection } from "@/lib/connection-utils";
import { Car, Train, Plane, Ship, Bus, MoreHorizontal } from "lucide-react";

// Helper function to get a color for a location
export function getLocationColor(locationId: number): string {
  const colors = [
    "bg-primary/20 border-primary text-primary",
    "bg-accent/20 border-accent text-accent",
    "bg-secondary/20 border-secondary text-secondary",
    "bg-indigo-500/20 border-indigo-500 text-indigo-500",
    "bg-purple-500/20 border-purple-500 text-purple-500",
  ];

  return colors[locationId % colors.length];
}

// Map locations to their day positions
export function useLocationsByDay(locations: Location[], startDate: Date) {
  return useMemo(() => {
    return locations.reduce(
      (acc, location) => {
        const locationStartDate = new Date(location.startDate);
        const locationEndDate = new Date(location.endDate);
        const journeyStartDate = new Date(startDate);

        // Calculate position relative to journey start
        // If location starts outside journey range (before or after), adjust accordingly
        const start = differenceInDays(locationStartDate, journeyStartDate);

        // Calculate duration including both start and end date
        const duration =
          differenceInDays(locationEndDate, locationStartDate) + 1;

        return {
          ...acc,
          [location.id]: {
            start,
            duration,
            color: getLocationColor(location.id),
            startDate: locationStartDate,
            endDate: locationEndDate,
          },
        };
      },
      {} as Record<
        number,
        {
          start: number;
          duration: number;
          color: string;
          startDate: Date;
          endDate: Date;
        }
      >,
    );
  }, [locations, startDate]);
}

// Generate days of the journey
export function useJourneyDays(startDate: Date, endDate: Date) {
  return useMemo(() => {
    const dayCount =
      differenceInDays(new Date(endDate), new Date(startDate)) + 1;
    return Array.from({ length: dayCount }, (_, i) =>
      addDays(new Date(startDate), i),
    );
  }, [startDate, endDate]);
}

// Days shown before the first and after the last day of a timeline, so the
// items get some visual space and the labels room to breathe
export const TIMELINE_PADDING_DAYS = 3;

/**
 * The days a timeline renders: the actual date range plus a few padding
 * days on either side. Day indices are relative to `rangeStart` (the first
 * padding day), so the first real day is at index `padding`.
 */
export function useTimelineDays(
  startDate: Date | string,
  endDate: Date | string,
  padding: number = TIMELINE_PADDING_DAYS,
) {
  const startTime = new Date(startDate).getTime();
  const endTime = new Date(endDate).getTime();
  return useMemo(() => {
    const rangeStart = addDays(new Date(startTime), -padding);
    const rangeEnd = addDays(new Date(endTime), padding);
    const dayCount = differenceInDays(rangeEnd, rangeStart) + 1;
    const days = Array.from({ length: dayCount }, (_, i) =>
      addDays(rangeStart, i),
    );
    const isPadding = (index: number) =>
      index < padding || index >= dayCount - padding;
    return { rangeStart, days, padding, isPadding };
  }, [startTime, endTime, padding]);
}

// Space (px) a row label needs; when a chip ends closer than this to the
// right edge of the grid, the label is placed in front of the chip instead
export const LABEL_WIDTH = 160;
// Gap (px) between a chip and its label
export const LABEL_GAP = 8;

/**
 * Position of a row's label: absolutely placed right behind its chip, or in
 * front of it when the chip ends too close to the right edge of the grid.
 * Both cases are anchored on the grid's left edge, since the grid container
 * may be a little wider than its day columns.
 */
export function rowLabelPosition(
  startCol: number,
  endCol: number,
  daysCount: number,
  dayWidth: number,
) {
  const roomAfter = (daysCount - endCol) * dayWidth;
  const roomBefore = startCol * dayWidth;
  const placeBefore = roomAfter < LABEL_WIDTH && roomBefore > roomAfter;
  const style: React.CSSProperties = placeBefore
    ? { left: 0, width: Math.max(0, roomBefore - LABEL_GAP) }
    : {
        left: endCol * dayWidth + LABEL_GAP,
        maxWidth: Math.max(roomAfter - LABEL_GAP, LABEL_WIDTH),
      };
  return { placeBefore, style };
}

// Width (px) of the label gutter to the left of the day columns
export const TIMELINE_GUTTER_WIDTH = 96;
// Day columns never get narrower than this; the timeline scrolls instead
export const MIN_DAY_WIDTH = 32;

/**
 * Day-column width in pixels: the columns stretch to fill the scroll
 * container (minus the label gutter), falling back to the minimum width
 * (with horizontal scroll) when the journey's days don't fit.
 */
export function useDayWidth(
  timelineRef: React.RefObject<HTMLDivElement>,
  daysCount: number,
  gutterWidth: number = TIMELINE_GUTTER_WIDTH,
) {
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = timelineRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [timelineRef]);

  return useMemo(() => {
    if (daysCount <= 0) return MIN_DAY_WIDTH;
    return Math.max(
      MIN_DAY_WIDTH,
      Math.floor((containerWidth - gutterWidth) / daysCount),
    );
  }, [containerWidth, daysCount, gutterWidth]);
}

// Get connection icon component based on type
export function getConnectionIcon(connectionType: string) {
  switch (connectionType) {
    case "car":
      return Car;
    case "train":
      return Train;
    case "plane":
      return Plane;
    case "ferry":
      return Ship;
    case "bus":
      return Bus;
    default:
      return MoreHorizontal;
  }
}

// Get connection background color
export function getConnectionBackgroundColor(connectionType: string): string {
  switch (connectionType) {
    case "car":
      return "bg-blue-100";
    case "train":
      return "bg-green-100";
    case "plane":
      return "bg-purple-100";
    case "ferry":
      return "bg-cyan-100";
    default:
      return "bg-amber-100";
  }
}

// Get connection foreground color
export function getConnectionForegroundColor(connectionType: string): string {
  switch (connectionType) {
    case "car":
      return "text-blue-600";
    case "train":
      return "text-green-600";
    case "plane":
      return "text-purple-600";
    case "ferry":
      return "text-cyan-600";
    default:
      return "text-amber-600";
  }
}

export interface ConnectionDayData {
  dayIndex: number;
  /** Distinct transport types across the connection's stops, in stop order */
  types: TransportType[];
  totalHours: number;
  /** e.g. "2 days" or "5 hrs", null when no stop has a duration */
  durationLabel: string | null;
  /** The location this connection arrives at */
  locationId: number;
  IconComponent: React.ComponentType<any>;
  bgColor: string;
  fgColor: string;
}

// Map connections to their timeline position. A connection sits in the gap
// between two adjacent locations (its `order` is the gap index), so it is
// anchored on the departure day: the origin location's end date. The start
// gap (-1) has no origin location and anchors on the first location's start
// date; the finish gap (L-1) has no destination and anchors on the last
// location's end date.
export function useConnectionsByDay(
  connections: ConnectionWithStops[],
  locations: Location[],
  journeyStartDate: Date,
) {
  return useMemo(() => {
    const sortedLocations = [...locations].sort((a, b) => a.order - b.order);

    return connections.reduce(
      (acc, connection) => {
        const fromLocation =
          connection.order >= 0 ? sortedLocations[connection.order] : null;
        const toLocation = sortedLocations[connection.order + 1] ?? null;
        // Skip connections whose gap doesn't resolve to at least one location
        if (connection.order >= 0 && !fromLocation) return acc;
        if (!fromLocation && !toLocation) return acc;

        const anchorDate = fromLocation
          ? new Date(fromLocation.endDate)
          : new Date(toLocation!.startDate);
        const dayIndex = differenceInDays(
          anchorDate,
          new Date(journeyStartDate),
        );

        const summary = summarizeConnection(connection);
        const primaryType = summary.types[0] || "other";

        acc[connection.id] = {
          dayIndex,
          types: summary.types,
          totalHours: summary.totalHours,
          durationLabel: summary.durationLabel,
          locationId: (toLocation ?? fromLocation)!.id,
          IconComponent: getConnectionIcon(primaryType),
          bgColor: getConnectionBackgroundColor(primaryType),
          fgColor: getConnectionForegroundColor(primaryType),
        };
        return acc;
      },
      {} as Record<number, ConnectionDayData>,
    );
  }, [connections, locations, journeyStartDate]);
}
