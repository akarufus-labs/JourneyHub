"use client";

import { Link, useLocation, useSearch } from "wouter";
import {
  ArrowLeft,
  Edit,
  Share,
  Calendar,
  Columns,
  Clock,
  MapPin,
  ChevronDown,
  Route,
  DollarSign,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { differenceInDays } from "date-fns";
import {
  Journey,
  Location,
  ConnectionWithStops,
  ConnectionStop,
  LocationActivity,
} from "@shared/schema";
import EditJourneyModal from "@/components/edit-journey-modal";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useJourneyStatistics,
  formatCost,
  formatDuration,
  getConnectionTypeIcon,
  getFormattedConnectionType,
} from "@/hooks/use-journey-statistics";
import { glassPanel, glassDivider, glassText } from "@/lib/glass";

interface JourneyInfoProps {
  journey?: Journey;
  locations?: Location[];
  locationsLoading?: boolean;
  onEdit: () => void;
  isLoading?: boolean;
  journeyId?: number;
  isEditModalOpen: boolean;
  onCloseEditModal: () => void;
  /**
   * "hero" (default): full-width hero header across the top of the page.
   * "sidebar": compact, vertically stacked header meant to sit at the top of
   * a narrow left panel (used on the Journey Details page).
   */
  variant?: "hero" | "sidebar";
}

