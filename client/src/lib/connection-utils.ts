import {
  Car,
  Train,
  Plane,
  Ship,
  Bus,
  MoreHorizontal,
  type LucideIcon,
} from "lucide-react";
import { ConnectionWithStops, TransportType, transportTypes } from "@shared/schema";

export { transportTypes };

export const transportIcons: Record<string, LucideIcon> = {
  car: Car,
  train: Train,
  plane: Plane,
  ferry: Ship,
  bus: Bus,
  other: MoreHorizontal,
};

export const transportColors: Record<string, string> = {
  car: "from-teal-500 to-teal-600",
  train: "from-green-500 to-green-600",
  plane: "from-purple-500 to-purple-600",
  ferry: "from-cyan-500 to-cyan-600",
  bus: "from-orange-500 to-orange-600",
  other: "from-gray-500 to-gray-600",
};

export const transportNames: Record<string, string> = {
  car: "Car",
  train: "Train",
  plane: "Plane",
  ferry: "Ferry",
  bus: "Bus",
  other: "Other",
};

export interface ConnectionSummary {
  /** Sum of all stop durations, in hours (0 if none set) */
  totalHours: number;
  /** e.g. "2 days" or "5 hrs", or null when no stop has a duration */
  durationLabel: string | null;
  /** Distinct transport types in stop order, e.g. ["car", "ferry"] */
  types: TransportType[];
  /** e.g. "Car + Ferry" */
  typeLabel: string;
  /** e.g. "2 days · Car + Ferry" */
  label: string;
}

// Format a duration in hours as a compact label, switching to days above 24h
export function formatConnectionDuration(hours: number): string {
  if (hours >= 24) {
    const days = Math.round((hours / 24) * 10) / 10;
    return `${days} ${days === 1 ? "day" : "days"}`;
  }
  const rounded = Math.round(hours * 10) / 10;
  return `${rounded} ${rounded === 1 ? "hr" : "hrs"}`;
}

// Summarise a connection's stops: total duration + distinct transport types
export function summarizeConnection(
  connection: ConnectionWithStops,
): ConnectionSummary {
  const stops = connection.stops || [];

  const totalHours = stops.reduce(
    (sum, stop) => sum + (stop.durationHours || 0),
    0,
  );
  const durationLabel = totalHours > 0 ? formatConnectionDuration(totalHours) : null;

  const types: TransportType[] = [];
  for (const stop of stops) {
    const type = (stop.transportType || "other") as TransportType;
    if (!types.includes(type)) {
      types.push(type);
    }
  }

  const typeLabel = types.map((type) => transportNames[type] || type).join(" + ");
  const label = durationLabel ? `${durationLabel} · ${typeLabel}` : typeLabel;

  return { totalHours, durationLabel, types, typeLabel, label };
}
