import { useMemo } from "react";
import { format } from "date-fns";

interface TimelineHeaderProps {
  days: Date[];
  dayWidth: number;
  /**
   * Width class of the left label gutter; must match the rows below the
   * header. Pass null for a timeline without a gutter.
   */
  gutterClassName?: string | null;
  /** Index of the day to highlight (e.g. the drop target while dragging) */
  highlightIndex?: number | null;
  /** Whether the day at an index is padding outside the actual date range */
  isPadding?: (index: number) => boolean;
}

export default function TimelineHeader({
  days,
  dayWidth,
  gutterClassName = "w-24",
  highlightIndex = null,
  isPadding = () => false,
}: TimelineHeaderProps) {
  // Group days by month
  const monthGroups = useMemo(() => {
    return days.reduce(
      (acc, day, index) => {
        const monthKey = format(day, "yyyy-MM");
        if (!acc[monthKey]) {
          acc[monthKey] = {
            month: format(day, "MMMM yyyy"),
            startIndex: index,
            days: [],
          };
        }
        acc[monthKey].days.push({
          day,
          index,
        });
        return acc;
      },
      {} as Record<
        string,
        {
          month: string;
          startIndex: number;
          days: { day: Date; index: number }[];
        }
      >,
    );
  }, [days]);

  // Convert month groups to array sorted by date
  const monthsArray = useMemo(() => {
    return Object.values(monthGroups).sort(
      (a, b) => a.days[0].day.getTime() - b.days[0].day.getTime(),
    );
  }, [monthGroups]);

  return (
    <>
      {/* Month headers */}
      <div className="flex border-b border-gray-200 mb-1">
        {gutterClassName && (
          <div className={`${gutterClassName} flex-shrink-0`}></div>
        )}
        <div
          className="flex-1"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
            gap: 0,
          }}
        >
          {monthsArray.map((monthGroup) => {
            const monthSpan = monthGroup.days.length;
            const startCol = monthGroup.startIndex + 1;
            return (
              <div
                key={monthGroup.month}
                className="bg-gray-50 text-center font-semibold py-1 border-r border-gray-200"
                style={{
                  gridColumn: `${startCol} / span ${monthSpan}`,
                }}
              >
                {monthGroup.month}
              </div>
            );
          })}
        </div>
      </div>

      {/* Days header */}
      <div className="flex border-b border-gray-200 pb-1 mb-2">
        {gutterClassName && (
          <div
            className={`${gutterClassName} flex-shrink-0 border-r border-gray-200`}
          ></div>
        )}
        <div
          className="flex-1"
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${days.length}, ${dayWidth}px)`,
            gap: 0,
          }}
        >
          {days.map((day, i) => (
            <div
              key={i}
              className={cn(
                "text-center text-xs py-1 border-r border-gray-200 transition-colors",
                day.getDay() === 0 || day.getDay() === 6 ? "bg-gray-50" : "",
                isPadding(i) ? "text-gray-400 opacity-70" : "",
                highlightIndex === i
                  ? "bg-sky-200 text-sky-900 font-semibold rounded-t"
                  : "",
              )}
              style={{ width: `${dayWidth}px` }}
              id={`day-header-${i}`}
            >
              <div className="font-medium">{format(day, "d")}</div>
              <div className="text-gray-500">{format(day, "E")}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}
