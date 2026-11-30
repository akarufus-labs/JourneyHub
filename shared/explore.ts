// Shared types for the agentic activity exploration system.
// The server runs one web-research agent per category in parallel and the
// client polls the job snapshot, so both sides share these shapes.

export const exploreCategories = [
  {
    key: "beaches_lakes",
    label: "Beaches & Lakes",
    hint: "Swimming, Snorkeling, etc.",
    emoji: "🏖️",
  },
  {
    key: "mountains",
    label: "Mountains",
    hint: "Hikes, Climbing, etc.",
    emoji: "⛰️",
  },
  {
    key: "culture",
    label: "Culture",
    hint: "Museums, Galleries, etc.",
    emoji: "🏛️",
  },
  {
    key: "attractions",
    label: "Local Attractions",
    hint: "Festivals, Events, etc.",
    emoji: "🌟",
  },
  {
    key: "ball_sports",
    label: "Ball Sports",
    hint: "Soccer, Padel, etc.",
    emoji: "⚽",
  },
  {
    key: "fitness_health",
    label: "Fitness & Health",
    hint: "Yoga, Riding, etc.",
    emoji: "🧘",
  },
  {
    key: "motorsports",
    label: "Motorsports",
    hint: "Motocross, E-bike, etc.",
    emoji: "🏍️",
  },
  {
    key: "water",
    label: "Water Activities",
    hint: "Boat Tours, Kayaking, etc.",
    emoji: "🛶",
  },
] as const;

export type ExploreCategoryKey = (typeof exploreCategories)[number]["key"];

// One activity recommendation produced by the exploration agent
export interface ExploredActivity {
  id: string;
  category: ExploreCategoryKey;
  title: string;
  description: string;
  highlight: string | null; // one-liner: why this is worth it
  area: string | null; // town/area the activity is in
  distanceKm: number | null; // approx distance from the trip stop
  coordinates: { lat: number; lng: number } | null;
  websiteUrl: string | null;
  priceFrom: number | null;
  currency: string | null;
  priceNotes: string | null;
  durationHours: number | null;
  difficulty: string | null; // easy | moderate | challenging (free-form tolerated)
  sourceUrls: string[];
  // Set once the user adds the recommendation to their activity list
  selected: boolean;
  addedActivityId: number | null;
}

export type ExploreCategoryStatus =
  "pending" | "running" | "completed" | "failed";

export interface CategoryResult {
  category: ExploreCategoryKey;
  status: ExploreCategoryStatus;
  error: string | null;
  activities: ExploredActivity[];
}

export interface ExplorationJob {
  id: string;
  locationId: number;
  status: "running" | "completed" | "failed";
  startedAt: string;
  finishedAt: string | null;
  categories: CategoryResult[];
}