export default function JourneyInfo({
  journey,
  locations,
  locationsLoading = false,
  onEdit,
  isLoading = false,
  journeyId,
  isEditModalOpen,
  onCloseEditModal,
  variant = "hero",
}: JourneyInfoProps) {
  const isSidebar = variant === "sidebar";
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [connectionTypeFilter, setConnectionTypeFilter] = useState("all");
  const [activityCategoryFilter, setActivityCategoryFilter] = useState("all");
  const [activityStatusFilter, setActivityStatusFilter] = useState("all");

  // Determine which view we're in based on the URL
  const [pathname] = useLocation();
  const search = useSearch();
  const isTimelineView = pathname.includes("/timeline");
  const isMapView = pathname.includes("/map");
  // A selected spot (?spot=<id>) shows the spot, not the journey details
  const hasSelectedSpot = !!new URLSearchParams(search).get("spot");

  const { connections, allActivities, statistics } = useJourneyStatistics(
    journeyId,
    locations,
  );

  // Calculate journey duration
  const journeyDuration = useMemo(() => {
    if (!journey) return 0;
    return (
      differenceInDays(new Date(journey.endDate), new Date(journey.startDate)) +
      1
    );
  }, [journey]);

  // Start/finish locations for the hero header
  const journeyRoute = useMemo(() => {
    if (!journey?.startLocation) return null;
    const isRoundTrip =
      journey.finishSameAsStart ||
      !journey.finishLocation ||
      journey.finishLocation === journey.startLocation;
    return {
      start: journey.startLocation,
      finish: isRoundTrip ? null : journey.finishLocation,
      isRoundTrip,
    };
  }, [journey]);

  // Calculate status badge class
  const statusBadgeClass = useMemo(() => {
    if (!journey) return "bg-secondary/10 text-secondary";

    switch (journey.status) {
      case "upcoming":
        return "bg-secondary/60 text-secondary-foreground border border-slate-300";
      case "in_progress":
        return "bg-primary/15 text-primary border border-primary/30";
      case "completed":
        return "bg-accent/60 text-accent-foreground border border-slate-300";
      default:
        return "bg-gray-100 text-gray-600 border border-gray-200";
    }
  }, [journey]);

  // Get filtered connection data
  const filteredConnectionData = useMemo(() => {
    if (connectionTypeFilter === "all") {
      return {
        count: connections.length,
        duration: statistics.totalConnectionDuration,
      };
    }

    return (
      statistics.connectionTypes[connectionTypeFilter] || {
        count: 0,
        duration: 0,
      }
    );
  }, [connectionTypeFilter, connections, statistics]);

  // Get filtered activity data
  const filteredActivityData = useMemo(() => {
    let filteredActivities = allActivities;

    // Filter by category
    if (activityCategoryFilter !== "all") {
      filteredActivities = filteredActivities.filter(
        (a: LocationActivity) => a.category === activityCategoryFilter,
      );
    }

    // Filter by status
    if (activityStatusFilter !== "all") {
      filteredActivities = filteredActivities.filter(
        (a: LocationActivity) =>
          (a.status || "planned") === activityStatusFilter,
      );
    }

    const totalCost = filteredActivities.reduce(
      (sum: number, a: LocationActivity) => {
        if (!a.cost) return sum;
        const cost =
          typeof a.cost === "string" ? parseFloat(a.cost) : Number(a.cost);
        return sum + (isNaN(cost) ? 0 : cost);
      },
      0,
    );

    return {
      count: filteredActivities.length,
      cost: totalCost,
    };
  }, [activityCategoryFilter, activityStatusFilter, allActivities]);

  if (isLoading && isSidebar) {
    return (
      <div className="p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-6 flex-1" />
        </div>
        <Skeleton className="h-4 w-2/3" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-9 w-9 rounded-xl" />
        </div>
        <Skeleton className="h-10 w-full rounded-xl" />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="mb-6 px-4 sm:px-6 lg:px-8 pt-6">
        <div className="flex items-center mb-6">
          <Skeleton className="h-10 w-10 mr-4" />
          <Skeleton className="h-8 w-64 flex-1" />
          <div className="flex space-x-3">
            <Skeleton className="h-10 w-10" />
            <Skeleton className="h-10 w-10" />
          </div>
        </div>

        {/* Tab skeleton */}
        <div className="relative">
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  if (!journey) {
    return (
      <div className="flex items-center mb-6 px-4 sm:px-6 lg:px-8 pt-6">
        <Link href="/">
          <Button variant="ghost" size="icon" className="mr-4">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <h2 className="text-2xl font-bold font-heading text-neutral-dark flex-1">
          Journey Not Found
        </h2>
      </div>
    );
  }

  // Determine the current active tab based on URL. With a spot selected no
  // tab is highlighted — the content is the spot, not the journey details.
  const currentView = isMapView
    ? "map"
    : isTimelineView
      ? "timeline"
      : hasSelectedSpot
        ? ""
        : "details";

  // Use the journey's own image (same as the journey cards) as a faint hero background
  const heroImageUrl =
    journey.imageUrl ||
    "https://images.unsplash.com/photo-1488646953014-85cb44e25828?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&h=400&q=80";

  // Shared body of the collapsible "journey details" panel (dates, duration,
  // locations + the summary statistics). Rendered by both layout variants.
  const detailsPanelContent = (
    <>
      {/* Journey Details Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <div>
          <p className="text-sm text-gray-500 mb-1">Date Range</p>
          <div className="flex items-center">
            <Calendar className="text-primary h-4 w-4 mr-2" />
            <p className="text-slate-900 text-sm">
              {new Date(journey.startDate).toLocaleDateString()} -{" "}
              {new Date(journey.endDate).toLocaleDateString()}
            </p>
          </div>
        </div>

        <div>
          <p className="text-sm text-gray-500 mb-1">Duration</p>
          <div className="flex items-center">
            <Clock className="text-primary h-4 w-4 mr-2" />
            <p className="text-slate-900 text-sm">{journeyDuration} days</p>
          </div>
        </div>

        <div>
          <p className="text-sm text-gray-500 mb-1">Locations</p>
          <div className="flex items-center">
            <MapPin className="text-primary h-4 w-4 mr-2" />
            <p className="text-slate-900 text-sm">
              {locationsLoading
                ? "Loading locations..."
                : locations && locations.length > 0
                  ? `${locations.length} locations ${journey.status === "completed" ? "visited" : "planned"}`
                  : "No locations added yet"}
            </p>
          </div>
        </div>
      </div>

      {/* Journey Summary */}
      <div className="border-t pt-6">
        <div className="flex items-center mb-4">
          <Route className="h-5 w-5 text-primary mr-2" />
          <h3 className="font-medium">Journey Summary</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Locations Summary */}
          <div className="flex flex-col">
            <div className="flex items-center mb-2">
              <MapPin className="h-5 w-5 text-primary mr-2" />
              <h4 className="font-medium">Locations</h4>
            </div>

            <div className="rounded-md bg-muted p-3">
              <div className="text-3xl font-bold mb-1">
                {statistics.locationCount}
              </div>
              <div className="text-sm text-muted-foreground">
                Total locations
              </div>
            </div>
          </div>

          {/* Connections Summary */}
          <div className="flex flex-col">
            <div className="flex items-center mb-2">
              <Clock className="h-5 w-5 text-primary mr-2" />
              <h4 className="font-medium">Transportation</h4>
            </div>

            <div className="mb-2">
              <Tabs
                defaultValue="all"
                value={connectionTypeFilter}
                onValueChange={setConnectionTypeFilter}
              >
                <TabsList className="w-full">
                  <TabsTrigger value="all" className="text-xs flex-1">
                    All
                  </TabsTrigger>

                  {Object.keys(statistics.connectionTypes || {}).map((type) => (
                    <TabsTrigger
                      key={type}
                      value={type}
                      className="text-xs flex-1"
                    >
                      {getConnectionTypeIcon(type)}{" "}
                      {getFormattedConnectionType(type)}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>

            <div className="rounded-md bg-muted p-3">
              <div className="flex justify-between mb-1">
                <div className="text-3xl font-bold">
                  {filteredConnectionData.count}
                </div>
                <div className="text-xl font-semibold">
                  {formatDuration(filteredConnectionData.duration)}
                </div>
              </div>
              <div className="text-sm text-muted-foreground">
                {connectionTypeFilter === "all"
                  ? "All connections"
                  : `${getFormattedConnectionType(connectionTypeFilter)} connections`}
              </div>
            </div>
          </div>

          {/* Activities Summary */}
          <div className="flex flex-col">
            <div className="flex items-center mb-2">
              <DollarSign className="h-5 w-5 text-primary mr-2" />
              <h4 className="font-medium">Expenses</h4>
            </div>

            <div className="mb-2 space-y-2">
              <Tabs
                defaultValue="all"
                value={activityCategoryFilter}
                onValueChange={setActivityCategoryFilter}
              >
                <TabsList className="w-full">
                  <TabsTrigger value="all" className="text-xs flex-1">
                    All
                  </TabsTrigger>

                  {Object.keys(statistics.activityCategories || {})
                    .filter(
                      (cat) => statistics.activityCategories[cat].count > 0,
                    )
                    .map((category) => (
                      <TabsTrigger
                        key={category}
                        value={category}
                        className="text-xs flex-1"
                      >
                        {category === "accommodation" && "🏨"}
                        {category === "activity" && "📸"}
                        {category === "food_drinks" && "🍽️"}
                      </TabsTrigger>
                    ))}
                </TabsList>
              </Tabs>

              <div className="mt-2">
                <label className="text-xs text-muted-foreground mb-1 block">
                  Filter by Status:
                </label>
                <Tabs
                  defaultValue="all"
                  value={activityStatusFilter}
                  onValueChange={setActivityStatusFilter}
                >
                  <TabsList className="w-full grid grid-cols-3 gap-1">
                    <TabsTrigger value="all" className="text-xs">
                      All
                    </TabsTrigger>
                    <TabsTrigger value="planned" className="text-xs">
                      Planned
                    </TabsTrigger>
                    <TabsTrigger value="booked" className="text-xs">
                      Booked
                    </TabsTrigger>
                  </TabsList>
                  <TabsList className="w-full grid grid-cols-3 gap-1 mt-1">
                    <TabsTrigger value="confirmed" className="text-xs">
                      Confirmed
                    </TabsTrigger>
                    <TabsTrigger value="completed" className="text-xs">
                      Completed
                    </TabsTrigger>
                    <TabsTrigger value="cancelled" className="text-xs">
                      Cancelled
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
            </div>

            <div className="rounded-md bg-muted p-3">
              <div className="flex justify-between mb-1">
                <div className="text-3xl font-bold">
                  {filteredActivityData.count}
                </div>
                <div className="text-xl font-semibold">
                  {formatCost(
                    filteredActivityData.cost,
                    statistics.primaryCurrency,
                  )}
                </div>
              </div>
              <div className="text-sm text-muted-foreground">
                {activityCategoryFilter === "all" &&
                activityStatusFilter === "all"
                  ? "All activities"
                  : activityCategoryFilter !== "all" &&
                      activityStatusFilter !== "all"
                    ? `${
                        activityCategoryFilter === "accommodation"
                          ? "Accommodation"
                          : activityCategoryFilter === "activity"
                            ? "Activities"
                            : activityCategoryFilter === "food_drinks"
                              ? "Food & Drinks"
                              : activityCategoryFilter
                      } - ${activityStatusFilter.charAt(0).toUpperCase() + activityStatusFilter.slice(1)}`
                    : activityCategoryFilter !== "all"
                      ? `${
                          activityCategoryFilter === "accommodation"
                            ? "Accommodation"
                            : activityCategoryFilter === "activity"
                              ? "Activities"
                              : activityCategoryFilter === "food_drinks"
                                ? "Food & Drinks"
                                : activityCategoryFilter
                        }`
                      : `${activityStatusFilter.charAt(0).toUpperCase() + activityStatusFilter.slice(1)} activities`}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );

  const renderViewTabs = (listClass: string, triggerClass: string) =>
    journeyId ? (
      <Tabs value={currentView} className="w-full">
        <TabsList className={`grid w-full grid-cols-3 ${listClass}`}>
          <TabsTrigger value="details" asChild className={triggerClass}>
            <Link href={`/journeys/${journeyId}`} className="flex items-center">
              <Columns className="h-4 w-4 mr-2" />
              Details
            </Link>
          </TabsTrigger>
          <TabsTrigger value="timeline" asChild className={triggerClass}>
            <Link
              href={`/journeys/${journeyId}/timeline`}
              className="flex items-center "
            >
              <Clock className="h-4 w-4 mr-2" />
              Timeline
            </Link>
          </TabsTrigger>
          <TabsTrigger value="map" asChild className={triggerClass}>
            <Link
              href={`/journeys/${journeyId}/map`}
              className="flex items-center"
            >
              <MapPin className="h-4 w-4 mr-2" />
              Map
            </Link>
          </TabsTrigger>
        </TabsList>
      </Tabs>
    ) : null;

  // Hero: pill tabs in a glass panel with a filled active state.
  const viewTabs = renderViewTabs(
    `gap-1 h-12 p-1.5 ${glassPanel}`,
    `mx-0 h-full rounded-xl ${glassText} hover:bg-white/30 hover:text-white data-[state=active]:bg-primary data-[state=active]:text-white data-[state=active]:[text-shadow:none] data-[state=active]:shadow-md`,
  );
  // Sidebar: slim segmented control — cells divided by hairlines, active cell
  // marked by weight/colour only.
  const sidebarTabs = renderViewTabs(
    "gap-0 h-9 p-0 rounded-none bg-transparent divide-x divide-white/50",
    `mx-0 h-full rounded-none text-sm ${glassText} hover:bg-white/30 hover:text-white data-[state=active]:bg-white/50 data-[state=active]:text-primary data-[state=active]:[text-shadow:none] data-[state=active]:font-semibold data-[state=active]:shadow-none`,
  );

  if (isSidebar) {
    return (
      <>
        <div className="relative flex flex-col justify-between shrink-0 min-h-[220px]">
          {/* Journey hero photo behind the compact header */}
          {heroImageUrl && (
            <>
              <div
                aria-hidden="true"
                className="absolute inset-0 z-0 bg-cover bg-center pointer-events-none"
                style={{ backgroundImage: `url(${heroImageUrl})` }}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 z-0 pointer-events-none bg-gradient-to-b from-black/10 via-transparent to-transparent"
              />
            </>
          )}

          <div className="relative z-10 flex flex-1 flex-col justify-end p-4">
            {/* One panel at the foot of the photo: compact back + title row above the slim view switcher */}
            <div className={`overflow-hidden ${glassPanel}`}>
              <div className="flex items-center gap-1 px-1.5 py-1">
                <Link href="/" className="shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 rounded-lg text-white hover:bg-white/30 hover:text-white"
                    title="Back to journeys"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                </Link>
                <h2
                  className={`min-w-0 flex-1 truncate pr-2 text-sm font-bold font-heading ${glassText}`}
                >
                  {journey.title}
                </h2>
              </div>
              <div className={glassDivider}>{sidebarTabs}</div>
            </div>
          </div>
        </div>

        {isEditModalOpen && (
          <EditJourneyModal
            isOpen={isEditModalOpen}
            onClose={onCloseEditModal}
            journey={journey}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="relative flex flex-col justify-between min-h-[300px]">
        {/* Faint journey hero background spanning the header row and the tabs */}
        {heroImageUrl && (
          <>
            <div
              aria-hidden="true"
              className="absolute inset-0 z-0 bg-cover bg-center pointer-events-none"
              style={{ backgroundImage: `url(${heroImageUrl})` }}
            />
            {/* Soft vignette so the glass panels and text stay legible over any photo */}
            <div
              aria-hidden="true"
              className="absolute inset-0 z-0 pointer-events-none bg-gradient-to-b from-black/10 via-transparent to-transparent"
            />
          </>
        )}
        {/* Header Row */}
        <div className="flex items-center justify-between gap-3 relative z-10 px-4 sm:px-6 lg:px-8 pt-6">
          {/* Glass panel: back button + journey title / route */}
          <div
            className={`flex items-center min-w-0 ${glassPanel} pl-1.5 pr-4 py-1.5`}
          >
            <Link href="/" className="relative z-10 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                className="mr-2 rounded-xl text-white hover:bg-white/30 hover:text-white"
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <div className="relative z-10 min-w-0">
              <h2
                className={`text-2xl font-bold font-heading leading-tight truncate ${glassText}`}
              >
                {journey.title}
              </h2>
              {journeyRoute && (
                <div
                  className={`mt-0.5 flex items-center gap-1.5 text-sm ${glassText}`}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="flex items-center gap-1 truncate">
                    <span className="truncate">{journeyRoute.start}</span>
                    {journeyRoute.isRoundTrip ? (
                      <span className="text-white/80">· Round trip</span>
                    ) : (
                      <>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{journeyRoute.finish}</span>
                      </>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Glass panel: status badge + actions */}
          <div
            className={`relative z-10 flex items-center gap-1 shrink-0 ${glassPanel} pl-3 pr-1.5 py-1.5`}
          >
            <Badge className={statusBadgeClass + " capitalize mr-1 shadow-sm"}>
              {journey.status.replace("_", " ")}
            </Badge>
            <Button
              variant="ghost"
              size="icon"
              onClick={onEdit}
              className="rounded-xl text-white hover:bg-white/30 hover:text-white"
            >
              <Edit className="h-5 w-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-xl text-white hover:bg-white/30 hover:text-white"
            >
              <Share className="h-5 w-5" />
            </Button>
            <Collapsible open={isDetailsOpen} onOpenChange={setIsDetailsOpen}>
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="rounded-xl text-white hover:bg-white/30 hover:text-white"
                >
                  <ChevronDown
                    className={`h-5 w-5 transition-transform ${isDetailsOpen ? "rotate-180" : ""}`}
                  />
                </Button>
              </CollapsibleTrigger>

              {/* Collapsible Journey Details - cleverly integrated as an overlay */}
              <CollapsibleContent className="absolute top-full right-0 z-50 mt-2 w-screen max-w-4xl">
                <div className="bg-white rounded-xl shadow-lg border p-6 mx-4">
                  {detailsPanelContent}
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
        </div>

        {/* Tab Navigation */}
        {viewTabs && (
          <div className="relative z-10 px-4 sm:px-6 lg:px-8 pb-6">
            {viewTabs}
          </div>
        )}
      </div>

      {/* Edit Journey Modal */}
      {isEditModalOpen && (
        <EditJourneyModal
          isOpen={isEditModalOpen}
          onClose={onCloseEditModal}
          journey={journey}
        />
      )}
    </>
  );
}
