import { useLocation } from "wouter";
import { format } from "date-fns";
import { Calendar, Eye } from "lucide-react";
import { Journey } from "@shared/schema";
import { glassPanel, glassDivider, glassText } from "@/lib/glass";

interface JourneyCardProps {
  journey: Journey;
}

export default function JourneyCard({ journey }: JourneyCardProps) {
  const { id, title, imageUrl, startDate, endDate, status } = journey;
  const [, setLocation] = useLocation();

  const statusLabel = () => {
    switch (status) {
      case "upcoming":
        return "Upcoming";
      case "in_progress":
        return "In Progress";
      case "completed":
        return "Completed";
      default:
        return "Unknown";
    }
  };

  const statusClass = () => {
    switch (status) {
      case "upcoming":
        return "bg-sky-300";
      case "in_progress":
        return "bg-primary";
      case "completed":
        return "bg-emerald-400";
      default:
        return "bg-white/70";
    }
  };

  const formatDateRange = (start: Date, end: Date) => {
    const startDate = new Date(start);
    const endDate = new Date(end);
    return `${format(startDate, "MMM d")} - ${format(endDate, "MMM d, yyyy")}`;
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => setLocation(`/journeys/${id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setLocation(`/journeys/${id}`);
        }
      }}
      className="group cursor-pointer bg-white rounded-xl shadow-md overflow-hidden hover:shadow-lg transition-shadow duration-300 border border-[#e9f1f7]"
    >
      <div className="h-60 w-full overflow-hidden relative">
        <img
          src={
            imageUrl ||
            "https://images.unsplash.com/photo-1488646953014-85cb44e25828?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&h=400&q=80"
          }
          alt={title}
          className="w-full h-full object-cover"
        />
        {/* Hover hint that the whole card opens the journey */}
        <div
          className={`absolute top-3 right-3 flex h-9 w-9 items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 ${glassPanel}`}
        >
          <Eye className={`h-4 w-4 ${glassText}`} aria-hidden="true" />
        </div>
        {/* Segmented glass panel (same style as the journey details header):
            title section on top, status and date range side by side beneath,
            divided by hairlines */}
        <div
          className={`absolute bottom-0 left-0 right-0 m-3 overflow-hidden ${glassPanel}`}
        >
          <div className="px-3.5 py-2">
            <h3 className={`truncate text-lg font-bold font-heading ${glassText}`}>
              {title}
            </h3>
          </div>
          <div className={`flex items-stretch ${glassDivider}`}>
            <div
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium ${glassText}`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full shadow-[0_0_4px_rgba(255,255,255,0.8)] ${statusClass()}`}
              />
              {statusLabel()}
            </div>
            <div
              className={`flex flex-1 items-center justify-end gap-1.5 border-l border-white/50 px-3.5 py-1.5 text-xs font-medium ${glassText}`}
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              {formatDateRange(startDate, endDate)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
