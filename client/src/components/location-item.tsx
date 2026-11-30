import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, differenceInDays } from "date-fns";
import {
  MapPin,
  MoreVertical,
  Edit,
  Trash,
  Plus,
  ChevronUp,
  ChevronDown,
  Calendar,
  Clock,
  Image as ImageIcon,
  Bed,
  Camera,
  Route,
  Utensils,
} from "lucide-react";
import { getQueryFn } from "@/lib/queryClient";
import { LocationActivity } from "@shared/schema";
import { cn } from "@/lib/utils";
import { Location } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Draggable } from "@/components/ui/drag-drop-context";

interface LocationItemProps {
  location: Location;
  onClick?: () => void;
  isSelected?: boolean;
  index?: number;
  isDraggable?: boolean;
  isFirst?: boolean;
  isLast?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onAddAbove?: () => void;
  onAddBelow?: () => void;
  showDates?: boolean;
}

export default function LocationItem({
  location,
  onClick,
  isSelected = false,
  index = 0,
  isDraggable = false,
  isFirst = false,
  isLast = false,
  onMoveUp,
  onMoveDown,
  onEdit,
  onDelete,
  onAddAbove,
  onAddBelow,
  showDates = false,
}: LocationItemProps) {
  const [imageError, setImageError] = useState(false);

  // Fetch location activities to check for accommodation
  const { data: activities = [] } = useQuery({
    queryKey: [`/api/locations/${location.id}/activities`],
    queryFn: getQueryFn<LocationActivity[]>({ on401: "returnNull" }),
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  // Calculate duration
  const duration = useMemo(() => {
    const startDate = new Date(location.startDate);
    const endDate = new Date(location.endDate);
    const days = differenceInDays(endDate, startDate) + 1;
    return `${days} ${days === 1 ? "day" : "days"}`;
  }, [location.startDate, location.endDate]);

  // Format date range
  const dateRange = useMemo(() => {
    const startDate = new Date(location.startDate);
    const endDate = new Date(location.endDate);

    if (startDate.toDateString() === endDate.toDateString()) {
      return format(startDate, "MMM d, yyyy");
    }

    return `${format(startDate, "MMM d")} - ${format(endDate, "MMM d, yyyy")}`;
  }, [location.startDate, location.endDate]);

  // Check activity status for each category
  const getActivityCategoryStatus = useMemo(() => {
    return (category: string) => {
      const categoryActivities = activities.filter(
        (activity: LocationActivity) => activity.category === category,
      );

      if (categoryActivities.length === 0) {
        return "none";
      }

      const hasPlannedOrBooked = categoryActivities.some(
        (activity: LocationActivity) => {
          const status = activity.status || "planned";
          return status === "planned" || status === "booked";
        },
      );

      const allConfirmedOrCompleted = categoryActivities.every(
        (activity: LocationActivity) => {
          const status = activity.status || "planned";
          return status === "confirmed" || status === "completed";
        },
      );

      if (allConfirmedOrCompleted) {
        return "confirmed";
      } else if (hasPlannedOrBooked) {
        return "planned";
      } else {
        return "none";
      }
    };
  }, [activities]);

  const accommodationStatus = getActivityCategoryStatus("accommodation");
  const activityStatus = getActivityCategoryStatus("activity");
  const foodDrinksStatus = getActivityCategoryStatus("food_drinks");

  const content = (
    <div className="relative">
      {/* Start Date Above */}
      {showDates && (
        <div className="text-xs text-gray-500 mb-1 text-center font-medium pt-2">
          {format(new Date(location.startDate), "MMM d, yyyy")}
        </div>
      )}

      <div
        className={cn(
          "bg-white border rounded-xl p-2 shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer",
          isSelected
            ? "border-primary ring-2 ring-primary/20"
            : "border-gray-200",
        )}
        onClick={onClick}
      >
        <div className="flex items-center gap-3">
          {/* Image or Icon */}
          <div className="flex-shrink-0">
            {location.imageUrl && !imageError ? (
              <div className="w-10 h-10 rounded-lg overflow-hidden bg-gray-100">
                <img
                  src={location.imageUrl}
                  alt={location.title}
                  className="w-full h-full object-cover"
                  onError={() => setImageError(true)}
                />
              </div>
            ) : (
              <div className="w-10 h-10 bg-gradient-to-br from-primary/20 to-primary/30 rounded-lg flex items-center justify-center">
                {location.imageUrl && imageError ? (
                  <ImageIcon className="w-6 h-6 text-primary" />
                ) : (
                  <MapPin className="w-6 h-6 text-primary" />
                )}
              </div>
            )}
          </div>

          {/* Content — one-liner: title, duration & activity inline */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              {/* Title, duration & activity indicators inline */}
              <div className="flex items-center gap-3 min-w-0">
                <h4 className="font-semibold text-muted-foreground truncate">
                  {location.title}
                </h4>

                {/* Duration */}
                <div className="flex items-center gap-1 text-xs text-gray-500 flex-shrink-0">
                  <Clock className="w-3 h-3" />
                  <span>{duration}</span>
                </div>

                {/* Activity Status Indicators */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  {/* Accommodation Indicator */}
                  <div
                    title={
                      accommodationStatus === "none"
                        ? "No accommodation yet"
                        : accommodationStatus === "confirmed"
                          ? "All accommodation confirmed/completed"
                          : "Some accommodation planned/booked"
                    }
                  >
                    <Bed
                      className={`w-3 h-3 ${
                        accommodationStatus === "none"
                          ? "text-gray-400"
                          : accommodationStatus === "confirmed"
                            ? "text-green-500"
                            : "text-orange-500"
                      }`}
                    />
                  </div>

                  {/* Activity Indicator */}
                  <div
                    title={
                      activityStatus === "none"
                        ? "No activities yet"
                        : activityStatus === "confirmed"
                          ? "All activities confirmed/completed"
                          : "Some activities planned/booked"
                    }
                  >
                    <Camera
                      className={`w-3 h-3 ${
                        activityStatus === "none"
                          ? "text-gray-400"
                          : activityStatus === "confirmed"
                            ? "text-green-500"
                            : "text-orange-500"
                      }`}
                    />
                  </div>

                  {/* Food & Drinks Indicator */}
                  <div
                    title={
                      foodDrinksStatus === "none"
                        ? "No food & drinks yet"
                        : foodDrinksStatus === "confirmed"
                          ? "All food & drinks confirmed/completed"
                          : "Some food & drinks planned/booked"
                    }
                  >
                    <Utensils
                      className={`w-3 h-3 ${
                        foodDrinksStatus === "none"
                          ? "text-gray-400"
                          : foodDrinksStatus === "confirmed"
                            ? "text-green-500"
                            : "text-orange-500"
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1 flex-shrink-0">
                {/* Move Up/Down */}
                {(onMoveUp || onMoveDown) && (
                  <div className="flex">
                    {onMoveUp && !isFirst && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0 hover:bg-gray-100"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveUp();
                        }}
                      >
                        <ChevronUp className="h-3 w-3 text-muted-foreground" />
                      </Button>
                    )}
                    {onMoveDown && !isLast && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          onMoveDown();
                        }}
                      >
                        <ChevronDown className="h-3 w-3 text-muted-foreground" />
                      </Button>
                    )}
                  </div>
                )}

                {/* Options Menu */}
                {(onEdit || onDelete || onAddAbove || onAddBelow) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 p-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <MoreVertical className="h-3 w-3 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {onAddAbove && (
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddAbove();
                          }}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add Location Above
                        </DropdownMenuItem>
                      )}
                      {onAddBelow && (
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            onAddBelow();
                          }}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Add Location Below
                        </DropdownMenuItem>
                      )}
                      {(onAddAbove || onAddBelow) &&
                        (onEdit || onDelete) && <DropdownMenuSeparator />}
                      {onEdit && (
                        <DropdownMenuItem
                          onClick={(e) => {
                            e.stopPropagation();
                            onEdit();
                          }}
                        >
                          <Edit className="h-4 w-4 mr-2" />
                          Edit Location
                        </DropdownMenuItem>
                      )}
                      {onDelete && (
                        <DropdownMenuItem
                          className="text-red-600"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDelete();
                          }}
                        >
                          <Trash className="h-4 w-4 mr-2" />
                          Delete
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* End Date Below */}
      {showDates && (
        <div className="text-xs text-gray-500 mt-1 text-center font-medium pb-2">
          {format(new Date(location.endDate), "MMM d, yyyy")}
        </div>
      )}
    </div>
  );

  if (isDraggable && typeof index === "number") {
    return (
      <Draggable id={`location-${location.id}`} index={index}>
        {content}
      </Draggable>
    );
  }

  return content;
}
