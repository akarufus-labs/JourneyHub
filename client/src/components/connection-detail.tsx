import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  ExternalLink,
  Flag,
  Home,
  MapPin,
  Pencil,
  Plus,
  Route,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  ConnectionStop,
  ConnectionWithStops,
  Journey,
  Location,
  TransportType,
} from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { cn, normalizeCoordinates } from "@/lib/utils";
import {
  formatConnectionDuration,
  summarizeConnection,
  transportColors,
  transportIcons,
  transportNames,
  transportTypes,
} from "@/lib/connection-utils";
import {
  directionsEmbedUrlFor,
  directionsUrlFor,
  GapEndpoint,
  resolveGap,
  routeWaypointsOf,
} from "@/lib/journey-gaps";
import { extractLocationDataFromMapsUrl } from "@/lib/google-maps-utils";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import MapInfoLine from "@/components/map-info-line";

interface ConnectionDetailProps {
  journey: Journey;
  locations?: Location[];
  connections?: ConnectionWithStops[];
  /** The gap this page shows (-1 = from the journey start, L-1 = to its finish) */
  gapIndex: number;
}

const endpointIcons: Record<GapEndpoint["kind"], LucideIcon> = {
  start: Home,
  location: MapPin,
  finish: Flag,
};

// ---------------------------------------------------------------------------
// Header: the two places side by side, the travel summary in between
// ---------------------------------------------------------------------------

