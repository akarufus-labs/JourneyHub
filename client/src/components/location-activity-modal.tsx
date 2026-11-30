import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Bed, Camera, Utensils, Calendar } from "lucide-react";
import { format } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { Location, LocationActivity } from "@shared/schema";
import { extractLocationDataFromMapsUrl } from "@/lib/google-maps-utils";

const locationActivitySchema = z.object({
  title: z.string().min(2, "Title must be at least 2 characters"),
  description: z.string().optional(),
  category: z.enum(["accommodation", "activity", "food_drinks"]),
  imageUrl: z
    .string()
    .optional()
    .nullable()
    .refine(
      (val) => !val || val === "" || z.string().url().safeParse(val).success,
      {
        message: "Please enter a valid URL",
      },
    ),
  link: z
    .string()
    .optional()
    .nullable()
    .refine(
      (val) => !val || val === "" || z.string().url().safeParse(val).success,
      {
        message: "Please enter a valid URL",
      },
    ),
  googleMapsLink: z
    .string()
    .optional()
    .nullable()
    .refine(
      (val) => !val || val === "" || z.string().url().safeParse(val).success,
      {
        message: "Please enter a valid Google Maps URL",
      },
    ),
  googleMapsUrl: z
    .string()
    .optional()
    .nullable()
    .refine(
      (val) => !val || val === "" || z.string().url().safeParse(val).success,
      {
        message: "Please enter a valid Google Maps URL",
      },
    ),
  coordinates: z
    .object({
      lat: z.number().optional(),
      lng: z.number().optional(),
    })
    .optional()
    .nullable(),
  cost: z
    .union([
      z.number().positive("Cost must be a positive number"),
      z.string().transform((val) => (val === "" ? null : Number(val))),
      z.null(),
    ])
    .optional()
    .nullable(),
  currency: z.string().default("USD"),
  activityDate: z.date().optional().nullable(),
  isWholeDay: z.boolean().default(false),
  startTime: z.date().optional().nullable(),
  endTime: z.date().optional().nullable(),
  durationHours: z.number().optional().nullable(),
  durationDays: z.number().int().optional().nullable(),
  locationId: z.number(),
  status: z
    .enum(["planned", "booked", "confirmed", "completed", "cancelled"])
    .default("planned"),
});

type LocationActivityFormValues = z.infer<typeof locationActivitySchema>;

export type LocationActivityModalTab = "general" | "datetime" | "mapinfo";

interface LocationActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  locationId: number;
  activity?: LocationActivity; // If provided, we're editing; if not, we're adding
  /** Tab shown when the modal opens (defaults to General Info) */
  initialTab?: LocationActivityModalTab;
  /** Pre-fills the activity date, e.g. the day an activity was dropped on */
  initialDate?: Date;
}

