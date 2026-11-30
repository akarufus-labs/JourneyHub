import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { X, Image, MapPin, Download } from "lucide-react";
import { extractLocationDataFromMapsUrl } from "@/lib/google-maps-utils";
import { normalizeCoordinates } from "@/lib/utils";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle,
  DialogFooter
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { DatePicker } from "@/components/ui/date-picker";

const locationSchema = z.object({
  title: z.string().min(2, "Title must be at least 2 characters"),
  description: z.string().optional(),
  imageUrl: z.string().optional(),
  startDate: z.date({
    error: "Start date is required",
  }),
  endDate: z.date({
    error: "End date is required",
  }),
  coordinates: z.object({
    lat: z.number().optional(),
    lng: z.number().optional(),
  }).optional().nullable(),
  googleMapsUrl: z.string().optional(),
  status: z.string().default("planned"),
  notes: z.any().optional(),
  order: z.number().optional(), // This field will be set on the server
  journeyId: z.number().optional(), // This field will be set on the server
});

type LocationFormValues = z.infer<typeof locationSchema>;

interface AddLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  journeyId: number;
  journeyDateRange?: { startDate: Date; endDate: Date };
  insertPosition?: {
    locationId?: number;
    position?: 'above' | 'below';
  };
  presetDates?: { startDate: Date; endDate: Date };
}