function EndpointCard({
  label,
  endpoint,
}: {
  label: string;
  endpoint: GapEndpoint;
}) {
  const Icon = endpointIcons[endpoint.kind];
  const coords = endpoint.coordinates;
  return (
    <div className="flex-1 min-w-0 rounded-3xl bg-white/50 border border-white/70 p-5 shadow-sm">
      <p className="text-xs uppercase tracking-wider text-slate-500">{label}</p>
      <div className="mt-2 flex items-center gap-3">
        <span className="h-11 w-11 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="text-2xl font-bold font-heading text-slate-900 leading-tight truncate">
            {endpoint.title}
          </h3>
          {coords && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" />
              {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Read-only route: From → leg → stop → … → leg → To
// ---------------------------------------------------------------------------

function PlaceRow({
  icon: Icon,
  label,
  title,
  coordinates,
  mapsUrl,
  onEdit,
}: {
  icon: LucideIcon;
  label: string;
  title: string;
  coordinates?: { lat?: number | null; lng?: number | null } | null;
  mapsUrl?: string | null;
  /** Shown as a pencil on the right when the row can be edited in place */
  onEdit?: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-black/5">
      <span className="h-9 w-9 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">
          {label}
        </p>
        <p className="font-medium text-slate-900 truncate">{title}</p>
        <MapInfoLine coordinates={coordinates} mapsUrl={mapsUrl} />
      </div>
      {onEdit && (
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 rounded-full text-slate-400 hover:text-primary"
          onClick={onEdit}
          title="Edit stop"
        >
          <Pencil className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

function LegRow({
  stop,
  onEdit,
}: {
  stop: ConnectionStop;
  onEdit?: () => void;
}) {
  const type = (stop.transportType || "other") as TransportType;
  const Icon = transportIcons[type];
  return (
    <div className="ml-8 border-l-2 border-dashed border-slate-300 py-2 pl-6">
      <div className="flex items-center gap-3 rounded-2xl bg-white/70 px-4 py-2.5 ring-1 ring-black/5">
        <span
          className={cn(
            "h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br flex items-center justify-center",
            transportColors[type],
          )}
        >
          <Icon className="h-4 w-4 text-white" />
        </span>
        <span className="flex-1 text-sm font-medium text-slate-700">
          {transportNames[type] || type}
        </span>
        {stop.durationHours != null && stop.durationHours > 0 && (
          <span className="text-sm text-slate-500 flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {formatConnectionDuration(stop.durationHours)}
          </span>
        )}
        {onEdit && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 rounded-full text-slate-400 hover:text-primary"
            onClick={onEdit}
            title="Edit leg"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inline editors: change one stop or one leg without leaving the route view
// ---------------------------------------------------------------------------

/** What the API needs for one leg row (name + map info of its stop) */
type StopPayload = {
  name: string | null;
  coordinates: { lat: number; lng: number } | null;
  googleMapsUrl: string | null;
  transportType: TransportType;
  durationHours: number | null;
};

const stopPayload = (stop: ConnectionStop): StopPayload => ({
  name: stop.name,
  coordinates: normalizeCoordinates(stop.coordinates),
  googleMapsUrl: stop.googleMapsUrl,
  transportType: (stop.transportType || "other") as TransportType,
  durationHours: stop.durationHours,
});

/** Coordinates (and a name) read from a Google Maps link, or an error */
const readStopFromLink = async (url: string) => {
  const data = await extractLocationDataFromMapsUrl(url);
  if (!data?.coordinates) {
    throw new Error("Unable to read a location from that link");
  }
  return { coordinates: data.coordinates, title: data.title };
};

function StopInlineEditor({
  stop,
  saving,
  onSave,
  onCancel,
}: {
  stop: ConnectionStop;
  saving: boolean;
  onSave: (patch: Partial<StopPayload>) => void;
  onCancel: () => void;
}) {
  const { toast } = useToast();
  const coords = normalizeCoordinates(stop.coordinates);
  const [name, setName] = useState(stop.name || "");
  const [mapsUrl, setMapsUrl] = useState(stop.googleMapsUrl || "");
  const [lat, setLat] = useState(coords ? String(coords.lat) : "");
  const [lng, setLng] = useState(coords ? String(coords.lng) : "");
  const [isExtracting, setIsExtracting] = useState(false);

  const parsedLat = parseFloat(lat);
  const parsedLng = parseFloat(lng);
  const hasCoords = Number.isFinite(parsedLat) && Number.isFinite(parsedLng);

  const extract = async () => {
    if (!mapsUrl.trim()) return;
    setIsExtracting(true);
    try {
      const data = await readStopFromLink(mapsUrl.trim());
      setLat(String(data.coordinates.lat));
      setLng(String(data.coordinates.lng));
      if (data.title && !name.trim()) setName(data.title);
      toast({ title: "Stop location extracted" });
    } catch (error) {
      toast({
        title: "Could not extract data",
        description:
          error instanceof Error ? error.message : "Failed to read the link",
        variant: "destructive",
      });
    } finally {
      setIsExtracting(false);
    }
  };

  return (
    <div className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-2 ring-primary/40 space-y-2">
      <div className="flex items-center gap-3">
        <span className="h-9 w-9 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
          <MapPin className="h-4 w-4" />
        </span>
        <Input
          type="text"
          placeholder="Stop name, e.g. Calais"
          className="flex-1"
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 pl-12">
        <Input
          type="url"
          placeholder="Google Maps link (optional)"
          value={mapsUrl}
          onChange={(e) => setMapsUrl(e.target.value)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10"
          disabled={isExtracting || !mapsUrl.trim()}
          onClick={extract}
        >
          {isExtracting ? (
            <>
              <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mr-2" />
              Extracting…
            </>
          ) : (
            <>
              <Download className="h-4 w-4 mr-2" />
              Extract
            </>
          )}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2 pl-12">
        <Input
          type="number"
          step="any"
          placeholder="Latitude"
          value={lat}
          onChange={(e) => setLat(e.target.value)}
        />
        <Input
          type="number"
          step="any"
          placeholder="Longitude"
          value={lng}
          onChange={(e) => setLng(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pl-12">
        <p className="text-xs text-slate-500">
          {hasCoords
            ? `${parsedLat.toFixed(4)}, ${parsedLng.toFixed(4)}`
            : "Paste a Google Maps link and click Extract, or type the coordinates."}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={onCancel}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="rounded-full px-4"
            disabled={saving}
            onClick={() =>
              onSave({
                name: name.trim() || null,
                googleMapsUrl: mapsUrl.trim() || null,
                coordinates: hasCoords
                  ? { lat: parsedLat, lng: parsedLng }
                  : null,
              })
            }
          >
            {saving ? "Saving…" : "Save stop"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function LegInlineEditor({
  stop,
  saving,
  onSave,
  onCancel,
}: {
  stop: ConnectionStop;
  saving: boolean;
  onSave: (patch: Partial<StopPayload>) => void;
  onCancel: () => void;
}) {
  const [transportType, setTransportType] = useState<TransportType>(
    (stop.transportType || "other") as TransportType,
  );
  const [hours, setHours] = useState(
    stop.durationHours != null ? String(stop.durationHours) : "",
  );
  const Icon = transportIcons[transportType];
  return (
    <div className="ml-8 border-l-2 border-dashed border-slate-300 py-2 pl-6">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white px-3 py-2 ring-2 ring-primary/40">
        <span
          className={cn(
            "h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br flex items-center justify-center",
            transportColors[transportType],
          )}
        >
          <Icon className="h-4 w-4 text-white" />
        </span>
        <Select
          value={transportType}
          onValueChange={(value) => setTransportType(value as TransportType)}
        >
          <SelectTrigger className="flex-1 min-w-[140px] bg-white">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {transportTypes.map((type) => {
              const TypeIcon = transportIcons[type];
              return (
                <SelectItem key={type} value={type}>
                  <div className="flex items-center gap-2">
                    <TypeIcon className="h-4 w-4 text-gray-500" />
                    {transportNames[type]}
                  </div>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-1.5 shrink-0">
          <Input
            type="number"
            step="0.1"
            min="0"
            placeholder="0"
            className="w-20 bg-white"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
          <span className="text-sm text-slate-500">hrs</span>
        </div>
        <div className="flex gap-2 ml-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={onCancel}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            className="rounded-full px-4"
            disabled={saving}
            onClick={() => {
              const parsed = parseFloat(hours);
              onSave({
                transportType,
                durationHours: Number.isFinite(parsed) ? parsed : null,
              });
            }}
          >
            {saving ? "Saving…" : "Save leg"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Route editor: the same chain, editable, with map info per stop
// ---------------------------------------------------------------------------

interface StopDraft {
  name: string;
  mapsUrl: string;
  lat: string;
  lng: string;
}

// One transport segment; `stop` is the inline stop this leg departs from
// (unused for the first leg, which departs the origin)
interface LegDraft {
  transportType: TransportType;
  durationHours: string;
  stop: StopDraft;
}

const emptyStop = (): StopDraft => ({
  name: "",
  mapsUrl: "",
  lat: "",
  lng: "",
});
const emptyLeg = (): LegDraft => ({
  transportType: "car",
  durationHours: "",
  stop: emptyStop(),
});

const draftsFrom = (connection: ConnectionWithStops | null): LegDraft[] => {
  const stops = connection?.stops || [];
  if (stops.length === 0) return [emptyLeg()];
  return stops.map((stop, index) => {
    const coords = normalizeCoordinates(stop.coordinates);
    return {
      transportType: (stop.transportType || "other") as TransportType,
      durationHours:
        stop.durationHours != null ? String(stop.durationHours) : "",
      stop:
        index === 0
          ? emptyStop()
          : {
              name: stop.name || "",
              mapsUrl: stop.googleMapsUrl || "",
              lat: coords ? String(coords.lat) : "",
              lng: coords ? String(coords.lng) : "",
            },
    };
  });
};

function RouteEditor({
  journeyId,
  gapIndex,
  gap,
  connection,
  onDone,
  onRemoved,
}: {
  journeyId: number;
  gapIndex: number;
  gap: { from: GapEndpoint; to: GapEndpoint };
  connection: ConnectionWithStops | null;
  onDone: () => void;
  onRemoved: () => void;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [legs, setLegs] = useState<LegDraft[]>(() => draftsFrom(connection));
  const [extractingIndex, setExtractingIndex] = useState<number | null>(null);

  const invalidateConnections = () =>
    queryClient.invalidateQueries({
      queryKey: [`/api/journeys/${journeyId}/connections`],
    });

  const saveMutation = useMutation({
    mutationFn: async (drafts: LegDraft[]) => {
      const response = await apiRequest(
        `/api/journeys/${journeyId}/connections/${gapIndex}`,
        {
          method: "PUT",
          body: JSON.stringify({
            stops: drafts.map((leg, index) => {
              const lat = parseFloat(leg.stop.lat);
              const lng = parseFloat(leg.stop.lng);
              const hasCoords =
                index > 0 && Number.isFinite(lat) && Number.isFinite(lng);
              return {
                name: index === 0 ? null : leg.stop.name.trim() || null,
                coordinates: hasCoords ? { lat, lng } : null,
                googleMapsUrl:
                  index === 0 ? null : leg.stop.mapsUrl.trim() || null,
                transportType: leg.transportType,
                durationHours:
                  leg.durationHours.trim() === ""
                    ? null
                    : parseFloat(leg.durationHours),
              };
            }),
          }),
        },
      );
      if (!response.ok) throw new Error("Failed to save connection");
      return response.json();
    },
    onSuccess: () => {
      invalidateConnections();
      toast({ title: "Connection saved" });
      onDone();
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest(
        `/api/journeys/${journeyId}/connections/${gapIndex}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw new Error("Failed to remove connection");
    },
    onSuccess: () => {
      invalidateConnections();
      toast({ title: "Connection removed" });
      onRemoved();
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const isPending = saveMutation.isPending || deleteMutation.isPending;

  const updateLeg = (index: number, patch: Partial<LegDraft>) =>
    setLegs((prev) =>
      prev.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)),
    );
  const updateStop = (index: number, patch: Partial<StopDraft>) =>
    setLegs((prev) =>
      prev.map((leg, i) =>
        i === index ? { ...leg, stop: { ...leg.stop, ...patch } } : leg,
      ),
    );

  // Adding a stop appends a leg; the boundary before it becomes the stop
  const addStop = () => setLegs((prev) => [...prev, emptyLeg()]);
  // Removing the stop before leg `index` drops that leg
  const removeStopAt = (index: number) =>
    setLegs((prev) => prev.filter((_, i) => i !== index));

  // Fill a stop's coordinates (and an empty name) from its Google Maps link
  const extractStop = async (index: number) => {
    const url = legs[index].stop.mapsUrl.trim();
    if (!url) return;
    setExtractingIndex(index);
    try {
      const data = await extractLocationDataFromMapsUrl(url);
      if (data?.coordinates) {
        updateStop(index, {
          lat: String(data.coordinates.lat),
          lng: String(data.coordinates.lng),
          ...(data.title && !legs[index].stop.name.trim()
            ? { name: data.title }
            : {}),
        });
        toast({ title: "Stop location extracted" });
      } else {
        toast({
          title: "Could not extract data",
          description: "Unable to read a location from that link",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Could not extract data",
        description:
          error instanceof Error ? error.message : "Failed to read the link",
        variant: "destructive",
      });
    } finally {
      setExtractingIndex(null);
    }
  };

  const totalHours = legs.reduce((sum, leg) => {
    const hours = parseFloat(leg.durationHours);
    return sum + (isNaN(hours) ? 0 : hours);
  }, 0);

  const handleSave = () => {
    if (legs.length === 0) {
      if (connection) deleteMutation.mutate();
      else onDone();
      return;
    }
    saveMutation.mutate(legs);
  };

  const FromIcon = endpointIcons[gap.from.kind];
  const ToIcon = endpointIcons[gap.to.kind];

  return (
    <div className="space-y-2">
      <PlaceRow
        icon={FromIcon}
        label="From"
        title={gap.from.title}
        coordinates={gap.from.coordinates}
        mapsUrl={gap.from.mapsUrl}
      />

      {legs.map((leg, index) => {
        const Icon = transportIcons[leg.transportType];
        const lat = parseFloat(leg.stop.lat);
        const lng = parseFloat(leg.stop.lng);
        const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);
        return (
          <div key={index}>
            {/* The stop this leg departs from (every leg except the first) */}
            {index > 0 && (
              <div className="rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-primary/30 space-y-2">
                <div className="flex items-center gap-3">
                  <span className="h-9 w-9 shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                    <MapPin className="h-4 w-4" />
                  </span>
                  <Input
                    type="text"
                    placeholder="Stop name, e.g. Calais"
                    className="flex-1"
                    value={leg.stop.name}
                    onChange={(e) =>
                      updateStop(index, { name: e.target.value })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-slate-400 hover:text-red-600"
                    title="Remove this stop"
                    onClick={() => removeStopAt(index)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 pl-12">
                  <Input
                    type="url"
                    placeholder="Google Maps link (optional)"
                    value={leg.stop.mapsUrl}
                    onChange={(e) =>
                      updateStop(index, { mapsUrl: e.target.value })
                    }
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-10"
                    disabled={
                      extractingIndex !== null || !leg.stop.mapsUrl.trim()
                    }
                    onClick={() => extractStop(index)}
                  >
                    {extractingIndex === index ? (
                      <>
                        <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mr-2" />
                        Extracting…
                      </>
                    ) : (
                      <>
                        <Download className="h-4 w-4 mr-2" />
                        Extract
                      </>
                    )}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 pl-12">
                  <Input
                    type="number"
                    step="any"
                    placeholder="Latitude"
                    value={leg.stop.lat}
                    onChange={(e) => updateStop(index, { lat: e.target.value })}
                  />
                  <Input
                    type="number"
                    step="any"
                    placeholder="Longitude"
                    value={leg.stop.lng}
                    onChange={(e) => updateStop(index, { lng: e.target.value })}
                  />
                </div>
                <p className="pl-12 text-xs text-slate-500">
                  {hasCoords
                    ? `${lat.toFixed(4)}, ${lng.toFixed(4)}`
                    : "Paste a Google Maps link and click Extract, or type the coordinates."}
                </p>
              </div>
            )}

            {/* The leg: how you travel this segment */}
            <div className="ml-8 border-l-2 border-dashed border-slate-300 py-2 pl-6">
              <div className="flex items-center gap-3 rounded-2xl bg-white/70 px-3 py-2 ring-1 ring-black/5">
                <span
                  className={cn(
                    "h-8 w-8 shrink-0 rounded-lg bg-gradient-to-br flex items-center justify-center",
                    transportColors[leg.transportType],
                  )}
                >
                  <Icon className="h-4 w-4 text-white" />
                </span>
                <Select
                  value={leg.transportType}
                  onValueChange={(value) =>
                    updateLeg(index, { transportType: value as TransportType })
                  }
                >
                  <SelectTrigger className="flex-1 bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {transportTypes.map((type) => {
                      const TypeIcon = transportIcons[type];
                      return (
                        <SelectItem key={type} value={type}>
                          <div className="flex items-center gap-2">
                            <TypeIcon className="h-4 w-4 text-gray-500" />
                            {transportNames[type]}
                          </div>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="0"
                    className="w-20 bg-white"
                    value={leg.durationHours}
                    onChange={(e) =>
                      updateLeg(index, { durationHours: e.target.value })
                    }
                  />
                  <span className="text-sm text-slate-500">hrs</span>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full border-dashed bg-white/60"
        onClick={addStop}
      >
        <Plus className="h-4 w-4 mr-1" />
        Add a stop
      </Button>

      <PlaceRow
        icon={ToIcon}
        label="To"
        title={gap.to.title}
        coordinates={gap.to.coordinates}
        mapsUrl={gap.to.mapsUrl}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 pt-3">
        <div className="flex items-center gap-3">
          {connection ? (
            <Button
              type="button"
              variant="ghost"
              className="text-red-600 hover:text-red-700 hover:bg-red-50"
              onClick={() => {
                if (window.confirm("Remove this connection?")) {
                  deleteMutation.mutate();
                }
              }}
              disabled={isPending}
            >
              <Trash2 className="h-4 w-4 mr-1" />
              Remove connection
            </Button>
          ) : (
            <span />
          )}
          {totalHours > 0 && (
            <span className="text-sm text-slate-500">
              Total: {formatConnectionDuration(totalHours)}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            onClick={onDone}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="rounded-full px-5"
            onClick={handleSave}
            disabled={isPending}
          >
            {saveMutation.isPending ? "Saving…" : "Save route"}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The page content
// ---------------------------------------------------------------------------

/**
 * Main-area content for a travel connection: where it goes from and to,
 * the route on a map, the legs and stops (viewable and editable in place)
 * and a few travel statistics.
 */
export default function ConnectionDetail({
  journey,
  locations,
  connections,
  gapIndex,
}: ConnectionDetailProps) {
  const [, navigate] = useLocation();
  const gap = useMemo(
    () => resolveGap(journey, locations, gapIndex),
    [journey, locations, gapIndex],
  );
  const connection =
    connections?.find((conn) => conn.order === gapIndex) ?? null;

  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(true);
  // The stop / leg being edited in place in the route list (by row id)
  const [editingStopId, setEditingStopId] = useState<number | null>(null);
  const [editingLegId, setEditingLegId] = useState<number | null>(null);

  // Save one changed stop or leg by rewriting the route with that row patched
  const saveRowMutation = useMutation({
    mutationFn: async ({
      rowId,
      patch,
      current,
    }: {
      rowId: number;
      patch: Partial<StopPayload>;
      current: ConnectionStop[];
    }) => {
      const response = await apiRequest(
        `/api/journeys/${journey.id}/connections/${gapIndex}`,
        {
          method: "PUT",
          body: JSON.stringify({
            stops: current.map((row) =>
              row.id === rowId
                ? { ...stopPayload(row), ...patch }
                : stopPayload(row),
            ),
          }),
        },
      );
      if (!response.ok) throw new Error("Failed to save connection");
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/journeys/${journey.id}/connections`],
      });
      setEditingStopId(null);
      setEditingLegId(null);
      toast({ title: "Connection saved" });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Start in the editor when there is no route planned yet
  const initialised = useRef(false);
  useEffect(() => {
    if (connections && !initialised.current) {
      initialised.current = true;
      if (!connection) setIsEditing(true);
    }
  }, [connections, connection]);

  // Before the "not found" return below, so the hook order stays constant
  const stops = connection?.stops ?? [];
  const typeBreakdown = useMemo(() => {
    const byType = new Map<TransportType, { legs: number; hours: number }>();
    for (const stop of stops) {
      const type = (stop.transportType || "other") as TransportType;
      const entry = byType.get(type) ?? { legs: 0, hours: 0 };
      entry.legs += 1;
      entry.hours += stop.durationHours || 0;
      byType.set(type, entry);
    }
    return Array.from(byType.entries()).sort((a, b) => b[1].hours - a[1].hours);
  }, [stops]);

  if (!gap) {
    return (
      <div className="flex h-full min-h-[60vh] flex-col items-center justify-center text-center">
        <Route className="h-12 w-12 text-gray-400 mx-auto mb-3" />
        <h3 className="text-lg font-semibold text-gray-600 mb-2">
          Connection not found
        </h3>
        <p className="text-gray-500">
          This travel connection no longer exists. Pick another one from the
          list.
        </p>
      </div>
    );
  }

  const summary = connection ? summarizeConnection(connection) : null;
  const waypoints = routeWaypointsOf(stops);
  const namedStops = stops.slice(1).filter((stop) => stop.name?.trim());
  // Stops the map can't route through because they have no coordinates yet
  const unroutedStops = stops
    .slice(1)
    .filter((stop) => !normalizeCoordinates(stop.coordinates));
  const embedUrl = directionsEmbedUrlFor(gap.from, gap.to, waypoints);
  const canShowMap =
    !!(gap.from.coordinates || gap.from.title) &&
    !!(gap.to.coordinates || gap.to.title);

  const FromIcon = endpointIcons[gap.from.kind];
  const ToIcon = endpointIcons[gap.to.kind];

  return (
    <div className="space-y-8">
      {/* Header: from and to side by side, the travel in between */}
      <div className="py-6 lg:py-10">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4">
          <EndpointCard label="From" endpoint={gap.from} />

          <div className="flex md:flex-col items-center justify-center gap-2 shrink-0 md:w-32 text-center">
            {summary && summary.types.length > 0 ? (
              <div className="flex items-center gap-1">
                {summary.types.map((type) => {
                  const Icon = transportIcons[type];
                  return (
                    <span
                      key={type}
                      className={cn(
                        "h-8 w-8 rounded-lg bg-gradient-to-br flex items-center justify-center",
                        transportColors[type],
                      )}
                      title={transportNames[type]}
                    >
                      <Icon className="h-4 w-4 text-white" />
                    </span>
                  );
                })}
              </div>
            ) : (
              <ArrowRight className="h-6 w-6 text-slate-300" />
            )}
            {summary?.durationLabel && (
              <span className="text-sm font-semibold text-slate-700">
                {summary.durationLabel}
              </span>
            )}
            {summary && summary.types.length > 0 && (
              <ArrowRight className="hidden md:block h-5 w-5 text-slate-300" />
            )}
          </div>

          <EndpointCard label="To" endpoint={gap.to} />
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {!isEditing && (
            <Button
              className="rounded-full px-5"
              onClick={() => setIsEditing(true)}
            >
              <Pencil className="h-4 w-4 mr-2" />
              {connection ? "Edit route" : "Plan route"}
            </Button>
          )}
          <Button
            variant="outline"
            className="rounded-full px-5 bg-white/60"
            asChild
          >
            <a
              href={directionsUrlFor(gap.from, gap.to, waypoints)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink className="h-4 w-4 mr-2" />
              Route on Google Maps
            </a>
          </Button>
          {canShowMap && (
            <button
              type="button"
              onClick={() => setIsMapOpen((open) => !open)}
              className="inline-flex items-center gap-1 px-2 text-sm text-slate-400 hover:text-primary transition-colors"
            >
              {isMapOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              {isMapOpen ? "Hide map" : "Show map"}
            </button>
          )}
        </div>
      </div>

      {/* The route on a map, via the named stops */}
      {canShowMap && isMapOpen && (
        <div>
          <div className="w-full rounded-2xl h-96 overflow-hidden ring-1 ring-black/5">
            <iframe
              key={embedUrl}
              src={embedUrl}
              width="100%"
              height="100%"
              title={`Route from ${gap.from.title} to ${gap.to.title}`}
              style={{ border: 0 }}
              allowFullScreen
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            ></iframe>
          </div>
          {(waypoints.length > 0 || unroutedStops.length > 0) && (
            <p className="mt-2 text-xs text-slate-500">
              {waypoints.length > 0 && (
                <>
                  Routed via {waypoints.map((stop) => stop.title).join(", ")}.
                </>
              )}
              {unroutedStops.length > 0 && (
                <>
                  {" "}
                  {unroutedStops
                    .map((stop) => stop.name?.trim() || "An unnamed stop")
                    .join(", ")}{" "}
                  {unroutedStops.length === 1 ? "has" : "have"} no coordinates
                  yet, so the map skips{" "}
                  {unroutedStops.length === 1 ? "it" : "them"}. Edit the route
                  and extract them from a Google Maps link.
                </>
              )}
            </p>
          )}
        </div>
      )}

      {/* The route, leg by leg */}
      <section className="rounded-3xl bg-white/50 border border-white/70 p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Route className="h-5 w-5 text-primary" />
            <h3 className="text-2xl font-bold font-heading text-slate-900">
              Route
            </h3>
          </div>
          {!isEditing && summary?.label && (
            <span className="text-sm text-slate-500">{summary.label}</span>
          )}
        </div>

        <div className="mt-5">
          {isEditing ? (
            <RouteEditor
              key={connection?.id ?? "new"}
              journeyId={journey.id}
              gapIndex={gapIndex}
              gap={gap}
              connection={connection}
              onDone={() => setIsEditing(false)}
              onRemoved={() => navigate(`/journeys/${journey.id}`)}
            />
          ) : stops.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/40 px-4 py-10 text-center">
              <p className="text-slate-600 mb-4">
                No route planned between these two places yet.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setIsEditing(true)}
              >
                <Plus className="h-4 w-4 mr-1" /> Plan the route
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <PlaceRow
                icon={FromIcon}
                label="From"
                title={gap.from.title}
                coordinates={gap.from.coordinates}
                mapsUrl={gap.from.mapsUrl}
              />
              {stops.map((stop, index) => (
                <div key={stop.id}>
                  {index > 0 &&
                    (editingStopId === stop.id ? (
                      <StopInlineEditor
                        stop={stop}
                        saving={saveRowMutation.isPending}
                        onCancel={() => setEditingStopId(null)}
                        onSave={(patch) =>
                          saveRowMutation.mutate({
                            rowId: stop.id,
                            patch,
                            current: stops,
                          })
                        }
                      />
                    ) : (
                      <PlaceRow
                        icon={MapPin}
                        label="Stop"
                        title={stop.name?.trim() || "Unnamed stop"}
                        coordinates={stop.coordinates}
                        mapsUrl={stop.googleMapsUrl}
                        onEdit={() => {
                          setEditingLegId(null);
                          setEditingStopId(stop.id);
                        }}
                      />
                    ))}
                  {editingLegId === stop.id ? (
                    <LegInlineEditor
                      stop={stop}
                      saving={saveRowMutation.isPending}
                      onCancel={() => setEditingLegId(null)}
                      onSave={(patch) =>
                        saveRowMutation.mutate({
                          rowId: stop.id,
                          patch,
                          current: stops,
                        })
                      }
                    />
                  ) : (
                    <LegRow
                      stop={stop}
                      onEdit={() => {
                        setEditingStopId(null);
                        setEditingLegId(stop.id);
                      }}
                    />
                  )}
                </div>
              ))}
              <PlaceRow
                icon={ToIcon}
                label="To"
                title={gap.to.title}
                coordinates={gap.to.coordinates}
                mapsUrl={gap.to.mapsUrl}
              />
            </div>
          )}
        </div>
      </section>

      {/* Travel statistics */}
      {stops.length > 0 && !isEditing && (
        <section className="rounded-3xl bg-white/50 border border-white/70 p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" />
            <h3 className="text-2xl font-bold font-heading text-slate-900">
              Travel summary
            </h3>
          </div>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-white px-5 py-5 shadow-sm ring-1 ring-black/5">
              <p className="text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-primary" /> Travel time
              </p>
              <p className="mt-1 text-4xl font-bold text-slate-900">
                {summary && summary.totalHours > 0
                  ? formatConnectionDuration(summary.totalHours)
                  : "–"}
              </p>
              <p className="text-sm text-slate-500">
                across {stops.length} {stops.length === 1 ? "leg" : "legs"}
                {namedStops.length > 0 && (
                  <> via {namedStops.map((stop) => stop.name).join(", ")}</>
                )}
              </p>
              {summary && summary.totalHours === 0 && (
                <p className="mt-3 text-xs text-slate-500">
                  Add a duration to each leg to see the total travel time.
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-white px-5 py-5 shadow-sm ring-1 ring-black/5">
              <p className="text-xs uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Route className="h-3.5 w-3.5 text-primary" /> By transport
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {typeBreakdown.map(([type, value]) => {
                  const Icon = transportIcons[type];
                  const share =
                    summary && summary.totalHours > 0
                      ? (value.hours / summary.totalHours) * 100
                      : 0;
                  return (
                    <li key={type}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 text-slate-700">
                          <Icon className="h-4 w-4 text-primary" />
                          {transportNames[type]}
                          <span className="text-slate-400">
                            · {value.legs} {value.legs === 1 ? "leg" : "legs"}
                          </span>
                        </span>
                        <span className="font-medium text-slate-900">
                          {value.hours > 0
                            ? formatConnectionDuration(value.hours)
                            : "–"}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary/70"
                          style={{ width: `${Math.max(share, 2)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
