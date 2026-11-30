import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, differenceInDays, format } from "date-fns";
import { Location, LocationActivity } from "@shared/schema";
import { Bed, Camera, GripVertical, Utensils } from "lucide-react";
import { cn } from "@/lib/utils";
import TimelineHeader from "./timeline/timeline-header";
import { useTimelineDays, rowLabelPosition } from "./timeline/timeline-utils";

// Day columns stretch to fill the container, but never below this width;
// the bars and boxes only carry a small icon, the name and date/time sit
// right behind them
const MIN_DAY_WIDTH = 32;

interface LocationActivitiesTimelineProps {
  location: Location;
  activities: LocationActivity[];
  /** The activity shown in the detail pane, highlighted on the timeline */
  selectedActivityId?: number | null;
  onSelectActivity: (activity: LocationActivity) => void;
  /** Called when an unscheduled activity is dropped on a day of the timeline */
  onDropActivity?: (activity: LocationActivity, date: Date) => void;
}

// Custom MIME type carrying the dragged activity's id
const DRAG_TYPE = "application/x-journey-activity-id";

const categoryIcon = (category: string) => {
  switch (category) {
    case "accommodation":
      return Bed;
    case "food_drinks":
      return Utensils;
    default:
      return Camera;
  }
};

// Bars and pills are tinted by status (matches the status badges in the list
// view); the category is conveyed by its icon only
const STATUS_LEGEND: { value: string; label: string }[] = [
  { value: "planned", label: "Planned" },
  { value: "booked", label: "Booked" },
  { value: "confirmed", label: "Confirmed" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

const statusBarTone = (status: string | null | undefined) => {
  switch (status || "planned") {
    case "completed":
      return "bg-green-100 border-green-300 text-green-800 hover:bg-green-200";
    case "confirmed":
      return "bg-blue-100 border-blue-300 text-blue-800 hover:bg-blue-200";
    case "booked":
      return "bg-yellow-100 border-yellow-300 text-yellow-800 hover:bg-yellow-200";
    case "cancelled":
      return "bg-red-100 border-red-300 text-red-800 hover:bg-red-200";
    default:
      return "bg-gray-100 border-gray-300 text-gray-700 hover:bg-gray-200";
  }
};

const isWholeDayActivity = (activity: LocationActivity) =>
  String(activity.isWholeDay) === "true";

/** "9:00 – 10:00" (falls back to just the start, or start + duration) */
const timeLabel = (activity: LocationActivity) => {
  if (!activity.startTime) return null;
  const start = format(new Date(activity.startTime), "H:mm");
  if (activity.endTime) {
    return `${start} – ${format(new Date(activity.endTime), "H:mm")}`;
  }
  if (activity.durationHours) {
    return `${start} · ${activity.durationHours}h`;
  }
  return start;
};

/**
 * Timeline view of a location's activities, reusing the left-to-right
 * day grid of the journey timeline: whole-day activities (e.g.
 * accommodations) as bars spanning their dates on top, timed activities
 * underneath as a box on their day with the time as info.
 */
export default function LocationActivitiesTimeline({
  location,
  activities,
  selectedActivityId = null,
  onSelectActivity,
  onDropActivity,
}: LocationActivitiesTimelineProps) {
  const isSelected = (activity: LocationActivity) =>
    selectedActivityId === activity.id;
  const selectedRing = "ring-2 ring-primary ring-offset-1";
  // The location's dates plus a few padding days on either side; all day
  // indices are relative to `rangeStart`, the first padding day
  const { rangeStart, days, padding, isPadding } = useTimelineDays(
    location.startDate,
    location.endDate,
  );

  // Stretch the day columns to fill the container's width; fall back to
  // the minimum (with horizontal scroll) when the date range doesn't fit
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const dayWidth = Math.max(
    MIN_DAY_WIDTH,
    Math.floor(containerWidth / days.length),
  );

  // When the timeline overflows, start scrolled to the location's first day
  // so the padding is reachable by scrolling left, not shown up front
  const initialScrollDone = useRef(false);
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || initialScrollDone.current) return;
    if (el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = padding * dayWidth;
    initialScrollDone.current = true;
  }, [dayWidth, padding]);

  const gridStyle = {
    display: "grid",
    gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
    gap: 0,
  } as const;

  const { wholeDayRows, timedRows, unscheduled } = useMemo(() => {
    const wholeDayRows: {
      activity: LocationActivity;
      start: number;
      duration: number;
    }[] = [];
    const timedRows: { activity: LocationActivity; day: number }[] = [];
    const unscheduled: LocationActivity[] = [];

    for (const activity of activities) {
      if (!activity.activityDate) {
        unscheduled.push(activity);
        continue;
      }
      const start = differenceInDays(
        new Date(activity.activityDate),
        rangeStart,
      );

      if (isWholeDayActivity(activity)) {
        let duration =
          activity.durationDays ??
          (activity.endTime
            ? differenceInDays(
                new Date(activity.endTime),
                new Date(activity.activityDate),
              ) + 1
            : 1);
        duration = Math.max(1, duration);

        // Clamp the bar to the location's date range
        let displayStart = start;
        let displayDuration = duration;
        if (displayStart < 0) {
          displayDuration += displayStart;
          displayStart = 0;
        }
        if (displayStart + displayDuration > days.length) {
          displayDuration = days.length - displayStart;
        }
        if (displayDuration <= 0 || displayStart >= days.length) {
          unscheduled.push(activity);
          continue;
        }
        wholeDayRows.push({
          activity,
          start: displayStart,
          duration: displayDuration,
        });
      } else {
        if (start < 0 || start >= days.length) {
          unscheduled.push(activity);
          continue;
        }
        timedRows.push({ activity, day: start });
      }
    }

    wholeDayRows.sort((a, b) => a.start - b.start || b.duration - a.duration);
    timedRows.sort(
      (a, b) =>
        a.day - b.day ||
        new Date(a.activity.startTime ?? 0).getTime() -
          new Date(b.activity.startTime ?? 0).getTime(),
    );

    return { wholeDayRows, timedRows, unscheduled };
  }, [activities, rangeStart, days.length]);

  /** "Sep 2 – Sep 5" for multi-day, "Sep 2" for a single day */
  const wholeDayDateLabel = (activity: LocationActivity) => {
    if (!activity.activityDate) return null;
    const start = new Date(activity.activityDate);
    const duration = Math.max(
      1,
      activity.durationDays ??
        (activity.endTime
          ? differenceInDays(new Date(activity.endTime), start) + 1
          : 1),
    );
    if (duration === 1) return format(start, "MMM d");
    return `${format(start, "MMM d")} – ${format(addDays(start, duration - 1), "MMM d")}`;
  };

  // --- Drag & drop of unscheduled activities onto a day column ---
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const dropZoneRef = useRef<HTMLDivElement>(null);
  const canDrop = !!onDropActivity;

  /** Day index under the pointer, or null when outside the day columns */
  const dayAtPointer = (clientX: number) => {
    const zone = dropZoneRef.current;
    if (!zone) return null;
    const x = clientX - zone.getBoundingClientRect().left;
    if (x < 0) return null;
    const day = Math.floor(x / dayWidth);
    return day >= 0 && day < days.length ? day : null;
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLElement>,
    activity: LocationActivity,
  ) => {
    e.dataTransfer.setData(DRAG_TYPE, String(activity.id));
    e.dataTransfer.effectAllowed = "move";
    // Defer: a synchronous re-render during dragstart makes Chrome cancel
    // the drag before it begins
    const id = activity.id;
    window.setTimeout(() => setDraggingId(id), 0);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setHoverDay(null);
  };

  const isActivityDrag = (e: React.DragEvent) =>
    draggingId !== null || Array.from(e.dataTransfer.types).includes(DRAG_TYPE);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canDrop || !isActivityDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    const day = dayAtPointer(e.clientX);
    if (day !== hoverDay) setHoverDay(day);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    // dragleave also fires when moving between children; only clear the
    // highlight when the pointer has really left the zone
    const rect = e.currentTarget.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!inside) setHoverDay(null);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canDrop) return;
    const id = Number(e.dataTransfer.getData(DRAG_TYPE)) || draggingId || 0;
    const day = dayAtPointer(e.clientX);
    setHoverDay(null);
    setDraggingId(null);
    if (!id || day === null) return;
    e.preventDefault();
    const activity = activities.find((a) => a.id === id);
    if (activity) onDropActivity?.(activity, days[day]);
  };

  /**
   * Name and date/time of an activity, sitting right behind its pill (or in
   * front of it when the pill ends too close to the right edge of the grid)
   */
  const renderPillLabel = (
    activity: LocationActivity,
    startCol: number,
    endCol: number,
    subLabel?: string | null,
  ) => {
    const { placeBefore, style } = rowLabelPosition(
      startCol,
      endCol,
      days.length,
      dayWidth,
    );
    return (
      <button
        type="button"
        style={style}
        className={cn(
          "absolute inset-y-0 flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground cursor-pointer min-w-0",
          placeBefore ? "justify-end" : "justify-start",
          isSelected(activity) && "text-primary",
        )}
        title={`${activity.title}${subLabel ? ` (${subLabel})` : ""}`}
        onClick={() => onSelectActivity(activity)}
      >
        <span className="truncate font-medium">{activity.title}</span>
        {subLabel && <span className="shrink-0 opacity-80">· {subLabel}</span>}
      </button>
    );
  };

  return (
    <div className="mt-6 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
      <div className="overflow-x-auto pb-2" ref={scrollContainerRef}>
        <div
          ref={dropZoneRef}
          className={cn(
            "relative min-w-max rounded-lg transition-shadow",
            draggingId !== null && canDrop && "ring-2 ring-sky-300",
          )}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {/* Frame around the hovered date column (header + rows) */}
          {hoverDay !== null && (
            <div
              className="pointer-events-none absolute inset-y-0 z-10 rounded-md border-2 border-sky-500 bg-sky-200/40 shadow-[0_0_0_2px_rgba(255,255,255,0.8)]"
              style={{
                left: hoverDay * dayWidth,
                width: dayWidth,
              }}
              aria-hidden
            />
          )}
          <TimelineHeader
            days={days}
            dayWidth={dayWidth}
            gutterClassName={null}
            highlightIndex={hoverDay}
            isPadding={isPadding}
          />

          <div className="relative">
            {/* Day-column background grid */}
            <div className="absolute inset-0 flex">
              <div className="flex-1" style={gridStyle}>
                {days.map((day, i) => (
                  <div
                    key={i}
                    className={cn(
                      "border-r border-gray-200 h-full transition-colors",
                      [0, 6].includes(day.getDay()) && "bg-gray-50/50",
                      isPadding(i) && "bg-slate-100/70",
                      hoverDay === i && "bg-sky-50",
                    )}
                  />
                ))}
              </div>
            </div>

            {/* Whole-day activities on top: bars spanning their dates */}
            <div className="relative pb-2">
              {wholeDayRows.map(({ activity, start, duration }) => {
                const Icon = categoryIcon(activity.category);
                return (
                  <div
                    key={`whole-day-${activity.id}`}
                    className="flex items-center mt-2"
                  >
                    <div className="flex-1 h-8 relative" style={gridStyle}>
                      <button
                        type="button"
                        style={{
                          gridColumn: `${start + 1} / span ${duration}`,
                          gridRow: 1,
                        }}
                        className={cn(
                          "h-full rounded-lg border flex items-center justify-center overflow-hidden cursor-pointer transition-colors",
                          statusBarTone(activity.status),
                          isSelected(activity) && selectedRing,
                        )}
                        onClick={() => onSelectActivity(activity)}
                        title={activity.title}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                      </button>
                      {renderPillLabel(
                        activity,
                        start,
                        start + duration,
                        wholeDayDateLabel(activity),
                      )}
                    </div>
                  </div>
                );
              })}
              {wholeDayRows.length === 0 && (
                <div className="flex items-center mt-2">
                  <p className="pl-2 py-1 text-xs text-muted-foreground">
                    No whole-day activities in this date range
                  </p>
                </div>
              )}
            </div>

            {/* Timed activities underneath: a box on their day, time as info */}
            <div className="relative border-t border-dashed border-gray-300 pb-2">
              {timedRows.map(({ activity, day }) => {
                const time = timeLabel(activity);
                const Icon = categoryIcon(activity.category);
                return (
                  <div
                    key={`timed-${activity.id}`}
                    className="flex items-center mt-2"
                  >
                    <div className="flex-1 h-8 relative" style={gridStyle}>
                      <button
                        type="button"
                        style={{
                          gridColumn: `${day + 1} / span 1`,
                          gridRow: 1,
                        }}
                        className={cn(
                          "h-full rounded-lg border flex items-center justify-center overflow-hidden cursor-pointer transition-colors",
                          statusBarTone(activity.status),
                          isSelected(activity) && selectedRing,
                        )}
                        onClick={() => onSelectActivity(activity)}
                        title={`${activity.title}${time ? ` (${time})` : ""}`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                      </button>
                      {renderPillLabel(
                        activity,
                        day,
                        day + 1,
                        `${format(days[day], "MMM d")}${time ? ` · ${time}` : ""}`,
                      )}
                    </div>
                  </div>
                );
              })}
              {timedRows.length === 0 && (
                <div className="flex items-center mt-2">
                  <p className="pl-2 py-1 text-xs text-muted-foreground">
                    No timed activities in this date range
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Legend: which status maps to which bar colour */}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="font-medium">Status:</span>
        {STATUS_LEGEND.map(({ value, label }) => (
          <span key={value} className="inline-flex items-center gap-1.5">
            <span
              className={cn("h-3 w-5 rounded border", statusBarTone(value))}
            />
            {label}
          </span>
        ))}
      </div>

      {/* Activities without a usable date on the timeline */}
      {unscheduled.length > 0 && (
        <div className="mt-3 border-t border-gray-200 pt-3">
          <p
            className={cn(
              "text-xs font-medium mb-2",
              hoverDay !== null ? "text-sky-700" : "text-muted-foreground",
            )}
            aria-live="polite"
          >
            {hoverDay !== null
              ? `Drop to set the date to ${format(days[hoverDay], "EEE, MMM d")}`
              : draggingId !== null
                ? "Drag over a day column to pick the date"
                : `Not on the timeline (no date, or outside its dates)${
                    canDrop ? " · drag onto a day to schedule" : ""
                  }`}
          </p>
          <div className="flex flex-wrap gap-2">
            {unscheduled.map((activity) => {
              const Icon = categoryIcon(activity.category);
              return (
                <button
                  key={`unscheduled-${activity.id}`}
                  type="button"
                  draggable={canDrop}
                  onDragStart={(e) => handleDragStart(e, activity)}
                  onDragEnd={handleDragEnd}
                  onClick={() => onSelectActivity(activity)}
                  title={
                    canDrop
                      ? "Drag onto a day to set its date, or click to view"
                      : undefined
                  }
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors",
                    canDrop && "cursor-grab active:cursor-grabbing",
                    draggingId === activity.id && "opacity-50",
                    statusBarTone(activity.status),
                    isSelected(activity) && selectedRing,
                  )}
                >
                  {canDrop && (
                    <GripVertical className="h-3 w-3 opacity-50 -ml-1" />
                  )}
                  <Icon className="h-3 w-3" />
                  {activity.title}
                  {activity.activityDate && (
                    <span className="opacity-70">
                      {format(new Date(activity.activityDate), "MMM d")}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
