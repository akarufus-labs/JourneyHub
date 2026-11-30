import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Location, LocationActivity } from "@shared/schema";
import {
  Plus,
  Bed,
  Utensils,
  Camera,
  LayoutList,
  CalendarRange,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  LocationActivityModal,
  LocationActivityModalTab,
} from "./location-activity-modal";
import LocationActivitiesTimeline from "./location-activities-timeline";
import LocationActivityDetail from "./location-activity-detail";

interface LocationActivitiesProps {
  location: Location;
}

export default function LocationActivities({
  location,
}: LocationActivitiesProps) {
  const { toast } = useToast();
  const [showActivityModal, setShowActivityModal] = useState(false);
  const [selectedActivity, setSelectedActivity] =
    useState<LocationActivity | null>(null);
  // Tab and pre-filled date for the modal (set when dropping on the timeline)
  const [modalTab, setModalTab] = useState<LocationActivityModalTab>("general");
  const [modalDate, setModalDate] = useState<Date | undefined>(undefined);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [view, setView] = useState<"list" | "timeline">("list");
  // Activity shown in the detail pane next to the list
  const [detailActivityId, setDetailActivityId] = useState<number | null>(null);

  const {
    data: activities = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: [`/api/locations/${location.id}/activities`],
    queryFn: async () => {
      const response = await apiRequest(
        `/api/locations/${location.id}/activities`,
      );
      if (!response.ok) {
        throw new Error("Failed to fetch activities");
      }
      return response.json();
    },
  });

  const deleteActivityMutation = useMutation({
    mutationFn: async (activityId: number) => {
      const response = await apiRequest(
        `/api/location-activities/${activityId}`,
        {
          method: "DELETE",
        },
      );
      if (!response.ok) {
        throw new Error("Failed to delete activity");
      }
      return true;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/locations/${location.id}/activities`],
      });
      toast({
        title: "Activity deleted",
        description: "The activity has been successfully deleted.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: `Failed to delete activity: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const filteredActivities =
    activeCategory === "all"
      ? activities
      : activities.filter((activity: LocationActivity) => {
          // Check if filtering by category
          if (
            ["accommodation", "activity", "food_drinks"].includes(
              activeCategory,
            )
          ) {
            return activity.category === activeCategory;
          }
          // Check if filtering by status
          if (
            [
              "planned",
              "booked",
              "confirmed",
              "completed",
              "cancelled",
            ].includes(activeCategory)
          ) {
            return (activity.status || "planned") === activeCategory;
          }
          return true;
        });

  // Order in which grouped sections appear in the list view
  const CATEGORY_GROUPS = ["accommodation", "food_drinks", "activity"];

  // Activities in the order they are rendered in the grouped list
  const orderedActivities: LocationActivity[] = CATEGORY_GROUPS.flatMap(
    (category) =>
      filteredActivities.filter(
        (activity: LocationActivity) => activity.category === category,
      ),
  );

  // Keep a valid selection: default to the first listed activity and fall
  // back to it when the selected one is filtered out or deleted
  const orderedIdsKey = orderedActivities
    .map((activity) => activity.id)
    .join(",");
  useEffect(() => {
    if (orderedActivities.length === 0) {
      if (detailActivityId !== null) setDetailActivityId(null);
      return;
    }
    const stillListed = orderedActivities.some(
      (activity) => activity.id === detailActivityId,
    );
    if (!stillListed) {
      setDetailActivityId(orderedActivities[0].id);
    }
  }, [orderedIdsKey, detailActivityId]);

  const detailActivity =
    orderedActivities.find((activity) => activity.id === detailActivityId) ??
    orderedActivities[0] ??
    null;

  const handleAddActivity = () => {
    setSelectedActivity(null);
    setModalTab("general");
    setModalDate(undefined);
    setShowActivityModal(true);
  };

  const handleEditActivity = (activity: LocationActivity) => {
    setSelectedActivity(activity);
    setModalTab("general");
    setModalDate(undefined);
    setShowActivityModal(true);
  };

  // Dropped onto a timeline day: edit the activity on the Date & Time tab
  // with that day pre-filled
  const handleDropActivityOnDay = (activity: LocationActivity, date: Date) => {
    setSelectedActivity(activity);
    setModalTab("datetime");
    setModalDate(date);
    setShowActivityModal(true);
  };

  const handleCloseModal = () => {
    setShowActivityModal(false);
    setSelectedActivity(null);
    setModalTab("general");
    setModalDate(undefined);
  };

  const handleDeleteActivity = async (activityId: number) => {
    if (confirm("Are you sure you want to delete this activity?")) {
      await deleteActivityMutation.mutateAsync(activityId);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "accommodation":
        return <Bed className="h-5 w-5" />;
      case "food_drinks":
        return <Utensils className="h-5 w-5" />;
      case "activity":
        return <Camera className="h-5 w-5" />;
      default:
        return <Camera className="h-5 w-5" />;
    }
  };

  const formatCost = (cost: any, currency: string) => {
    if (cost === null || cost === undefined || Number(cost) === 0)
      return "Free";
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
    }).format(Number(cost));
  };

  const formatDateTime = (activity: LocationActivity) => {
    if (!activity.activityDate) return null;

    const activityDate = new Date(activity.activityDate);
    const isWholeDay = activity.isWholeDay === "true";

    // Format date
    const dateStr = activityDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });

    if (isWholeDay) {
      // Show date and duration in days
      const duration = activity.durationDays || 1;
      return `${dateStr} • ${duration} day${duration > 1 ? "s" : ""}`;
    } else {
      // Show date, start time, and duration in hours
      let timeStr = "";
      if (activity.startTime) {
        const startTime = new Date(activity.startTime);
        timeStr = startTime.toLocaleTimeString("en-US", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        });
      }

      const duration = activity.durationHours;
      let durationStr = "";
      if (duration) {
        durationStr = `${duration}h`;
      }

      return `${dateStr}${timeStr ? ` • ${timeStr}` : ""}${durationStr ? ` • ${durationStr}` : ""}`;
    }
  };

  const getCategoryLabel = (category: string) => {
    switch (category) {
      case "accommodation":
        return "Accommodation";
      case "food_drinks":
        return "Food & Drinks";
      case "activity":
        return "Activity";
      default:
        return category;
    }
  };

  // Check activity status for each category
  const getActivityCategoryStatus = (category: string) => {
    const categoryActivities = activities.filter(
      (activity: LocationActivity) => activity.category === category,
    );

    if (categoryActivities.length === 0) {
      return "none";
    }

    const hasPlannedOrBooked = categoryActivities.some(
      (activity: LocationActivity) => {
        const status = activity.status || "planned";
        return status === "planned" || status === "booked";
      },
    );

    const allConfirmedOrCompleted = categoryActivities.every(
      (activity: LocationActivity) => {
        const status = activity.status || "planned";
        return status === "confirmed" || status === "completed";
      },
    );

    if (allConfirmedOrCompleted) {
      return "confirmed";
    } else if (hasPlannedOrBooked) {
      return "planned";
    } else {
      return "none";
    }
  };

  const accommodationStatus = getActivityCategoryStatus("accommodation");
  const activityStatus = getActivityCategoryStatus("activity");
  const foodDrinksStatus = getActivityCategoryStatus("food_drinks");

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

  const statusDot = (status: string) =>
    status === "confirmed"
      ? "bg-green-500"
      : status === "planned"
        ? "bg-orange-500"
        : "bg-gray-400";

  const CATEGORY_FILTERS = [
    { value: "all", label: "All" },
    { value: "accommodation", label: "Stays" },
    { value: "activity", label: "Activities" },
    { value: "food_drinks", label: "Food" },
  ];

  const STATUS_VALUES = [
    "planned",
    "booked",
    "confirmed",
    "completed",
    "cancelled",
  ];

  const isStatusFilter = STATUS_VALUES.includes(activeCategory);

  return (
    <div>
      <div className="flex justify-between items-center gap-4">
        <h3 className="text-2xl font-bold font-heading text-slate-900">
          Activities & Places
        </h3>
        <div className="flex items-center gap-3">
          {/* View switcher ribbon: list or timeline */}
          <div className="flex items-center rounded-full bg-white/60 border border-slate-200 p-0.5">
            {(
              [
                { value: "list", label: "List", Icon: LayoutList },
                { value: "timeline", label: "Timeline", Icon: CalendarRange },
              ] as const
            ).map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                onClick={() => setView(value)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors ${
                  view === value
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            ))}
          </div>
          <Button
            onClick={handleAddActivity}
            variant="outline"
            className="rounded-full px-4 bg-white/60"
          >
            <Plus className="h-4 w-4 mr-1" /> Add New
          </Button>
        </div>
      </div>

      {/* Per-category status legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
        <span className="flex items-center gap-1.5">
          <span
            className={`h-2.5 w-2.5 rounded-full ${statusDot(accommodationStatus)}`}
          />
          <Bed className="h-4 w-4 text-slate-500" />
          Accommodation
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className={`h-2.5 w-2.5 rounded-full ${statusDot(activityStatus)}`}
          />
          <Camera className="h-4 w-4 text-slate-500" />
          Activities
        </span>
        <span className="flex items-center gap-1.5">
          <span
            className={`h-2.5 w-2.5 rounded-full ${statusDot(foodDrinksStatus)}`}
          />
          <Utensils className="h-4 w-4 text-slate-500" />
          Food & Drinks
        </span>
      </div>

      {/* Filters: category pills + status select */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CATEGORY_FILTERS.map((filter) => {
            const active =
              activeCategory === filter.value ||
              (filter.value === "all" && isStatusFilter);
            return (
              <button
                key={filter.value}
                type="button"
                onClick={() => setActiveCategory(filter.value)}
                className={`rounded-full px-4 py-1.5 text-sm transition-colors border ${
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

        <label className="flex items-center gap-2 text-sm text-slate-600">
          Status
          <select
            value={isStatusFilter ? activeCategory : "all"}
            onChange={(e) => setActiveCategory(e.target.value)}
            className="rounded-full border border-transparent bg-white/70 px-3 py-1.5 text-sm text-slate-700 hover:bg-white focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="all">All</option>
            {STATUS_VALUES.map((value) => (
              <option key={value} value={value} className="capitalize">
                {value.charAt(0).toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {isLoading ? (
        <div className="text-center py-10">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-slate-600">Loading activities...</p>
        </div>
      ) : filteredActivities.length === 0 ? (
        <div className="mt-6 text-center py-10 rounded-2xl border border-dashed border-slate-300 bg-white/40">
          <p className="text-slate-600 mb-4">No activities added yet</p>
          <Button
            onClick={handleAddActivity}
            variant="outline"
            size="sm"
            className="rounded-full"
          >
            <Plus className="h-4 w-4 mr-1" /> Add Activity
          </Button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Left half: the activities as a timeline or a grouped list;
              both select the activity shown in the detail pane */}
          {view === "timeline" ? (
            <div className="min-w-0">
              <LocationActivitiesTimeline
                location={location}
                activities={filteredActivities}
                selectedActivityId={detailActivity?.id ?? null}
                onSelectActivity={(activity) =>
                  setDetailActivityId(activity.id)
                }
                onDropActivity={handleDropActivityOnDay}
              />
            </div>
          ) : (
            <div className="space-y-8 min-w-0">
              {CATEGORY_GROUPS.map((category) => {
                const items = filteredActivities.filter(
                  (activity: LocationActivity) =>
                    activity.category === category,
                );
                if (items.length === 0) return null;

                return (
                  <section key={category}>
                    {/* Group heading: icon, category title, count */}
                    <div className="mb-3 flex items-center gap-2">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-700">
                        {getCategoryIcon(category)}
                      </span>
                      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-700">
                        {categoryLabel(category)}
                      </h3>
                      <span className="text-xs text-slate-400">
                        {items.length}
                      </span>
                    </div>

                    <ul className="space-y-3">
                      {items.map((activity: LocationActivity) => {
                        const meta = [
                          formatDateTime(activity),
                          activity.cost !== null && activity.cost !== undefined
                            ? formatCost(
                                activity.cost,
                                activity.currency || "USD",
                              )
                            : null,
                        ].filter(Boolean);

                        const isSelected = detailActivity?.id === activity.id;

                        return (
                          <li
                            key={activity.id}
                            role="button"
                            tabIndex={0}
                            aria-pressed={isSelected}
                            onClick={() => setDetailActivityId(activity.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setDetailActivityId(activity.id);
                              }
                            }}
                            className={`group flex items-center gap-4 rounded-2xl bg-white px-4 py-3 shadow-sm transition-shadow cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                              isSelected
                                ? "ring-2 ring-primary shadow"
                                : "ring-1 ring-black/5 hover:shadow"
                            }`}
                          >
                            {/* Round thumbnail or category icon */}
                            <div className="h-14 w-14 shrink-0 rounded-full overflow-hidden bg-primary/10 text-primary flex items-center justify-center">
                              {activity.imageUrl ? (
                                <img
                                  src={activity.imageUrl}
                                  alt={activity.title}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                getCategoryIcon(activity.category)
                              )}
                            </div>

                            {/* Title + meta */}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <h4 className="font-semibold text-slate-900 truncate">
                                  {activity.title}
                                </h4>
                                <span
                                  className={`${
                                    activity.status === "completed"
                                      ? "bg-green-100 text-green-800"
                                      : activity.status === "confirmed"
                                        ? "bg-blue-100 text-blue-800"
                                        : activity.status === "booked"
                                          ? "bg-yellow-100 text-yellow-800"
                                          : activity.status === "cancelled"
                                            ? "bg-red-100 text-red-800"
                                            : "bg-gray-100 text-gray-700"
                                  } text-[11px] py-0.5 px-2 rounded-full capitalize whitespace-nowrap`}
                                >
                                  {activity.status || "planned"}
                                </span>
                              </div>
                              <p className="text-sm text-slate-500 truncate">
                                {meta.join(" · ")}
                              </p>
                            </div>

                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}

          {/* Right half: details of the selected activity */}
          {detailActivity && (
            <div className="lg:sticky lg:top-6 min-w-0 rounded-3xl overflow-hidden shadow-sm ring-1 ring-black/5">
              <LocationActivityDetail
                key={detailActivity.id}
                activity={detailActivity}
                onEdit={handleEditActivity}
                onDelete={(activity) => handleDeleteActivity(activity.id)}
                layout="compact"
              />
            </div>
          )}
        </div>
      )}

      <LocationActivityModal
        isOpen={showActivityModal}
        onClose={handleCloseModal}
        locationId={location.id}
        activity={selectedActivity || undefined}
        initialTab={modalTab}
        initialDate={modalDate}
      />
    </div>
  );
}
