import { useMemo, useState } from "react";
import { Link } from "wouter";
import { format, differenceInDays } from "date-fns";
import {
  ArrowLeft,
  Bed,
  Calendar,
  Camera,
  Edit,
  MapPin,
  Pencil,
  Plus,
  Utensils,
} from "lucide-react";
import { Location, LocationActivity } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SidebarAccount } from "@/components/app-sidebar";
import { glassPanel, glassDivider, glassText } from "@/lib/glass";

interface LocationPanelProps {
  location?: Location;
  activities?: LocationActivity[];
  isLoading?: boolean;
  activitiesLoading?: boolean;
  selectedActivityId?: number;
  onSelectActivity: (activityId: number) => void;
  onAddActivity: () => void;
  onEditActivity: (activity: LocationActivity) => void;
  onEditLocation: () => void;
}

const CATEGORY_FILTERS = [
  { value: "all", label: "All" },
  { value: "accommodation", label: "Stays" },
  { value: "activity", label: "Activities" },
  { value: "food_drinks", label: "Food" },
] as const;

/** Order in which the grouped sections appear in the sidebar list */
const CATEGORY_GROUPS = ["accommodation", "food_drinks", "activity"] as const;

const categoryLabel = (category: string) => {
  switch (category) {
    case "accommodation":
      return "Accommodation";
    case "food_drinks":
      return "Food & Drinks";
    default:
      return "Activities";
  }
};

const categoryIcon = (category: string) => {
  switch (category) {
    case "accommodation":
      return <Bed className="h-4 w-4" />;
    case "food_drinks":
      return <Utensils className="h-4 w-4" />;
    default:
      return <Camera className="h-4 w-4" />;
  }
};

const statusBadgeClass = (status: string | null) => {
  switch (status) {
    case "completed":
      return "bg-green-100 text-green-800";
    case "confirmed":
      return "bg-blue-100 text-blue-800";
    case "booked":
      return "bg-yellow-100 text-yellow-800";
    case "cancelled":
      return "bg-red-100 text-red-800";
    default:
      return "bg-gray-100 text-gray-700";
  }
};

/** Compact "Sep 2 · 9:00" / "Sep 2 · 3 days" line for the sidebar list */
const activityMeta = (activity: LocationActivity) => {
  if (!activity.activityDate) return "No date set";
  const date = new Date(activity.activityDate);
  let meta = format(date, "MMM d");

  if (String(activity.isWholeDay) === "true") {
    const days = activity.durationDays || 1;
    meta += days > 1 ? ` · ${days} days` : " · all day";
  } else if (activity.startTime) {
    meta += ` · ${format(new Date(activity.startTime), "H:mm")}`;
    if (activity.endTime) {
      meta += ` – ${format(new Date(activity.endTime), "H:mm")}`;
    } else if (activity.durationHours) {
      meta += ` · ${activity.durationHours}h`;
    }
  }
  return meta;
};

/**
 * The left lane on the Explore Location page, mirroring the journey panel:
 * location hero photo with a glass title/info header, the location's
 * selected activities list beneath (instead of the journey spots), and the
 * account control at the foot.
 */
