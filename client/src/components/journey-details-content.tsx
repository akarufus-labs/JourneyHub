import { useMemo } from "react";
import { differenceInDays, format, isAfter, isBefore } from "date-fns";
import {
  BedDouble,
  Calendar,
  Clock,
  DollarSign,
  FileText,
  MapPin,
  Route,
} from "lucide-react";
import {
  Journey,
  Location,
  ConnectionWithStops,
  LocationActivity,
} from "@shared/schema";
import {
  useJourneyStatistics,
  formatCost,
  formatDuration,
  getConnectionTypeIcon,
  getFormattedConnectionType,
} from "@/hooks/use-journey-statistics";
import JourneyHeader from "@/components/journey-header";

const CATEGORY_LABELS: Record<string, string> = {
  accommodation: "Accommodation",
  activity: "Activities",
  food_drinks: "Food & Drinks",
};

const LOCATION_STATUS_LABELS: Record<string, string> = {
  planned: "planned",
  booked: "booked",
  visited: "visited",
};

const ACTIVITY_STATUS_LABELS: Record<string, string> = {
  planned: "planned",
  booked: "booked",
  confirmed: "confirmed",
  completed: "completed",
  cancelled: "cancelled",
};

interface JourneyDetailsContentProps {
  journey: Journey;
  locations?: Location[];
}

/** Whole days between two dates, never negative. */
const nightsBetween = (from: Date | string, to: Date | string) =>
  Math.max(0, differenceInDays(new Date(to), new Date(from)));

/** Counts entries per status, in a stable label order. */
const countByStatus = (
  items: { status: string }[],
  labels: Record<string, string>,
) =>
  Object.keys(labels)
    .map((status) => ({
      status,
      label: labels[status],
      count: items.filter((item) => item.status === status).length,
    }))
    .filter((entry) => entry.count > 0);

/**
 * Main-area content for the "Details" view: the journey header, the
 * description and a two-column summary of days, spots, transportation and
 * expenses, with quick edit access.
 */
