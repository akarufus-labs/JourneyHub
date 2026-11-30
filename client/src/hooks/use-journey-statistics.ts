import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import {
  Location,
  ConnectionWithStops,
  ConnectionStop,
  LocationActivity,
} from "@shared/schema";

export interface JourneyStatistics {
  locationCount: number;
  connectionTypes: Record<string, { count: number; duration: number }>;
  totalConnectionDuration: number;
  activityCategories: Record<string, { count: number; cost: number }>;
  totalActivityCount: number;
  totalActivityCost: number;
  primaryCurrency: string;
}

/**
 * Loads a journey's connections and every location's activities and derives
 * the summary statistics shown in the journey details / header summary.
 */
export function useJourneyStatistics(
  journeyId: number | undefined,
  locations: Location[] | undefined,
) {
  // Fetch connections for this journey
  const { data: connections = [] } = useQuery<ConnectionWithStops[]>({
    queryKey: [`/api/journeys/${journeyId}/connections`],
    queryFn: async () => {
      const response = await apiRequest(
        `/api/journeys/${journeyId}/connections`,
      );
      if (!response.ok) {
        throw new Error("Failed to fetch connections");
      }
      return response.json();
    },
    enabled: !!journeyId,
  });

  // Fetch all location activities for each location
  const { data: allActivities = [] } = useQuery({
    queryKey: [
      `/api/journeys/${journeyId}/all-activities`,
      locations?.map((l) => l.id),
    ],
    queryFn: async () => {
      if (!locations || locations.length === 0) return [];

      // Get activities for each location
      const activitiesPromises = locations.map(async (location: Location) => {
        const response = await apiRequest(
          `/api/locations/${location.id}/activities`,
        );
        if (!response.ok) return [];
        const locationActivities = await response.json();
        return locationActivities;
      });

      const activitiesByLocation = await Promise.all(activitiesPromises);
      return activitiesByLocation.flat();
    },
    enabled: !!journeyId && locations && locations.length > 0,
    staleTime: 0, // Always refetch when component mounts
    refetchOnWindowFocus: true, // Refetch when window gains focus
  });

  // Calculate summary statistics
  const statistics = useMemo(() => {
    // Number of locations
    const locationCount = locations?.length || 0;

    // Transport types and their total durations, aggregated over all stops
    const allStops = connections.flatMap(
      (c: ConnectionWithStops) => c.stops || [],
    );

    const connectionTypesSet = new Set<string>();
    allStops.forEach((stop: ConnectionStop) =>
      connectionTypesSet.add(stop.transportType || "other"),
    );
    const connectionTypes = Array.from(connectionTypesSet);
    const connectionTypeStats = connectionTypes.reduce(
      (acc: any, type: string) => {
        const typeStops = allStops.filter(
          (stop: ConnectionStop) => (stop.transportType || "other") === type,
        );
        const totalDuration = typeStops.reduce(
          (sum: number, stop: ConnectionStop) => {
            return sum + (stop.durationHours || 0);
          },
          0,
        );

        acc[type] = {
          count: typeStops.length,
          duration: totalDuration,
        };
        return acc;
      },
      {},
    );

    // Total connection duration across all stops
    const totalConnectionDuration = allStops.reduce(
      (sum: number, stop: ConnectionStop) => {
        return sum + (stop.durationHours || 0);
      },
      0,
    );

    // Activity categories and their costs
    const activityCategories = ["accommodation", "activity", "food_drinks"];

    const activityCategoryStats = activityCategories.reduce(
      (acc: any, category: string) => {
        const categoryActivities = allActivities.filter(
          (a: LocationActivity) => a.category === category,
        );

        const totalCost = categoryActivities.reduce(
          (sum: number, a: LocationActivity) => {
            if (!a.cost) return sum;
            const cost =
              typeof a.cost === "string" ? parseFloat(a.cost) : Number(a.cost);
            return sum + (isNaN(cost) ? 0 : cost);
          },
          0,
        );

        acc[category] = {
          count: categoryActivities.length,
          cost: totalCost,
        };
        return acc;
      },
      {},
    );

    // Total activity count and cost
    const totalActivityCount = allActivities.length;
    const totalActivityCost = allActivities.reduce(
      (sum: number, a: LocationActivity) => {
        if (!a.cost) return sum;
        const cost =
          typeof a.cost === "string" ? parseFloat(a.cost) : Number(a.cost);
        return sum + (isNaN(cost) ? 0 : cost);
      },
      0,
    );

    // Get primary currency
    const currencies = allActivities
      .filter((a: LocationActivity) => a.cost && a.currency)
      .map((a: LocationActivity) => a.currency);
    const primaryCurrency =
      currencies.length > 0
        ? currencies
            .sort(
              (a, b) =>
                currencies.filter((c) => c === a).length -
                currencies.filter((c) => c === b).length,
            )
            .pop() || "USD"
        : "USD";

    return {
      locationCount,
      connectionTypes: connectionTypeStats,
      totalConnectionDuration,
      activityCategories: activityCategoryStats,
      totalActivityCount,
      totalActivityCost,
      primaryCurrency,
    };
  }, [locations, connections, allActivities]);

  return {
    connections,
    allActivities,
    statistics: statistics as JourneyStatistics,
  };
}

// Format cost with currency
export const formatCost = (cost: number, currency: string = "USD") => {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cost);
};

// Format duration in hours
export const formatDuration = (hours: number) => {
  if (hours < 1) {
    return `${Math.round(hours * 60)} min`;
  }

  const wholeHours = Math.floor(hours);
  const minutes = Math.round((hours - wholeHours) * 60);

  if (minutes === 0) {
    return `${wholeHours}h`;
  }

  return `${wholeHours}h ${minutes}m`;
};

// Get connection type icon
export const getConnectionTypeIcon = (type: string) => {
  switch (type) {
    case "flight":
      return "✈️";
    case "train":
      return "🚄";
    case "car":
      return "🚗";
    case "ferry":
      return "⛴️";
    case "bus":
      return "🚌";
    default:
      return "🚶";
  }
};

// Get formatted connection type name
export const getFormattedConnectionType = (type: string) => {
  return type.charAt(0).toUpperCase() + type.slice(1);
};
