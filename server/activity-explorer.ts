// Agentic activity exploration: for a location, run one web-research agent per
// activity category in parallel, collect structured recommendations, and keep
// them in an in-memory job the client polls. Selected recommendations are
// converted into location activities by the routes layer.
//
// The research itself is delegated to a provider (see explore-research.ts):
//   EXPLORE_PROVIDER=api          Anthropic API with ANTHROPIC_API_KEY (pay per token)
//   EXPLORE_PROVIDER=claude-code  local Claude Code CLI, billed to the claude.ai
//                                 subscription of the logged-in user
// Unset: "api" when ANTHROPIC_API_KEY is set, otherwise "claude-code".

import { randomUUID } from "crypto";
import {
  exploreCategories,
  type CategoryResult,
  type ExplorationJob,
  type ExploredActivity,
} from "@shared/explore";
import type { Location } from "@shared/schema";
import {
  type ExploreProviderName,
  type ExploreProviderStatus,
  type ResearchProvider,
} from "./explore-research";
import { apiProvider } from "./explore-provider-api";
import { claudeCodeProvider } from "./explore-provider-claude-code";

export type { ExploreProviderStatus } from "./explore-research";

const PROVIDERS: Record<ExploreProviderName, ResearchProvider> = {
  api: apiProvider,
  "claude-code": claudeCodeProvider,
};

let warnedAboutProviderSetting = false;

export function resolveProviderName(): { name: ExploreProviderName; explicit: boolean } {
  const raw = (process.env.EXPLORE_PROVIDER ?? "").trim().toLowerCase();
  if (raw === "api" || raw === "claude-code") {
    return { name: raw, explicit: true };
  }
  if (raw && !warnedAboutProviderSetting) {
    warnedAboutProviderSetting = true;
    console.warn(
      `Unknown EXPLORE_PROVIDER "${raw}" (expected "api" or "claude-code") — auto-detecting instead`,
    );
  }
  return { name: process.env.ANTHROPIC_API_KEY ? "api" : "claude-code", explicit: false };
}

function getProvider(): ResearchProvider {
  return PROVIDERS[resolveProviderName().name];
}

// Which provider is active and whether it is ready to research. The detail
// line is shown to the user when exploration cannot start.
export async function getExplorerStatus(): Promise<ExploreProviderStatus> {
  const { name, explicit } = resolveProviderName();
  const status = await PROVIDERS[name].status();
  if (status.configured || explicit) return status;
  return {
    ...status,
    detail:
      `${status.detail} Either set ANTHROPIC_API_KEY (Anthropic API, billed per token) ` +
      `or install Claude Code, log in, and set EXPLORE_PROVIDER=claude-code to research ` +
      `with your claude.ai subscription.`,
  };
}

function resolveConcurrency(provider: ResearchProvider): number {
  const raw = process.env.EXPLORE_CONCURRENCY?.trim();
  if (raw) {
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= 1) return parsed;
    console.warn(`Ignoring invalid EXPLORE_CONCURRENCY "${raw}" — using the provider default`);
  }
  return provider.defaultConcurrency;
}

// Run `worker` over all items with at most `limit` in flight; never rejects
// (the worker is responsible for recording its own failures).
async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  const queue = [...items];
  const lanes = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift()!;
      await worker(item);
    }
  });
  await Promise.all(lanes);
}

// ---------------------------------------------------------------------------
// Job management (in-memory; one job per location, the latest run wins)
// ---------------------------------------------------------------------------

const jobs = new Map<number, ExplorationJob>();

export function getExploration(locationId: number): ExplorationJob | null {
  return jobs.get(locationId) ?? null;
}

function selectionKey(category: string, title: string): string {
  return `${category}:${title.trim().toLowerCase()}`;
}

export function startExploration(location: Location): ExplorationJob {
  const existing = jobs.get(location.id);
  if (existing && existing.status === "running") {
    return existing;
  }

  // Carry "already added" marks over to the next run: the same venue usually
  // reappears, and it should still show as added instead of inviting a
  // duplicate insert.
  const previousSelections = new Map<string, number>();
  for (const category of existing?.categories ?? []) {
    for (const activity of category.activities) {
      if (activity.selected && activity.addedActivityId !== null) {
        previousSelections.set(
          selectionKey(activity.category, activity.title),
          activity.addedActivityId,
        );
      }
    }
  }

  const job: ExplorationJob = {
    id: randomUUID(),
    locationId: location.id,
    status: "running",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    categories: exploreCategories.map(
      (c): CategoryResult => ({
        category: c.key,
        status: "pending",
        error: null,
        activities: [],
      }),
    ),
  };
  jobs.set(location.id, job);

  void runExploration(job, location, previousSelections);
  return job;
}

async function runExploration(
  job: ExplorationJob,
  location: Location,
  previousSelections: Map<string, number>,
) {
  // Pin the provider for the whole job so a config change mid-run can't mix
  // providers between categories
  const provider = getProvider();

  await runWithConcurrency(
    job.categories,
    resolveConcurrency(provider),
    async (categoryResult) => {
      categoryResult.status = "running";
      try {
        categoryResult.activities = await provider.research(
          location,
          categoryResult.category,
        );
        for (const activity of categoryResult.activities) {
          const addedId = previousSelections.get(
            selectionKey(activity.category, activity.title),
          );
          if (addedId !== undefined) {
            activity.selected = true;
            activity.addedActivityId = addedId;
          }
        }
        categoryResult.status = "completed";
      } catch (error: any) {
        console.error(
          `Exploration failed for ${categoryResult.category} (location ${location.id}, provider ${provider.name}):`,
          error,
        );
        categoryResult.status = "failed";
        categoryResult.error = error?.message || "Research failed";
      }
    },
  );

  job.status = job.categories.some((c) => c.status === "completed")
    ? "completed"
    : "failed";
  job.finishedAt = new Date().toISOString();
}

export function findExploredActivity(
  locationId: number,
  activityId: string,
): ExploredActivity | null {
  const job = jobs.get(locationId);
  if (!job) return null;
  for (const category of job.categories) {
    const activity = category.activities.find((a) => a.id === activityId);
    if (activity) return activity;
  }
  return null;
}

export function markActivitySelected(
  locationId: number,
  activityId: string,
  addedActivityId: number,
): void {
  const activity = findExploredActivity(locationId, activityId);
  if (activity) {
    activity.selected = true;
    activity.addedActivityId = addedActivityId;
  }
}
