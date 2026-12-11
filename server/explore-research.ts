// Shared contract for the activity-exploration research providers.
//
// A provider researches ONE category for ONE location and returns the parsed
// recommendations. Two implementations exist:
//   - explore-provider-api.ts         Anthropic API, billed per token (ANTHROPIC_API_KEY)
//   - explore-provider-claude-code.ts Claude Code CLI, billed to the claude.ai
//                                     subscription of the logged-in user
// Everything the two share — the research brief, the answer shape and the
// tolerant parsing of the model's answer — lives here so the providers stay
// thin and produce identical results.

import { randomUUID } from "crypto";
import { z } from "zod";
import {
  exploreCategories,
  type ExploreCategoryKey,
  type ExploredActivity,
} from "@shared/explore";
import type { Location } from "@shared/schema";

export type ExploreProviderName = "api" | "claude-code";

export interface ExploreProviderStatus {
  provider: ExploreProviderName;
  configured: boolean;
  // One line for logs and the "not configured" API error: what is set up, or
  // what is missing and how to fix it.
  detail: string;
  // Why it is not configured, when the app can do something about it:
  //   "not_logged_in"  Claude Code is installed but has no login — the page
  //                    offers the in-app "Connect Claude" flow
  //   "cli_missing"    the Claude Code CLI could not be found
  reason?: "not_logged_in" | "cli_missing";
}

export interface ResearchProvider {
  readonly name: ExploreProviderName;
  // How many categories this provider comfortably researches at once
  // (overridable with EXPLORE_CONCURRENCY).
  readonly defaultConcurrency: number;
  status(): Promise<ExploreProviderStatus>;
  research(
    location: Location,
    category: ExploreCategoryKey,
  ): Promise<ExploredActivity[]>;
}

const DEFAULT_MODEL = "claude-opus-5";

// Model for both providers; EXPLORE_MODEL overrides (e.g. a plan without
// Opus access, or a cheaper model for quick runs).
export function getResearchModel(): string {
  return process.env.EXPLORE_MODEL?.trim() || DEFAULT_MODEL;
}

export const MAX_SEARCHES_PER_CATEGORY = 6;

// What each category's agent should research. Kept server-side so prompt
// tuning never ships to the client bundle.
const CATEGORY_FOCUS: Record<ExploreCategoryKey, string> = {
  beaches_lakes:
    "beaches and lakes: the best beaches, hidden coves, lakes and swimming spots, snorkeling spots, beach clubs worth visiting",
  mountains:
    "mountain experiences: day hikes and trails, climbing and via ferrata, peaks and viewpoints, cable cars, scenic mountain roads, alpine excursions",
  culture:
    "culture: museums, galleries, castles, churches, archaeological or historical sites, guided cultural tours",
  attractions:
    "attractions specific to this location: festivals and events happening during the stay, iconic landmarks, old towns, markets, natural wonders, famous experiences unique to the area",
  ball_sports:
    "ball sports a traveler can play or watch: soccer pitches and matches, padel and tennis courts, golf, beach volleyball, basketball and similar bookable courts or games",
  fitness_health:
    "fitness and health: yoga and pilates classes, horse riding, gyms and outdoor workouts, running routes, spas, wellness and thermal baths",
  motorsports:
    "motorsport and motorized adventures: motocross and enduro experiences, quad/ATV and buggy tours, e-bike rentals and tours, go-karting, scenic rides",
  water:
    "water activities: boat tours, kayaking and canoeing, stand-up paddling, sailing trips, scuba diving, jet ski and other on-the-water experiences",
};