export function LocationActivityModal({
  isOpen,
  onClose,
  locationId,
  activity,
  initialTab = "general",
  initialDate,
}: LocationActivityModalProps) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtractingData, setIsExtractingData] = useState(false);
  const [activeTab, setActiveTab] =
    useState<LocationActivityModalTab>(initialTab);

  // Jump to the requested tab each time the modal opens
  useEffect(() => {
    if (isOpen) setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  const isEditing = !!activity;

  // Fetch location data to get date range constraints
  const { data: location } = useQuery<Location>({
    queryKey: [`/api/locations/${locationId}`],
    enabled: !!locationId && isOpen,
  });

  const form = useForm<z.input<typeof locationActivitySchema>, unknown, LocationActivityFormValues>({
    resolver: zodResolver(locationActivitySchema),
    defaultValues: {
      title: "",
      description: "",
      category: "activity",
      imageUrl: "",
      link: "",
      googleMapsLink: "",
      googleMapsUrl: "",
      coordinates: null,
      cost: null,
      currency: "USD",
      activityDate: null,
      isWholeDay: false,
      startTime: null,
      endTime: null,
      durationHours: null,
      durationDays: null,
      locationId,
      status: "planned",
    },
  });

  // Set form values when editing
  useEffect(() => {
    if (activity && isOpen) {
      form.reset({
        title: activity.title,
        description: activity.description || "",
        category: activity.category as
          "accommodation" | "activity" | "food_drinks",
        imageUrl: activity.imageUrl || "",
        link: activity.link || "",
        googleMapsLink: activity.googleMapsLink || "",
        googleMapsUrl: activity.googleMapsUrl || "",
        coordinates: activity.coordinates
          ? JSON.parse(activity.coordinates)
          : null,
        cost:
          typeof activity.cost === "string"
            ? parseFloat(activity.cost)
            : activity.cost,
        currency: activity.currency || "USD",
        activityDate:
          initialDate ??
          (activity.activityDate ? new Date(activity.activityDate) : null),
        isWholeDay: activity.isWholeDay === "true",
        startTime: activity.startTime ? new Date(activity.startTime) : null,
        endTime: activity.endTime ? new Date(activity.endTime) : null,
        durationHours: activity.durationHours || null,
        durationDays: activity.durationDays || null,
        locationId: activity.locationId,
        status:
          (activity.status as
            "planned" | "booked" | "confirmed" | "completed" | "cancelled") ||
          "planned",
      });
    } else if (!activity && isOpen) {
      // Reset for new activity
      form.reset({
        title: "",
        description: "",
        category: "activity",
        imageUrl: "",
        link: "",
        googleMapsLink: "",
        googleMapsUrl: "",
        coordinates: null,
        cost: null,
        currency: "USD",
        activityDate: initialDate ?? null,
        isWholeDay: false,
        startTime: null,
        endTime: null,
        durationHours: null,
        durationDays: null,
        locationId,
        status: "planned",
      });
    }
  }, [activity, isOpen, form, locationId, initialDate]);

  const createActivityMutation = useMutation({
    mutationFn: async (data: LocationActivityFormValues) => {
      // Transform boolean to string and coordinates to JSON string for database storage
      const transformedData = {
        ...data,
        isWholeDay: data.isWholeDay ? "true" : "false",
        coordinates: data.coordinates ? JSON.stringify(data.coordinates) : null,
      };

      const response = await apiRequest(
        `/api/locations/${locationId}/activities`,
        {
          method: "POST",
          body: JSON.stringify(transformedData),
        },
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to create activity");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/locations/${locationId}/activities`],
      });
      toast({
        title: "Activity added",
        description: "Your activity has been successfully added.",
      });
      onClose();
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: `Failed to add activity: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const updateActivityMutation = useMutation({
    mutationFn: async (data: LocationActivityFormValues) => {
      if (!activity) throw new Error("No activity to update");

      // Transform boolean to string and coordinates to JSON string for database storage
      const transformedData = {
        ...data,
        isWholeDay: data.isWholeDay ? "true" : "false",
        coordinates: data.coordinates ? JSON.stringify(data.coordinates) : null,
      };

      const response = await apiRequest(
        `/api/location-activities/${activity.id}`,
        {
          method: "PATCH",
          body: JSON.stringify(transformedData),
        },
      );
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Failed to update activity");
      }
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/locations/${locationId}/activities`],
      });
      toast({
        title: "Activity updated",
        description: "Your activity has been successfully updated.",
      });
      onClose();
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: `Failed to update activity: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const handleClose = () => {
    if (!isSubmitting && !isExtractingData) {
      form.reset();
      onClose();
    }
  };

  const handleExtractFromMapsUrl = async () => {
    const googleMapsUrl = form.getValues("googleMapsUrl");

    if (!googleMapsUrl) {
      toast({
        title: "No Google Maps URL",
        description: "Please enter a Google Maps URL first",
        variant: "destructive",
      });
      return;
    }

    setIsExtractingData(true);

    try {
      const locationData = await extractLocationDataFromMapsUrl(googleMapsUrl);

      if (locationData) {
        if (isEditing) {
          // Ask user if they want to overwrite existing data when editing
          const shouldOverwrite = window.confirm(
            "This will overwrite existing location data with information from Google Maps. Continue?",
          );

          if (!shouldOverwrite) {
            setIsExtractingData(false);
            return;
          }
        }

        // Update form with extracted data
        if (locationData.coordinates) {
          form.setValue("coordinates", locationData.coordinates);
        }

        if (locationData.title && (!isEditing || !form.getValues("title"))) {
          form.setValue("title", locationData.title);
        }

        if (
          locationData.description &&
          (!isEditing || !form.getValues("description"))
        ) {
          form.setValue("description", locationData.description);
        }

        if (
          locationData.imageUrl &&
          (!isEditing || !form.getValues("imageUrl"))
        ) {
          form.setValue("imageUrl", locationData.imageUrl);
        }

        toast({
          title: "Location data extracted",
          description:
            "Successfully extracted location information from Google Maps URL",
        });
      } else {
        toast({
          title: "Could not extract data",
          description: "Unable to extract location data from the provided URL",
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error("Error extracting location data:", error);
      toast({
        title: "Error",
        description: "Failed to extract location data",
        variant: "destructive",
      });
    } finally {
      setIsExtractingData(false);
    }
  };

  const onSubmit = async (data: LocationActivityFormValues) => {
    setIsSubmitting(true);
    try {
      if (isEditing) {
        await updateActivityMutation.mutateAsync(data);
      } else {
        await createActivityMutation.mutateAsync(data);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const activityDate = form.watch("activityDate");
  const isWholeDay = form.watch("isWholeDay");

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md h-[600px] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="text-xl font-bold">
            {isEditing ? "Edit Location Activity" : "Add Location Activity"}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col h-full"
          >
            <Tabs
              value={activeTab}
              onValueChange={(value) =>
                setActiveTab(value as LocationActivityModalTab)
              }
              className="flex-1 flex flex-col"
            >
              <TabsList className="grid w-full grid-cols-3 mb-4 flex-shrink-0">
                <TabsTrigger value="general">General Info</TabsTrigger>
                <TabsTrigger value="datetime">Date & Time</TabsTrigger>
                <TabsTrigger value="mapinfo">Map Info</TabsTrigger>
              </TabsList>

              <TabsContent
                value="general"
                className="flex-1 overflow-y-auto space-y-5 pr-2 max-h-[370px]"
              >
                <FormField
                  control={form.control}
                  name="category"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel>Category</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                          className="flex space-x-2"
                        >
                          <div className="flex items-center space-x-2">
                            <RadioGroupItem
                              value="accommodation"
                              id="accommodation"
                            />
                            <label
                              htmlFor="accommodation"
                              className="flex items-center cursor-pointer"
                            >
                              <Bed className="h-4 w-4 mr-1" />
                              <span>Accommodation</span>
                            </label>
                          </div>

                          <div className="flex items-center space-x-2">
                            <RadioGroupItem value="activity" id="activity" />
                            <label
                              htmlFor="activity"
                              className="flex items-center cursor-pointer"
                            >
                              <Camera className="h-4 w-4 mr-1" />
                              <span>Activity</span>
                            </label>
                          </div>

                          <div className="flex items-center space-x-2">
                            <RadioGroupItem
                              value="food_drinks"
                              id="food_drinks"
                            />
                            <label
                              htmlFor="food_drinks"
                              className="flex items-center cursor-pointer"
                            >
                              <Utensils className="h-4 w-4 mr-1" />
                              <span>Food & Drinks</span>
                            </label>
                          </div>
                        </RadioGroup>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Title</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g., Grand Hotel" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description (Optional)</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder="Add details about this activity or place..."
                          className="resize-none"
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="cost"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Cost (Optional)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            {...field}
                            value={field.value === null ? "" : field.value}
                            onChange={(e) => {
                              const value =
                                e.target.value === ""
                                  ? null
                                  : parseFloat(e.target.value);
                              field.onChange(value);
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="currency"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Currency</FormLabel>
                        <FormControl>
                          <select
                            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            {...field}
                          >
                            <option value="USD">USD</option>
                            <option value="EUR">EUR</option>
                            <option value="GBP">GBP</option>
                            <option value="JPY">JPY</option>
                            <option value="CAD">CAD</option>
                            <option value="AUD">AUD</option>
                          </select>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Status</FormLabel>
                      <FormControl>
                        <select
                          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                          {...field}
                        >
                          <option value="planned">Planned</option>
                          <option value="booked">Booked</option>
                          <option value="confirmed">Confirmed</option>
                          <option value="completed">Completed</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="imageUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Image URL (Optional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="https://example.com/image.jpg"
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="link"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Website URL (Optional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="https://example.com"
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

              <TabsContent
                value="datetime"
                className="flex-1 overflow-y-auto space-y-4 pr-2 max-h-[370px]"
              >
                <FormField
                  control={form.control}
                  name="activityDate"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>Activity Date</FormLabel>
                      <Popover>
                        <PopoverTrigger asChild>
                          <FormControl>
                            <Button
                              variant={"outline"}
                              className={cn(
                                "w-full pl-3 text-left font-normal",
                                !field.value && "text-muted-foreground",
                              )}
                            >
                              {field.value ? (
                                format(field.value, "PPP")
                              ) : (
                                <span>Pick a date</span>
                              )}
                              <Calendar className="ml-auto h-4 w-4 opacity-50" />
                            </Button>
                          </FormControl>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <CalendarComponent
                            mode="single"
                            selected={field.value ? field.value : undefined}
                            onSelect={field.onChange}
                            disabled={(date) => {
                              if (!location) return false;
                              const locationStart = new Date(
                                location.startDate,
                              );
                              const locationEnd = new Date(location.endDate);
                              return date < locationStart || date > locationEnd;
                            }}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="isWholeDay"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Whole Day Activity
                        </FormLabel>
                        <div className="text-sm text-muted-foreground">
                          This activity takes the entire day
                        </div>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                {!isWholeDay && (
                  <FormField
                    control={form.control}
                    name="startTime"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Start Time</FormLabel>
                        <FormControl>
                          <div className="flex items-center space-x-2">
                            <div className="flex items-center space-x-1">
                              <Input
                                type="number"
                                min="0"
                                max="23"
                                placeholder="HH"
                                className="w-16 text-center"
                                value={
                                  field.value ? format(field.value, "HH") : ""
                                }
                                onChange={(e) => {
                                  const inputValue = e.target.value;
                                  if (inputValue === "") {
                                    return;
                                  }
                                  const hours = parseInt(inputValue);
                                  if (
                                    !isNaN(hours) &&
                                    hours >= 0 &&
                                    hours <= 23
                                  ) {
                                    if (activityDate) {
                                      const newDate = new Date(activityDate);
                                      const currentMinutes = field.value
                                        ? field.value.getMinutes()
                                        : 0;
                                      newDate.setHours(hours, currentMinutes);
                                      field.onChange(newDate);
                                    } else {
                                      const newDate = new Date();
                                      const currentMinutes = field.value
                                        ? field.value.getMinutes()
                                        : 0;
                                      newDate.setHours(hours, currentMinutes);
                                      field.onChange(newDate);
                                    }
                                  }
                                }}
                              />
                              <span className="text-sm text-gray-500">h</span>
                            </div>
                            <span className="text-gray-400">:</span>
                            <div className="flex items-center space-x-1">
                              <Input
                                type="number"
                                min="0"
                                max="59"
                                placeholder="MM"
                                className="w-16 text-center"
                                value={
                                  field.value ? format(field.value, "mm") : ""
                                }
                                onChange={(e) => {
                                  const inputValue = e.target.value;
                                  if (inputValue === "") {
                                    return;
                                  }
                                  const minutes = parseInt(inputValue);
                                  if (
                                    !isNaN(minutes) &&
                                    minutes >= 0 &&
                                    minutes <= 59
                                  ) {
                                    if (activityDate) {
                                      const newDate = new Date(activityDate);
                                      const currentHours = field.value
                                        ? field.value.getHours()
                                        : 0;
                                      newDate.setHours(currentHours, minutes);
                                      field.onChange(newDate);
                                    } else {
                                      const newDate = new Date();
                                      const currentHours = field.value
                                        ? field.value.getHours()
                                        : 0;
                                      newDate.setHours(currentHours, minutes);
                                      field.onChange(newDate);
                                    }
                                  }
                                }}
                              />
                              <span className="text-sm text-gray-500">min</span>
                            </div>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                <div className="grid grid-cols-2 gap-4">
                  {isWholeDay ? (
                    <FormField
                      control={form.control}
                      name="durationDays"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Duration (Days)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min="1"
                              step="1"
                              {...field}
                              value={field.value || 1}
                              onChange={(e) => {
                                const value =
                                  e.target.value === ""
                                    ? null
                                    : parseInt(e.target.value);
                                field.onChange(value);
                              }}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : (
                    <FormField
                      control={form.control}
                      name="durationHours"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Duration (Hours)</FormLabel>
                          <FormControl>
                            <Input
                              type="number"
                              min="0.5"
                              step="0.5"
                              placeholder="e.g., 2.5"
                              {...field}
                              value={field.value || ""}
                              onChange={(e) => {
                                const value =
                                  e.target.value === ""
                                    ? null
                                    : parseFloat(e.target.value);
                                field.onChange(value);
                              }}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </div>
              </TabsContent>

              <TabsContent
                value="mapinfo"
                className="flex-1 overflow-y-auto space-y-4 pr-2 max-h-[370px]"
              >
                <FormField
                  control={form.control}
                  name="googleMapsUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Google Maps URL (Optional)</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="https://maps.google.com/..."
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExtractFromMapsUrl}
                  disabled={
                    isExtractingData || !form.getValues("googleMapsUrl")
                  }
                  className="w-full"
                >
                  {isExtractingData ? "Extracting..." : "Extract Location Data"}
                </Button>

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="coordinates.lat"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Latitude</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="any"
                            placeholder="e.g., 37.7749"
                            {...field}
                            value={field.value || ""}
                            onChange={(e) => {
                              const value =
                                e.target.value === ""
                                  ? undefined
                                  : parseFloat(e.target.value);
                              field.onChange(value);
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="coordinates.lng"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Longitude</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            step="any"
                            placeholder="e.g., -122.4194"
                            {...field}
                            value={field.value || ""}
                            onChange={(e) => {
                              const value =
                                e.target.value === ""
                                  ? undefined
                                  : parseFloat(e.target.value);
                              field.onChange(value);
                            }}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {form.watch("coordinates") && (
                  <div className="p-3 bg-gray-50 rounded-md">
                    <p className="text-sm text-gray-600">
                      <strong>Coordinates:</strong>{" "}
                      {form.watch("coordinates.lat")},{" "}
                      {form.watch("coordinates.lng")}
                    </p>
                  </div>
                )}
              </TabsContent>
            </Tabs>

            <DialogFooter className="flex-shrink-0 pt-4 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? isEditing
                    ? "Updating..."
                    : "Adding..."
                  : isEditing
                    ? "Update Activity"
                    : "Add Activity"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
