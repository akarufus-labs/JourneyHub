import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clock,
  Compass,
  ExternalLink,
  Gauge,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/queryClient";
import ConnectClaudeDialog from "@/components/connect-claude-dialog";
import { useToast } from "@/hooks/use-toast";
import {
  exploreCategories,
  type CategoryResult,
  type ExplorationJob,
  type ExploredActivity,
} from "@shared/explore";

interface ExploreLocationProps {
  locationId?: number;
}

const categoryByKey = Object.fromEntries(
  exploreCategories.map((c) => [c.key, c]),
);

function formatPrice(activity: ExploredActivity): string | null {
  if (activity.priceFrom === null) return null;
  return `from ${activity.priceFrom} ${activity.currency || "USD"}`;
}

function formatDuration(hours: number | null): string | null {
  if (hours === null) return null;
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  return `${hours} h`;
}

function mapsUrlFor(activity: ExploredActivity): string {
  const query = activity.coordinates
    ? `${activity.coordinates.lat},${activity.coordinates.lng}`
    : [activity.title, activity.area].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

class ClaudeLoginRequired extends Error {
  constructor() {
    super("Claude is not connected yet");
  }
}

export default function ExploreLocation({ locationId }: ExploreLocationProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [detail, setDetail] = useState<ExploredActivity | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);

  const exploreUrl = `/api/locations/${locationId}/explore/activities`;
  const jobQueryKey = [exploreUrl];

  const { data: job, isLoading } = useQuery<ExplorationJob | null>({
    queryKey: jobQueryKey,
    queryFn: async () => {
      const response = await apiRequest(exploreUrl);
      return response.json();
    },
    enabled: !!locationId,
    refetchInterval: (query) =>
      query.state.data?.status === "running" ? 2500 : false,
  });

  // Detect a running exploration disappearing (server restart wipes the
  // in-memory job store) so the idle screen can say what happened.
  const sawRunningRef = useRef(false);
  useEffect(() => {
    if (job) sawRunningRef.current = job.status === "running";
  }, [job]);
  const jobLost = !job && sawRunningRef.current;

  const startMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch(exploreUrl, { method: "POST", credentials: "include" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        // Claude Code is installed but not signed in: offer the in-app
        // login instead of an error
        if (body?.code === "claude_not_logged_in") throw new ClaudeLoginRequired();
        throw new Error(body?.message || `${response.status} ${response.statusText}`);
      }
      return response.json() as Promise<ExplorationJob>;
    },
    onSuccess: async (startedJob) => {
      // Cancel any in-flight poll so a stale "null" response can't clobber
      // the freshly started job in the cache
      await queryClient.cancelQueries({ queryKey: jobQueryKey });
      queryClient.setQueryData(jobQueryKey, startedJob);
    },
    onError: (error: Error) => {
      if (error instanceof ClaudeLoginRequired) {
        setConnectOpen(true);
        return;
      }
      toast({
        title: "Could not start exploration",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const selectMutation = useMutation({
    mutationFn: async (activityId: string) => {
      const response = await apiRequest(`${exploreUrl}/${activityId}/select`, {
        method: "POST",
      });
      return response.json();
    },
    onSuccess: (_created, activityId) => {
      toast({
        title: "Added to your activities",
        description: "You can find it in the location overview.",
      });
      setDetail((current) =>
        current && current.id === activityId
          ? { ...current, selected: true }
          : current,
      );
      queryClient.invalidateQueries({
        queryKey: [`/api/locations/${locationId}/activities`],
      });
      queryClient.invalidateQueries({ queryKey: jobQueryKey });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not add activity",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const isRunning = job?.status === "running";
  const categoriesWithResults =
    job?.categories.filter((c) => c.activities.length > 0) ?? [];
  const finishedCount =
    job?.categories.filter(
      (c) => c.status === "completed" || c.status === "failed",
    ).length ?? 0;
  const allFailed =
    job?.status === "failed" && categoriesWithResults.length === 0;

  const connectDialog = (
    <ConnectClaudeDialog
      open={connectOpen}
      onOpenChange={setConnectOpen}
      onConnected={() => {
        setConnectOpen(false);
        startMutation.mutate();
      }}
    />
  );

  // Initial fetch in flight — don't flash the idle screen (its enabled button
  // would let a click silently discard an existing job on the server).
  // isLoading, not isPending: a disabled query (no locationId) is permanently
  // pending and must still fall through to the idle screen.
  if (isLoading) {
    return (
      <div className="bg-white rounded-xl border shadow-sm p-8 h-full flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // ------------------------------------------------------------------
  // Idle state: no exploration yet for this location
  // ------------------------------------------------------------------
  if (!job) {
    return (
      <div className="bg-white rounded-xl border shadow-sm p-8 h-full flex flex-col justify-center items-center text-center overflow-y-auto">
        {connectDialog}
        {jobLost && (
          <div className="border border-amber-300 bg-amber-50 text-amber-800 rounded-lg px-4 py-3 text-sm mb-6 max-w-md">
            Your previous exploration was interrupted on the server and its
            results were lost — please explore again.
          </div>
        )}
        <div className="relative mb-5">
          <Compass className="h-16 w-16 text-gray-300 mx-auto" />
          <Sparkles className="h-6 w-6 text-primary absolute -top-1 -right-2" />
        </div>

        <h3 className="text-xl font-semibold text-gray-700 mb-2">
          AI Activity Explorer
        </h3>
        <p className="text-gray-500 mb-6 max-w-md">
          The agent researches the web around this location's coordinates and
          recommends the top activities in these categories — all explored in
          parallel:
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-8 max-w-lg">
          {exploreCategories.map((category) => (
            <div
              key={category.key}
              className="border border-gray-200 rounded-lg px-2 py-2 text-xs text-gray-600 flex flex-col items-center gap-1"
            >
              <span className="text-lg">{category.emoji}</span>
              <span className="font-medium text-gray-700">
                {category.label}
              </span>
              <span className="text-[10px] text-gray-400 leading-tight">
                {category.hint}
              </span>
            </div>
          ))}
        </div>

        <Button
          size="lg"
          disabled={!locationId || startMutation.isPending}
          onClick={() => startMutation.mutate()}
          data-testid="button-start-exploration"
        >
          {startMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              Starting…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4 mr-2" />
              Explore Activities
            </>
          )}
        </Button>
      </div>
    );
  }

  // ------------------------------------------------------------------
  // Running / results state
  // ------------------------------------------------------------------
  return (
    <div className="bg-white rounded-xl border shadow-sm p-6 h-full overflow-y-auto">
      {connectDialog}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xl font-semibold text-gray-700 flex items-center">
          <Sparkles className="h-5 w-5 text-primary mr-2" />
          Activity Recommendations
        </h3>
        {isRunning ? (
          <span className="text-sm text-gray-500 flex items-center">
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            Exploring… {finishedCount}/{job.categories.length}
          </span>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={startMutation.isPending}
            onClick={() => startMutation.mutate()}
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Explore again
          </Button>
        )}
      </div>

      {/* Per-category progress */}
      <div className="grid grid-cols-4 lg:grid-cols-8 gap-2 mb-6">
        {job.categories.map((categoryResult) => (
          <CategoryProgressTile
            key={categoryResult.category}
            result={categoryResult}
          />
        ))}
      </div>

      {allFailed && (
        <div className="border border-red-200 bg-red-50 rounded-lg p-4 text-sm text-red-700 mb-6">
          <p className="font-medium mb-1">The exploration failed.</p>
          <p>{job.categories[0]?.error || "Please try again."}</p>
        </div>
      )}

      {/* Results grouped by category */}
      <div className="space-y-8">
        {categoriesWithResults.map((categoryResult) => {
          const category = categoryByKey[categoryResult.category];
          return (
            <section key={categoryResult.category}>
              <h4 className="font-semibold text-gray-800 mb-3 flex items-center gap-2">
                <span className="text-xl">{category.emoji}</span>
                {category.label}
                <Badge variant="secondary">
                  {categoryResult.activities.length}
                </Badge>
                <span className="text-xs font-normal text-gray-400">
                  {category.hint}
                </span>
              </h4>
              <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-3">
                {categoryResult.activities.map((activity) => (
                  <ActivityCard
                    key={activity.id}
                    activity={activity}
                    onClick={() => setDetail(activity)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {isRunning && categoriesWithResults.length === 0 && (
        <div className="text-center py-10 text-gray-500">
          <Loader2 className="h-8 w-8 mx-auto mb-3 animate-spin text-primary" />
          <p>The agent is searching the web for the best activities…</p>
          <p className="text-sm text-gray-400 mt-1">
            Results appear here as each category finishes.
          </p>
        </div>
      )}

      {/* Detail dialog */}
      <ActivityDetailDialog
        activity={detail}
        onClose={() => setDetail(null)}
        onSelect={(activity) => selectMutation.mutate(activity.id)}
        isSelecting={selectMutation.isPending}
        selectedInJob={
          detail
            ? (job.categories
                .flatMap((c) => c.activities)
                .find((a) => a.id === detail.id)?.selected ?? false)
            : false
        }
      />
    </div>
  );
}

function CategoryProgressTile({ result }: { result: CategoryResult }) {
  const category = categoryByKey[result.category];

  return (
    <div
      className="border border-gray-200 rounded-lg p-2 flex flex-col items-center gap-1 text-center"
      title={result.error ?? `${category.label} — ${category.hint}`}
    >
      <span className="text-lg leading-none">{category.emoji}</span>
      <span className="text-[11px] text-gray-500 leading-tight">
        {category.label}
      </span>
      {result.status === "pending" && (
        <span className="h-4 w-4 rounded-full bg-gray-200" />
      )}
      {result.status === "running" && (
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
      )}
      {result.status === "completed" && (
        <span className="text-xs text-green-600 flex items-center gap-1">
          <Check className="h-3.5 w-3.5" />
          {result.activities.length}
        </span>
      )}
      {result.status === "failed" && (
        <TriangleAlert className="h-4 w-4 text-red-500" />
      )}
    </div>
  );
}

function ActivityCard({
  activity,
  onClick,
}: {
  activity: ExploredActivity;
  onClick: () => void;
}) {
  const price = formatPrice(activity);
  const duration = formatDuration(activity.durationHours);

  return (
    <button
      type="button"
      onClick={onClick}
      className="border border-gray-200 rounded-lg p-4 text-left transition-colors hover:border-primary/40 hover:bg-primary/5 flex flex-col gap-2"
      data-testid={`explored-activity-${activity.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <h5 className="font-medium text-gray-900 leading-snug">
          {activity.title}
        </h5>
        {activity.selected && (
          <Badge className="bg-green-100 text-green-800 hover:bg-green-100 shrink-0">
            <Check className="h-3 w-3 mr-1" />
            Added
          </Badge>
        )}
      </div>

      {(activity.area || activity.distanceKm !== null) && (
        <p className="text-xs text-gray-500 flex items-center gap-1">
          <MapPin className="h-3 w-3 shrink-0" />
          {[
            activity.area,
            activity.distanceKm !== null
              ? `~${Math.round(activity.distanceKm)} km away`
              : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      <p className="text-sm text-gray-600 line-clamp-3">
        {activity.description}
      </p>

      {activity.highlight && (
        <p className="text-xs text-gray-700 bg-primary/5 border border-primary/15 rounded-md px-2 py-1.5 flex gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-primary shrink-0 mt-px" />
          <span className="line-clamp-2">{activity.highlight}</span>
        </p>
      )}

      <div className="flex flex-wrap gap-1.5 mt-auto">
        {price && <Badge variant="outline">{price}</Badge>}
        {duration && (
          <Badge variant="outline">
            <Clock className="h-3 w-3 mr-1" />
            {duration}
          </Badge>
        )}
        {activity.difficulty && (
          <Badge variant="outline" className="capitalize">
            <Gauge className="h-3 w-3 mr-1" />
            {activity.difficulty}
          </Badge>
        )}
      </div>
    </button>
  );
}

function ActivityDetailDialog({
  activity,
  onClose,
  onSelect,
  isSelecting,
  selectedInJob,
}: {
  activity: ExploredActivity | null;
  onClose: () => void;
  onSelect: (activity: ExploredActivity) => void;
  isSelecting: boolean;
  selectedInJob: boolean;
}) {
  if (!activity) return null;

  const category = categoryByKey[activity.category];
  const price = formatPrice(activity);
  const duration = formatDuration(activity.durationHours);
  const isAdded = activity.selected || selectedInJob;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-6">
            <span className="text-xl">{category.emoji}</span>
            {activity.title}
          </DialogTitle>
          {(activity.area || activity.distanceKm !== null) && (
            <DialogDescription className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {[
                activity.area,
                activity.distanceKm !== null
                  ? `~${Math.round(activity.distanceKm)} km from your stop`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </DialogDescription>
          )}
        </DialogHeader>

        <div className="space-y-4">
          <p className="text-sm text-gray-600">{activity.description}</p>

          {activity.highlight && (
            <div className="bg-primary/5 border border-primary/20 rounded-lg p-3 text-sm text-gray-700 flex gap-2">
              <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <span>{activity.highlight}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {price && <Badge variant="outline">{price}</Badge>}
            {duration && (
              <Badge variant="outline">
                <Clock className="h-3 w-3 mr-1" />
                {duration}
              </Badge>
            )}
            {activity.difficulty && (
              <Badge variant="outline" className="capitalize">
                <Gauge className="h-3 w-3 mr-1" />
                {activity.difficulty}
              </Badge>
            )}
          </div>

          {activity.priceNotes && (
            <p className="text-xs text-gray-500">{activity.priceNotes}</p>
          )}

          {activity.coordinates && (
            <div className="rounded-lg overflow-hidden h-48 border">
              <iframe
                src={`https://maps.google.com/maps?q=${activity.coordinates.lat},${activity.coordinates.lng}&z=12&output=embed`}
                width="100%"
                height="100%"
                title={`Map of ${activity.title}`}
                style={{ border: 0 }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {activity.websiteUrl && (
              <Button variant="outline" size="sm" asChild>
                <a
                  href={activity.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                  Website
                </a>
              </Button>
            )}
            <Button variant="outline" size="sm" asChild>
              <a
                href={mapsUrlFor(activity)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapPin className="h-3.5 w-3.5 mr-1.5" />
                Google Maps
              </a>
            </Button>
          </div>

          {activity.sourceUrls.length > 0 && (
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Sources</p>
              <ul className="space-y-0.5">
                {activity.sourceUrls.map((url) => (
                  <li key={url}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-primary hover:underline break-all"
                    >
                      {url}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {isAdded ? (
            <Button disabled variant="outline" className="text-green-700">
              <Check className="h-4 w-4 mr-2" />
              Added to your activities
            </Button>
          ) : (
            <Button onClick={() => onSelect(activity)} disabled={isSelecting}>
              {isSelecting ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Plus className="h-4 w-4 mr-2" />
              )}
              Add to my activities
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