export default function LocationPanel({
  location,
  activities = [],
  isLoading = false,
  activitiesLoading = false,
  selectedActivityId,
  onSelectActivity,
  onAddActivity,
  onEditActivity,
  onEditLocation,
}: LocationPanelProps) {
  const [activeCategory, setActiveCategory] = useState<string>("all");

  const filteredActivities =
    activeCategory === "all"
      ? activities
      : activities.filter((activity) => activity.category === activeCategory);

  // Sections in fixed category order; empty groups are dropped
  const groupedActivities = CATEGORY_GROUPS.map((category) => ({
    category,
    items: filteredActivities.filter(
      (activity) => activity.category === category,
    ),
  })).filter((group) => group.items.length > 0);

  const dateRange = useMemo(() => {
    if (!location) return null;
    const start = new Date(location.startDate);
    const end = new Date(location.endDate);
    const days = differenceInDays(end, start) + 1;
    return `${format(start, "MMM d")} – ${format(end, "MMM d")} · ${days} day${days > 1 ? "s" : ""}`;
  }, [location]);

  const heroImageUrl =
    location?.imageUrl ||
    "https://images.unsplash.com/photo-1488646953014-85cb44e25828?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&h=400&q=80";

  return (
    <aside className="sticky top-0 z-30 flex h-screen w-80 xl:w-96 shrink-0 flex-col border-r border-gray-200 bg-muted/50">
      {/* Location hero photo behind the compact glass header */}
      <div className="relative flex flex-col justify-between shrink-0 min-h-[220px]">
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0 bg-cover bg-center pointer-events-none"
          style={{ backgroundImage: `url(${heroImageUrl})` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 z-0 pointer-events-none bg-gradient-to-b from-black/10 via-transparent to-transparent"
        />

        <div className="relative z-10 flex flex-1 flex-col justify-end p-4">
          {isLoading || !location ? (
            <div className={`overflow-hidden ${glassPanel} p-3 space-y-2`}>
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : (
            <div className={`overflow-hidden ${glassPanel}`}>
              {/* Back to the journey + location title + edit */}
              <div className="flex items-center gap-1 px-1.5 py-1">
                {/* Back to the journey page with this location pre-selected */}
                <Link
                  href={`/journeys/${location.journeyId}?spot=${location.id}`}
                  className="shrink-0"
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg text-white hover:bg-white/30 hover:text-white"
                    title="Back to journey"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                </Link>
                <h2
                  className={`min-w-0 flex-1 truncate text-sm font-bold font-heading ${glassText}`}
                >
                  {location.title}
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0 rounded-lg text-white hover:bg-white/30 hover:text-white"
                  onClick={onEditLocation}
                  title="Edit location"
                >
                  <Edit className="h-3.5 w-3.5" />
                </Button>
              </div>
              {/* Info segment: dates/duration + status */}
              <div
                className={`flex items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium ${glassText} ${glassDivider}`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <Calendar className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{dateRange}</span>
                </span>
                <span className="capitalize shrink-0">{location.status}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* The location's selected activities, in place of the journey spots */}
      <div className="flex flex-col flex-1 min-h-0 p-4 pt-3">
        <div className="flex justify-between items-center mb-4 flex-shrink-0">
          <h3 className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
            Your Activities
          </h3>
          <Button
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={onAddActivity}
            variant="secondary"
          >
            <Plus className="h-4 w-4 mr-1" />
            Add
          </Button>
        </div>

        {/* Category filter pills */}
        <div className="mb-3 flex flex-wrap gap-1.5 flex-shrink-0">
          {CATEGORY_FILTERS.map((filter) => {
            const active = activeCategory === filter.value;
            return (
              <button
                key={filter.value}
                type="button"
                onClick={() => setActiveCategory(filter.value)}
                className={`rounded-full px-2.5 py-1 text-xs transition-colors border ${
                  active
                    ? "border-primary text-primary bg-primary/10 font-medium"
                    : "border-transparent bg-white/70 text-slate-700 hover:bg-white"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {isLoading || activitiesLoading ? (
            <div className="space-y-3 pr-2">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="border border-gray-200 rounded-lg p-3">
                  <div className="flex items-start gap-2.5">
                    <Skeleton className="h-9 w-9 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : groupedActivities.length > 0 ? (
            <div className="space-y-5 pr-2">
              {groupedActivities.map(({ category, items }) => (
                <section key={category}>
                  {/* Group heading: icon, category title, count */}
                  <div className="mb-2 flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200/70 text-slate-600 [&>svg]:h-3.5 [&>svg]:w-3.5">
                      {categoryIcon(category)}
                    </span>
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      {categoryLabel(category)}
                    </h4>
                    <span className="text-[11px] text-slate-400">
                      {items.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {items.map((activity) => {
                      const isSelected = selectedActivityId === activity.id;
                      return (
                        <div
                          key={activity.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => onSelectActivity(activity.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onSelectActivity(activity.id);
                            }
                          }}
                          className={`group cursor-pointer rounded-lg border p-3 transition-colors ${
                            isSelected
                              ? "border-primary bg-primary/5"
                              : "border-gray-200 bg-white hover:border-primary/30"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <div className="h-9 w-9 shrink-0 rounded-full overflow-hidden bg-primary/10 text-primary flex items-center justify-center">
                              {activity.imageUrl ? (
                                <img
                                  src={activity.imageUrl}
                                  alt={activity.title}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                categoryIcon(activity.category)
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate text-sm font-medium text-slate-900">
                                  {activity.title}
                                </span>
                                <span
                                  className={`${statusBadgeClass(activity.status)} shrink-0 rounded-full px-1.5 py-0.5 text-[10px] capitalize`}
                                >
                                  {activity.status || "planned"}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center justify-between gap-2">
                                <p className="truncate text-xs text-slate-500">
                                  {activityMeta(activity)}
                                </p>
                                <button
                                  type="button"
                                  className="shrink-0 rounded-full p-1 text-slate-400 opacity-0 transition-opacity hover:text-primary group-hover:opacity-100"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditActivity(activity);
                                  }}
                                  title="Edit activity"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          ) : activities.length > 0 ? (
            <div className="text-center py-8 border border-dashed border-gray-300 rounded-lg">
              <p className="text-sm text-gray-500">
                Nothing in this category yet
              </p>
            </div>
          ) : (
            <div className="text-center py-8 border border-dashed border-gray-300 rounded-lg">
              <MapPin className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-gray-500 mb-3">No activities added yet</p>
              <Button variant="outline" size="sm" onClick={onAddActivity}>
                Add Your First Activity
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Account, visually separated at the foot of the lane */}
      <div className="shrink-0 border-t border-gray-200 bg-muted/60 px-2.5 py-2">
        <SidebarAccount />
      </div>
    </aside>
  );
}
