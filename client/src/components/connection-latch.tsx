import { Plus, Route } from "lucide-react";
import { ConnectionWithStops } from "@shared/schema";
import { summarizeConnection, transportIcons } from "@/lib/connection-utils";
import { cn } from "@/lib/utils";

interface ConnectionLatchProps {
  /** The connection in this gap (between two adjacent locations), if defined */
  connection?: ConnectionWithStops | null;
  /** Open the connection page for this gap */
  onClick?: () => void;
  /** Highlighted while this gap's connection page is open */
  selected?: boolean;
}

/**
 * Small "latch" chip shown between two adjacent location cards, summarising
 * the travel between them — e.g. "2 days · Car + Ferry".
 * Without a connection it renders a subtle "add travel" affordance.
 */
export default function ConnectionLatch({
  connection,
  onClick,
  selected = false,
}: ConnectionLatchProps) {
  const hasStops = !!connection && connection.stops.length > 0;
  const summary = hasStops ? summarizeConnection(connection!) : null;

  // Named inline stops along the way, e.g. "via Calais, Rest stop"
  const stopNames = hasStops
    ? connection!.stops
        .map((stop) => stop.name?.trim())
        .filter((name): name is string => !!name)
    : [];
  const tooltip = hasStops
    ? stopNames.length > 0
      ? `Show travel — via ${stopNames.join(", ")}`
      : "Show travel between these locations"
    : "Add travel between these locations";

  return (
    <div className="flex justify-center relative z-10">
      <button
        type="button"
        title={tooltip}
        onClick={(e) => {
          e.stopPropagation();
          onClick?.();
        }}
        aria-pressed={selected}
        className={cn(
          "flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-0.5 text-xs shadow-sm",
          "transition-all duration-150 hover:shadow-md hover:border-primary/50",
          hasStops
            ? "border-gray-200 text-gray-600"
            : "border-dashed border-gray-300 text-gray-400 hover:text-primary",
          selected &&
            "border-primary bg-primary/5 text-primary ring-2 ring-primary/30",
        )}
      >
        {hasStops && summary ? (
          <>
            <span className="flex items-center gap-0.5">
              {summary.types.map((type) => {
                const Icon = transportIcons[type] || Route;
                return <Icon key={type} className="w-3 h-3 text-primary" />;
              })}
            </span>
            <span className="font-medium whitespace-nowrap">
              {summary.label}
            </span>
          </>
        ) : (
          <>
            <Plus className="w-3 h-3" />
            <span className="whitespace-nowrap">Travel</span>
          </>
        )}
      </button>
    </div>
  );
}
