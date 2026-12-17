import { useMemo } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { differenceInDays, format, isAfter, startOfDay } from "date-fns";
import {
  Calendar,
  CalendarDays,
  Camera,
  MapPin,
  Plus,
  Route,
  Waypoints,
} from "lucide-react";
import { Journey } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarAccount } from "@/components/app-sidebar";

interface JourneyStats {
  journeys: number;
  days: number;
  locations: number;
  connections: number;
  activities: number;
  byStatus: Record<string, number>;
}

interface HomePanelProps {
  journeys?: Journey[];
  isLoading?: boolean;
  onCreateJourney: () => void;
}

const STATUS_ROWS: { value: string; label: string; dot: string }[] = [
  { value: "in_progress", label: "In progress", dot: "bg-green-500" },
  { value: "upcoming", label: "Upcoming", dot: "bg-orange-500" },
  { value: "completed", label: "Completed", dot: "bg-gray-400" },
];

/**
 * The left lane on the journeys overview page, mirroring the journey panel:
 * app header, totals across all journeys, the next trip and the account
 * control at the foot.
 */
export default function HomePanel({
  journeys,
  isLoading = false,
  onCreateJourney,
}: HomePanelProps) {
  // Refetched on every visit to the overview, since spots, connections and
  // activities change on the other pages without touching this cache
  const { data: stats, isLoading: statsLoading } = useQuery<JourneyStats>({
    queryKey: ["/api/journeys/stats"],
    staleTime: 0,
  });

  // The journey on the road right now, or else the next one to start
  const nextJourney = useMemo(() => {
    if (!journeys || journeys.length === 0) return undefined;
    const inProgress = journeys.find((j) => j.status === "in_progress");
    if (inProgress) return inProgress;
    const today = startOfDay(new Date());
    return [...journeys]
      .filter(
        (j) =>
          j.status !== "completed" &&
          !isAfter(today, startOfDay(new Date(j.endDate))),
      )
      .sort(
        (a, b) =>
          new Date(a.startDate).getTime() - new Date(b.startDate).getTime(),
      )[0];
  }, [journeys]);

  const nextJourneyHint = (journey: Journey) => {
    const today = startOfDay(new Date());
    const start = startOfDay(new Date(journey.startDate));
    const end = startOfDay(new Date(journey.endDate));
    if (isAfter(start, today)) {
      const days = differenceInDays(start, today);
      return `Starts in ${days} ${days === 1 ? "day" : "days"}`;
    }
    const total = differenceInDays(end, start) + 1;
    return `Day ${differenceInDays(today, start) + 1} of ${total}`;
  };

  const tiles = [
    { label: "Journeys", value: stats?.journeys, Icon: Route },
    { label: "Days on the road", value: stats?.days, Icon: CalendarDays },
    { label: "Spots", value: stats?.locations, Icon: MapPin },
    { label: "Connections", value: stats?.connections, Icon: Waypoints },
    { label: "Activities", value: stats?.activities, Icon: Camera },
  ];

  return (
    <aside className="sticky top-0 z-30 flex h-screen w-80 xl:w-96 shrink-0 flex-col border-r border-gray-200 bg-muted/50">
      {/* App header */}
      <div className="shrink-0 border-b border-gray-200 px-5 py-5">
        <Link href="/" className="block">
          <span className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
              <MapPin className="h-6 w-6 text-primary" />
            </span>
            <span className="min-w-0 truncate font-heading text-lg font-bold text-slate-900 leading-tight">
              JourneyHub
            </span>
          </span>
          <span className="mt-2 block text-xs text-muted-foreground">
            Your personal travel companion
          </span>
        </Link>
        <Button onClick={onCreateJourney} className="mt-4 w-full rounded-full">
          <Plus className="mr-2 h-4 w-4" />
          New Journey
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* Totals across all journeys */}
        <section className="px-5 py-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
            All journeys
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {tiles.map(({ label, value, Icon }, i) => (
              <div
                key={label}
                className={`rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-black/5 ${
                  i === 0 ? "col-span-2" : ""
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Icon className="h-3.5 w-3.5 text-primary" />
                  {label}
                </div>
                {statsLoading ? (
                  <Skeleton className="mt-1.5 h-7 w-12" />
                ) : (
                  <p className="mt-0.5 font-heading text-2xl font-bold text-slate-900">
                    {value ?? 0}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Status breakdown */}
        <section className="border-t border-gray-200 px-5 py-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
            By status
          </h3>
          <ul className="space-y-2">
            {STATUS_ROWS.map(({ value, label, dot }) => (
              <li
                key={value}
                className="flex items-center justify-between text-sm text-slate-700"
              >
                <span className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />
                  {label}
                </span>
                {statsLoading ? (
                  <Skeleton className="h-4 w-6" />
                ) : (
                  <span className="font-medium text-slate-900">
                    {stats?.byStatus[value] ?? 0}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* The trip on the road now, or the next one to start */}
        <section className="border-t border-gray-200 px-5 py-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {nextJourney?.status === "in_progress" ? "On the road" : "Next up"}
          </h3>
          {isLoading ? (
            <Skeleton className="h-24 w-full rounded-2xl" />
          ) : nextJourney ? (
            <Link
              href={`/journeys/${nextJourney.id}`}
              className="block overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow"
            >
              {nextJourney.imageUrl && (
                <img
                  src={nextJourney.imageUrl}
                  alt={nextJourney.title}
                  className="h-24 w-full object-cover"
                />
              )}
              <div className="px-4 py-3">
                <p className="truncate font-semibold text-slate-900">
                  {nextJourney.title}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5 text-primary" />
                  {format(new Date(nextJourney.startDate), "MMM d")} –{" "}
                  {format(new Date(nextJourney.endDate), "MMM d, yyyy")}
                </p>
                <p className="mt-1 text-xs font-medium text-primary">
                  {nextJourneyHint(nextJourney)}
                </p>
              </div>
            </Link>
          ) : (
            <p className="text-sm text-muted-foreground">
              No upcoming journeys. Time to plan the next one!
            </p>
          )}
        </section>
      </div>

      {/* Account, visually separated at the foot of the lane */}
      <div className="shrink-0 border-t border-gray-200 bg-muted/60 px-2.5 py-2">
        <SidebarAccount />
      </div>
    </aside>
  );
}
