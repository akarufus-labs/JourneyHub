// Research provider: Anthropic API (pay-as-you-go, ANTHROPIC_API_KEY).
// One web-research agent per category using the web_search server tool.

import Anthropic from "@anthropic-ai/sdk";
import type { ExploreCategoryKey, ExploredActivity } from "@shared/explore";
import type { Location } from "@shared/schema";
import {
  MAX_SEARCHES_PER_CATEGORY,
  buildResearchPrompt,
  extractJsonObject,
  getResearchModel,
  parseResearchAnswer,
  type ExploreProviderStatus,
  type ResearchProvider,
} from "./explore-research";

// pause_turn continuations: a long server-tool turn can pause several times
const MAX_TURN_RESUMES = 8;

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("ANTHROPIC_API_KEY is not configured");
    }
    client = new Anthropic();
  }
  return client;
}

async function researchCategory(
  location: Location,
  category: ExploreCategoryKey,
): Promise<ExploredActivity[]> {
  const anthropic = getClient();
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    { role: "user", content: buildResearchPrompt(location, category) },
  ];

  for (let resume = 0; resume <= MAX_TURN_RESUMES; resume++) {
    const response = await anthropic.beta.messages.create({
      model: getResearchModel(),
      max_tokens: 16000,
      // Server-side refusal fallback: on a policy decline the API re-runs the
      // request on a fallback model within the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      tools: [
        {
          type: "web_search_20260209",
          name: "web_search",
          max_uses: MAX_SEARCHES_PER_CATEGORY,
        },
      ],
      messages,
    });

    if (response.stop_reason === "pause_turn") {
      // Long server-tool turn paused — append the partial turn and resume
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    if (response.stop_reason === "refusal") {
      throw new Error("The agent declined to research this category");
    }
    if (response.stop_reason === "max_tokens") {
      throw new Error("The agent's answer was cut off — please retry");
    }

    const textBlocks = response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text);
    try {
      // The final answer is normally the last text block; earlier blocks are
      // narration between searches and may contain stray braces.
      return parseResearchAnswer(
        extractJsonObject(textBlocks[textBlocks.length - 1] ?? ""),
        category,
      );
    } catch {
      // Citations can split the JSON answer across blocks — retry on the whole
      return parseResearchAnswer(extractJsonObject(textBlocks.join("")), category);
    }
  }

  throw new Error("The web research did not finish in time — please retry");
}

export const apiProvider: ResearchProvider = {
  name: "api",
  // Independent HTTP requests — all categories can run at once
  defaultConcurrency: 8,

  async status(): Promise<ExploreProviderStatus> {
    const configured = !!process.env.ANTHROPIC_API_KEY;
    return {
      provider: "api",
      configured,
      detail: configured
        ? `Anthropic API (ANTHROPIC_API_KEY, model ${getResearchModel()})`
        : "ANTHROPIC_API_KEY is not set on the server.",
    };
  },

  research: researchCategory,
};