export default function AddLocationModal({ 
  isOpen, 
  onClose, 
  journeyId,
  journeyDateRange,
  insertPosition,
  presetDates
}: AddLocationModalProps) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtractingData, setIsExtractingData] = useState(false);

  const form = useForm<z.input<typeof locationSchema>, unknown, LocationFormValues>({
    resolver: zodResolver(locationSchema),
    defaultValues: {
      title: "",
      description: "",
      imageUrl: "",
      googleMapsUrl: "",
      status: "planned",
      notes: [],
      coordinates: {
        lat: undefined,
        lng: undefined,
      },
    },
  });

  // Update date pickers based on provided dates
  useState(() => {
    if (presetDates) {
      // Use specific preset dates if provided
      form.setValue("startDate", presetDates.startDate);
      form.setValue("endDate", presetDates.endDate);
    } else if (journeyDateRange) {
      // Fall back to journey date range if no presets
      form.setValue("startDate", journeyDateRange.startDate);
      form.setValue("endDate", journeyDateRange.startDate);  // Default to a single day stay
    }
  });

  const createLocationMutation = useMutation({
    mutationFn: async (data: LocationFormValues) => {
      // Ensure we're sending data in the correct format
      const locationData = {
        ...data,
        coordinates: normalizeCoordinates(data.coordinates),
        // Convert dates to ISO strings
        startDate: data.startDate.toISOString(),
        endDate: data.endDate.toISOString(),
        // Add position information if available
        ...(insertPosition && insertPosition.locationId && {
          relativeTo: {
            locationId: insertPosition.locationId,
            position: insertPosition.position
          }
        })
      };

      const response = await apiRequest(`/api/journeys/${journeyId}/locations`, {
        method: "POST",
        body: JSON.stringify(locationData)
      });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/journeys/${journeyId}/locations`] });
      // Also invalidate connections since they'll be auto-created
      queryClient.invalidateQueries({ queryKey: [`/api/journeys/${journeyId}/connections`] });
      toast({
        title: "Location added",
        description: "Your location has been successfully added to the journey.",
      });
      onClose();
      form.reset();
    },
    onError: (error) => {
      console.error("Location creation error:", error);
      toast({
        title: "Error",
        description: `Failed to add location: ${error.message}`,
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
        variant: "destructive"
      });
      return;
    }

    setIsExtractingData(true);

    try {
      const locationData = await extractLocationDataFromMapsUrl(googleMapsUrl);

      if (locationData) {
        // Update form with extracted data
        if (locationData.coordinates) {
          form.setValue("coordinates", locationData.coordinates);
        }

        if (locationData.title && !form.getValues("title")) {
          form.setValue("title", locationData.title);
        }

        if (locationData.description && !form.getValues("description")) {
          form.setValue("description", locationData.description);
        }

        if (locationData.imageUrl && !form.getValues("imageUrl")) {
          form.setValue("imageUrl", locationData.imageUrl);
        }

        toast({
          title: "Location data extracted",
          description: "Successfully extracted location information from Google Maps URL"
        });
      } else {
        toast({
          title: "Could not extract data",
          description: "Unable to extract location data from the provided URL",
          variant: "destructive"
        });
      }
    } catch (error) {
      console.error("Error extracting location data:", error);
      toast({
        title: "Error",
        description: "Failed to extract location data",
        variant: "destructive"
      });
    } finally {
      setIsExtractingData(false);
    }
  };

  const onSubmit = async (data: LocationFormValues) => {
    setIsSubmitting(true);
    try {
      await createLocationMutation.mutateAsync(data);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper function to format coordinates
  const formatCoordinates = (lat?: number, lng?: number) => {
    if (lat === undefined || lng === undefined) return "Not set";
    return `${lat.toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}, ${lng.toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`;
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">
            {insertPosition?.position === 'above' && insertPosition?.locationId
              ? "Add Location Above"
              : insertPosition?.position === 'below' && insertPosition?.locationId
                ? "Add Location Below"
                : "Add New Location"}
          </DialogTitle>
          {insertPosition?.position && insertPosition?.locationId && (
            <p className="text-sm text-muted-foreground mt-1">
              {`Adding ${insertPosition.position} the selected location`}
            </p>
          )}
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <Tabs defaultValue="general" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="general">General Info</TabsTrigger>
                <TabsTrigger value="map">Map Info</TabsTrigger>
              </TabsList>
              
              <TabsContent value="general" className="space-y-4 mt-4">
                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Location Name</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="e.g., Eiffel Tower" 
                          {...field} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormItem className="flex flex-col space-y-1.5">
                    <FormLabel>Start Date</FormLabel>
                    <DatePicker
                      date={form.watch("startDate")}
                      onDateChange={(date) => {
                        if (date) form.setValue("startDate", date);
                      }}
                      placeholder="Select start date"
                    />
                    {form.formState.errors.startDate && (
                      <FormMessage>
                        {form.formState.errors.startDate.message}
                      </FormMessage>
                    )}
                  </FormItem>

                  <FormItem className="flex flex-col space-y-1.5">
                    <FormLabel>End Date</FormLabel>
                    <DatePicker
                      date={form.watch("endDate")}
                      onDateChange={(date) => {
                        if (date) form.setValue("endDate", date);
                      }}
                      placeholder="Select end date"
                    />
                    {form.formState.errors.endDate && (
                      <FormMessage>
                        {form.formState.errors.endDate.message}
                      </FormMessage>
                    )}
                  </FormItem>
                </div>

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Description</FormLabel>
                      <FormControl>
                        <Textarea 
                          placeholder="Add details about this location..."
                          className="resize-none"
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
                          <option value="visited">Visited</option>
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
                      <div className="border border-dashed border-gray-300 rounded-lg p-4 text-center mt-2">
                        <Image className="h-8 w-8 text-primary mx-auto mb-2" />
                        <p className="text-sm text-gray-500 mb-2">
                          Upload an image or provide a URL
                        </p>
                        <div className="flex justify-center space-x-3">
                          <Button type="button" variant="outline" size="sm" className="text-primary">
                            Upload
                          </Button>
                          <span className="text-gray-500 flex items-center">or</span>
                          <Button type="button" variant="outline" size="sm" className="text-primary">
                            Enter URL
                          </Button>
                        </div>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

              <TabsContent value="map" className="space-y-4 mt-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="coordinates.lat"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Latitude</FormLabel>
                        <FormControl>
                          <Input 
                            type="number" 
                            step="0.0001"
                            placeholder="e.g., 48.8584"
                            {...field}
                            onChange={(e) => field.onChange(e.target.value === "" ? undefined : parseFloat(e.target.value))}
                            value={field.value === undefined ? "" : field.value}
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
                            step="0.0001"
                            placeholder="e.g., 2.2945"
                            {...field}
                            onChange={(e) => field.onChange(e.target.value === "" ? undefined : parseFloat(e.target.value))}
                            value={field.value === undefined ? "" : field.value}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className="flex items-center space-x-2 text-sm">
                  <MapPin className="text-primary h-4 w-4" />
                  <p>
                    Coordinates: {formatCoordinates(
                      form.watch("coordinates.lat"), 
                      form.watch("coordinates.lng")
                    )}
                  </p>
                </div>

                <FormField
                  control={form.control}
                  name="googleMapsUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Google Maps Link (Optional)</FormLabel>
                      <FormControl>
                        <Input 
                          placeholder="https://maps.app.goo.gl/your-location-link" 
                          {...field} 
                          value={field.value || ""}
                        />
                      </FormControl>
                      <div className="text-xs text-gray-500 mt-1">
                        Paste a Google Maps link (e.g., https://maps.app.goo.gl/sUEK1UQ4eRtzNuUP9)
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="mt-2 w-full justify-start"
                        onClick={handleExtractFromMapsUrl}
                        disabled={isExtractingData}
                      >
                        {isExtractingData ? (
                          <>
                            <Download className="mr-2 h-4 w-4 animate-spin" />
                            Extracting Data...
                          </>
                        ) : (
                          <>
                            <Download className="mr-2 h-4 w-4" />
                            Extract Location Data
                          </>
                        )}
                      </Button>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>
            </Tabs>

            <DialogFooter className="pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isSubmitting || isExtractingData}
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                disabled={isSubmitting || isExtractingData}
              >
                {isSubmitting ? "Adding..." : "Add Location"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}