export default function JourneyDetailsContent({
  journey,
  locations,
}: JourneyDetailsContentProps) {
  const { statistics, connections, allActivities } = useJourneyStatistics(
    journey.id,
    locations,
  );

  const start = new Date(journey.startDate);
  const end = new Date(journey.endDate);
  const dayCount = differenceInDays(end, start) + 1;

  // Where the journey stands today, relative to its dates
  const today = new Date();
  const timing = useMemo(() => {
    if (isBefore(today, start)) {
      const days = differenceInDays(start, today);
      return days === 0
        ? "Starts today"
        : `Starts in ${days} ${days === 1 ? "day" : "days"}`;
    }
    if (isAfter(today, end)) {
      const days = differenceInDays(today, end);
      return days === 0
        ? "Ends today"
        : `Ended ${days} ${days === 1 ? "day" : "days"} ago`;
    }
    return `Day ${differenceInDays(today, start) + 1} of ${dayCount}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journey.startDate, journey.endDate, dayCount]);

  // Spots in travel order, each with its length of stay
  const sortedLocations = useMemo(
    () =>
      [...(locations || [])]
        .sort((a, b) => a.order - b.order)
        .map((location) => ({
          ...location,
          nights: nightsBetween(location.startDate, location.endDate),
        })),
    [locations],
  );
  const totalNights = sortedLocations.reduce((sum, l) => sum + l.nights, 0);
  const longestStay = sortedLocations.reduce<
    (typeof sortedLocations)[number] | null
  >((best, l) => (!best || l.nights > best.nights ? l : best), null);
  const locationStatuses = countByStatus(
    sortedLocations,
    LOCATION_STATUS_LABELS,
  );

  // Days of the journey that no spot covers yet
  const unplannedDays = useMemo(() => {
    if (sortedLocations.length === 0) return dayCount;
    let covered = 0;
    for (let i = 0; i < dayCount; i++) {
      const day = new Date(start);
      day.setDate(day.getDate() + i);
      const isCovered = sortedLocations.some(
        (l) =>
          !isBefore(day, new Date(l.startDate)) &&
          !isAfter(day, new Date(l.endDate)),
      );
      if (isCovered) covered++;
    }
    return dayCount - covered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sortedLocations, dayCount, journey.startDate]);

  // Transportation: gaps between spots, and how many have a connection
  const gapCount = Math.max(0, sortedLocations.length - 1);
  const plannedGaps = connections.length;
  const legCount = connections.reduce(
    (sum: number, c: ConnectionWithStops) => sum + (c.stops?.length || 0),
    0,
  );
  const connectionTypes = Object.entries(statistics.connectionTypes || {}).sort(
    ([, a], [, b]) => b.duration - a.duration,
  );
  const travelDays = statistics.totalConnectionDuration / 24;

  // Expenses, broken down by category with their share of the total
  const activityCategories = Object.entries(
    statistics.activityCategories || {},
  ).filter(([, value]) => value.count > 0);
  const costPerDay =
    dayCount > 0 ? statistics.totalActivityCost / dayCount : 0;
  const activityStatuses = countByStatus(
    allActivities as LocationActivity[],
    ACTIVITY_STATUS_LABELS,
  );

  const tile =
    "rounded-2xl bg-white px-5 py-5 shadow-sm ring-1 ring-black/5 flex flex-col";
  const label =
    "text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5";
  const chip =
    "inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700";

  return (
    <div className="space-y-8">
      <JourneyHeader journey={journey} />

      {/* Description */}
      {journey.description && (
        <section className="rounded-3xl bg-white/50 border border-white/70 p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            <h3 className="text-2xl font-bold font-heading text-slate-900">
              About this journey
            </h3>
          </div>
          <p className="mt-4 text-slate-700 leading-relaxed whitespace-pre-line max-w-3xl">
            {journey.description}
          </p>
        </section>
      )}

      {/* Summary */}
      <section className="rounded-3xl bg-white/50 border border-white/70 p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <Route className="h-5 w-5 text-primary" />
          <h3 className="text-2xl font-bold font-heading text-slate-900">
            Journey summary
          </h3>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Days */}
          <div className={tile}>
            <p className={label}>
              <Calendar className="h-3.5 w-3.5 text-primary" /> Days
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="text-4xl font-bold text-slate-900">{dayCount}</p>
              <p className="text-sm font-medium text-slate-600">{timing}</p>
            </div>
            <p className="text-sm text-slate-500">
              {format(start, "EEE, MMM d")} – {format(end, "EEE, MMM d, yyyy")}
            </p>

            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Nights at spots</dt>
                <dd className="font-semibold text-slate-900">
                  {totalNights}{" "}
                  <span className="font-normal text-slate-500">
                    of {Math.max(0, dayCount - 1)}
                  </span>
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Days without a spot</dt>
                <dd className="font-semibold text-slate-900">
                  {unplannedDays}
                </dd>
              </div>
            </dl>
            {unplannedDays > 0 && sortedLocations.length > 0 && (
              <p className="mt-3 text-xs text-slate-500">
                {unplannedDays === 1 ? "One day is" : `${unplannedDays} days are`}{" "}
                not covered by any spot yet. Add spots on the timeline to fill
                the gaps.
              </p>
            )}
          </div>

          {/* Locations */}
          <div className={tile}>
            <p className={label}>
              <MapPin className="h-3.5 w-3.5 text-primary" /> Spots
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="text-4xl font-bold text-slate-900">
                {statistics.locationCount}
              </p>
              {longestStay && longestStay.nights > 0 && (
                <p className="text-sm font-medium text-slate-600 truncate">
                  Longest stay: {longestStay.title} ·{" "}
                  {longestStay.nights}{" "}
                  {longestStay.nights === 1 ? "night" : "nights"}
                </p>
              )}
            </div>
            <p className="text-sm text-slate-500">
              {statistics.locationCount === 1 ? "spot" : "spots"} along the way
            </p>

            {locationStatuses.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {locationStatuses.map((entry) => (
                  <span key={entry.status} className={chip}>
                    {entry.count} {entry.label}
                  </span>
                ))}
              </div>
            )}

            {sortedLocations.length > 0 ? (
              <ol className="mt-4 space-y-1.5 text-sm">
                {sortedLocations.map((location, index) => (
                  <li
                    key={location.id}
                    className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-1.5"
                  >
                    <span className="h-5 w-5 shrink-0 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-900">
                      {location.title}
                    </span>
                    <span className="shrink-0 text-xs text-slate-500">
                      {format(new Date(location.startDate), "MMM d")}
                      {location.nights > 0 && (
                        <>
                          {" "}
                          · {location.nights}{" "}
                          {location.nights === 1 ? "night" : "nights"}
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                No spots yet. Add the places you want to stay from the list on
                the left.
              </p>
            )}
          </div>

          {/* Transportation */}
          <div className={tile}>
            <p className={label}>
              <Clock className="h-3.5 w-3.5 text-primary" /> Transportation
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="text-4xl font-bold text-slate-900">
                {formatDuration(statistics.totalConnectionDuration)}
              </p>
              <p className="text-sm font-medium text-slate-600">
                {plannedGaps} of {gapCount}{" "}
                {gapCount === 1 ? "connection" : "connections"} planned
              </p>
            </div>
            <p className="text-sm text-slate-500">
              total travel time
              {legCount > 0 && (
                <>
                  {" "}
                  across {legCount} {legCount === 1 ? "leg" : "legs"}
                </>
              )}
              {travelDays >= 0.5 && (
                <> · about {travelDays.toFixed(1)} days on the move</>
              )}
            </p>

            {connectionTypes.length > 0 ? (
              <ul className="mt-4 space-y-2 text-sm">
                {connectionTypes.map(([type, value]) => {
                  const share =
                    statistics.totalConnectionDuration > 0
                      ? (value.duration / statistics.totalConnectionDuration) *
                        100
                      : 0;
                  return (
                    <li key={type}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-700">
                          {getConnectionTypeIcon(type)}{" "}
                          {getFormattedConnectionType(type)}
                          <span className="text-slate-400">
                            {" "}
                            · {value.count} {value.count === 1 ? "leg" : "legs"}
                          </span>
                        </span>
                        <span className="font-medium text-slate-900">
                          {formatDuration(value.duration)}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary/70"
                          style={{ width: `${Math.max(share, 2)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                {gapCount > 0
                  ? "No connections planned yet. Open the timeline to add how you get from spot to spot."
                  : "Add a second spot to start planning connections."}
              </p>
            )}
            {gapCount > plannedGaps && connectionTypes.length > 0 && (
              <p className="mt-3 text-xs text-slate-500">
                {gapCount - plannedGaps}{" "}
                {gapCount - plannedGaps === 1
                  ? "connection is"
                  : "connections are"}{" "}
                still missing.
              </p>
            )}
          </div>

          {/* Expenses */}
          <div className={tile}>
            <p className={label}>
              <DollarSign className="h-3.5 w-3.5 text-primary" /> Expenses
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <p className="text-4xl font-bold text-slate-900">
                {formatCost(
                  statistics.totalActivityCost,
                  statistics.primaryCurrency,
                )}
              </p>
              {statistics.totalActivityCost > 0 && (
                <p className="text-sm font-medium text-slate-600">
                  ≈ {formatCost(costPerDay, statistics.primaryCurrency)} per day
                </p>
              )}
            </div>
            <p className="text-sm text-slate-500">
              across {statistics.totalActivityCount}{" "}
              {statistics.totalActivityCount === 1 ? "activity" : "activities"}
              {statistics.locationCount > 0 && (
                <>
                  {" "}
                  at {statistics.locationCount}{" "}
                  {statistics.locationCount === 1 ? "spot" : "spots"}
                </>
              )}
            </p>

            {activityStatuses.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {activityStatuses.map((entry) => (
                  <span key={entry.status} className={chip}>
                    {entry.count} {entry.label}
                  </span>
                ))}
              </div>
            )}

            {activityCategories.length > 0 ? (
              <ul className="mt-4 space-y-2 text-sm">
                {activityCategories.map(([category, value]) => {
                  const share =
                    statistics.totalActivityCost > 0
                      ? (value.cost / statistics.totalActivityCost) * 100
                      : 0;
                  return (
                    <li key={category}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-700">
                          {category === "accommodation" && (
                            <BedDouble className="inline h-3.5 w-3.5 mr-1 text-primary" />
                          )}
                          {CATEGORY_LABELS[category] || category}
                          <span className="text-slate-400">
                            {" "}
                            · {value.count}
                          </span>
                        </span>
                        <span className="font-medium text-slate-900">
                          {formatCost(value.cost, statistics.primaryCurrency)}
                          {statistics.totalActivityCost > 0 && (
                            <span className="ml-1 text-xs font-normal text-slate-400">
                              {Math.round(share)}%
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary/70"
                          style={{ width: `${Math.max(share, 2)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-500">
                No activities yet. Explore a spot to add stays, things to do
                and places to eat.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