export function buildResearchPrompt(
  location: Location,
  category: ExploreCategoryKey,
): string {
  const spec = exploreCategories.find((c) => c.key === category)!;
  const coords = location.coordinates as { lat: number; lng: number };
  const start = new Date(location.startDate).toISOString().slice(0, 10);
  const end = new Date(location.endDate).toISOString().slice(0, 10);

  return [
    `You are a travel scout researching real, currently bookable activities for a traveler.`,
    ``,
    `Trip stop: "${location.title}" at coordinates ${coords.lat}, ${coords.lng}.`,
    location.description ? `About the stop: ${location.description}` : null,
    `Visit dates: ${start} to ${end} — prefer options that fit this season.`,
    ``,
    `Research the web for the top options in exactly this category:`,
    `${spec.label} — ${CATEGORY_FOCUS[category]}.`,
    ``,
    `Rules:`,
    `- Only real, existing activities/places reachable from the trip stop (roughly within a 60 minute drive).`,
    `- Prefer well-reviewed options that are currently operating; verify names, prices and links with web search.`,
    `- Return 4 to 6 recommendations. If this category genuinely does not fit the area (e.g. no mountains near a flat coastline), return fewer or an empty list — never invent.`,
    ``,
    `Answer with ONLY one JSON object (no markdown fences, no commentary) of this exact shape:`,
    `{"activities": [{`,
    `  "title": string,`,
    `  "description": string (2-3 sentences),`,
    `  "highlight": string | null (one sentence on why it's worth it),`,
    `  "area": string | null (town or area name),`,
    `  "distanceKm": number | null (approx. distance from the trip stop),`,
    `  "lat": number | null, "lng": number | null (approx. coordinates of the activity),`,
    `  "websiteUrl": string | null (official or booking page),`,
    `  "priceFrom": number | null, "currency": string | null (ISO code, e.g. "EUR"),`,
    `  "priceNotes": string | null (e.g. "per person, 2h tour"),`,
    `  "durationHours": number | null,`,
    `  "difficulty": "easy" | "moderate" | "challenging" | null,`,
    `  "sourceUrls": string[] (up to 3 URLs you relied on)`,
    `}]}`,
  ]
    .filter((line) => line !== null)
    .join("\n");
}

// JSON Schema of the answer above, for providers that can enforce a
// structured output. Deliberately lenient (only title/description required,
// everything else nullable) so a partially known activity is kept rather
// than rejected; parseResearchAnswer() below salvages item by item anyway.
export const researchAnswerJsonSchema = {
  type: "object",
  properties: {
    activities: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          highlight: { type: ["string", "null"] },
          area: { type: ["string", "null"] },
          distanceKm: { type: ["number", "null"] },
          lat: { type: ["number", "null"] },
          lng: { type: ["number", "null"] },
          websiteUrl: { type: ["string", "null"] },
          priceFrom: { type: ["number", "null"] },
          currency: { type: ["string", "null"] },
          priceNotes: { type: ["string", "null"] },
          durationHours: { type: ["number", "null"] },
          difficulty: { type: ["string", "null"] },
          sourceUrls: { type: "array", items: { type: "string" } },
        },
        required: ["title", "description"],
      },
    },
  },
  required: ["activities"],
} as const;

// Tolerant schema for one activity item in the model's JSON answer — a bad
// optional field degrades to null instead of discarding the whole item.
const modelActivitySchema = z.object({
  title: z.string().min(1),
  description: z.string().catch(""),
  highlight: z.string().nullish().catch(null),
  area: z.string().nullish().catch(null),
  distanceKm: z.number().nullish().catch(null),
  lat: z.number().nullish().catch(null),
  lng: z.number().nullish().catch(null),
  websiteUrl: z.string().nullish().catch(null),
  priceFrom: z.number().nullish().catch(null),
  currency: z.string().nullish().catch(null),
  priceNotes: z.string().nullish().catch(null),
  durationHours: z.number().nullish().catch(null),
  difficulty: z.string().nullish().catch(null),
  sourceUrls: z.array(z.string()).catch([]),
});

export function extractJsonObject(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "");
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) {
    throw new Error("The agent's answer contained no JSON object");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}

export function parseResearchAnswer(
  raw: unknown,
  category: ExploreCategoryKey,
): ExploredActivity[] {
  const list = (raw as any)?.activities;
  if (!Array.isArray(list)) {
    throw new Error("The agent's answer had no activities array");
  }
  const activities: ExploredActivity[] = [];
  for (const item of list) {
    const parsed = modelActivitySchema.safeParse(item);
    if (!parsed.success) continue; // salvage the valid items
    const a = parsed.data;
    const hasCoords = typeof a.lat === "number" && typeof a.lng === "number";
    activities.push({
      id: randomUUID(),
      category,
      title: a.title,
      description: a.description,
      highlight: a.highlight ?? null,
      area: a.area ?? null,
      distanceKm: a.distanceKm ?? null,
      coordinates: hasCoords ? { lat: a.lat!, lng: a.lng! } : null,
      websiteUrl: a.websiteUrl ?? null,
      priceFrom: a.priceFrom ?? null,
      currency: a.currency ?? null,
      priceNotes: a.priceNotes ?? null,
      durationHours: a.durationHours ?? null,
      difficulty: a.difficulty ?? null,
      sourceUrls: Array.from(new Set(a.sourceUrls)).slice(0, 3),
      selected: false,
      addedActivityId: null,
    });
  }
  return activities;
}
