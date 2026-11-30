import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { MapPin, Download } from "lucide-react";
import { extractLocationDataFromMapsUrl } from "@/lib/google-maps-utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
import { Journey } from "@shared/schema";

const endpointSchema = z.object({
  name: z.string().optional(),
  coordinates: z
    .object({
      lat: z.number().optional(),
      lng: z.number().optional(),
    })
    .optional()
    .nullable(),
  mapsUrl: z.string().optional(),
});

type EndpointFormValues = z.infer<typeof endpointSchema>;

interface EditEndpointModalProps {
  isOpen: boolean;
  onClose: () => void;
  journey: Journey;
  /** Which journey endpoint is being edited */
  endpoint: "start" | "finish";
}

export default function EditEndpointModal({
  isOpen,
  onClose,
  journey,
  endpoint,
}: EditEndpointModalProps) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isExtractingData, setIsExtractingData] = useState(false);

  const isStart = endpoint === "start";
  const title = isStart ? "Edit Start Location" : "Edit Finish Location";

  // Pull the current values for whichever endpoint we're editing
  const currentName =
    (isStart ? journey.startLocation : journey.finishLocation) || "";
  const currentCoordinates =
    (isStart ? journey.startCoordinates : journey.finishCoordinates) || null;
  const currentMapsUrl =
    (isStart ? journey.startLocationMapsUrl : journey.finishLocationMapsUrl) ||
    "";

  const form = useForm<EndpointFormValues>({
    resolver: zodResolver(endpointSchema),
    defaultValues: {
      name: currentName,
      coordinates: currentCoordinates || { lat: undefined, lng: undefined },
      mapsUrl: currentMapsUrl,
    },
  });

  // Reset the form whenever the journey or the edited endpoint changes
  useEffect(() => {
    form.reset({
      name: currentName,
      coordinates: currentCoordinates || { lat: undefined, lng: undefined },
      mapsUrl: currentMapsUrl,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journey, endpoint]);

  const updateEndpointMutation = useMutation({
    mutationFn: async (data: EndpointFormValues) => {
      // Only send the coordinates when a lat/lng pair is actually set
      const coordinates =
        data.coordinates &&
        data.coordinates.lat !== undefined &&
        data.coordinates.lng !== undefined
          ? { lat: data.coordinates.lat, lng: data.coordinates.lng }
          : null;

      const name = data.name?.trim() ? data.name.trim() : null;
      const mapsUrl = data.mapsUrl?.trim() ? data.mapsUrl.trim() : null;

      const payload = isStart
        ? {
            startLocation: name,
            startCoordinates: coordinates,
            startLocationMapsUrl: mapsUrl,
            // Keep a round trip's finish name in sync with its start name
            ...(journey.finishSameAsStart ? { finishLocation: name } : {}),
          }
        : {
            finishLocation: name,
            finishCoordinates: coordinates,
            finishLocationMapsUrl: mapsUrl,
          };

      const response = await apiRequest(`/api/journeys/${journey.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/journeys"] });
      queryClient.invalidateQueries({
        queryKey: [`/api/journeys/${journey.id}`],
      });
      toast({
        title: `${isStart ? "Start" : "Finish"} location updated`,
        description: "Your changes have been saved.",
      });
      onClose();
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: `Failed to update location: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const handleClose = () => {
    if (!isSubmitting && !isExtractingData) {
      onClose();
    }
  };

  const handleExtractFromMapsUrl = async () => {
    const mapsUrl = form.getValues("mapsUrl");

    if (!mapsUrl) {
      toast({
        title: "No Google Maps URL",
        description: "Please enter a Google Maps URL first",
        variant: "destructive",
      });
      return;
    }

    setIsExtractingData(true);

    try {
      const locationData = await extractLocationDataFromMapsUrl(mapsUrl);

      if (locationData) {
        if (locationData.coordinates) {
          form.setValue("coordinates", locationData.coordinates);
        }
        if (locationData.title && !form.getValues("name")?.trim()) {
          form.setValue("name", locationData.title);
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

  const onSubmit = async (data: EndpointFormValues) => {
    setIsSubmitting(true);
    try {
      await updateEndpointMutation.mutateAsync(data);
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatCoordinates = (lat?: number, lng?: number) => {
    if (lat === undefined || lng === undefined) return "Not set";
    return `${lat.toFixed(4)}° ${lat >= 0 ? "N" : "S"}, ${lng.toFixed(4)}° ${
      lng >= 0 ? "E" : "W"
    }`;
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">{title}</DialogTitle>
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
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Location Name</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="e.g., Berlin, Germany"
                          {...field}
                          value={field.value || ""}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>

              <TabsContent value="map" className="space-y-4 mt-4">
                <FormField
                  control={form.control}
                  name="coordinates"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Coordinates (Optional)</FormLabel>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          type="number"
                          placeholder="Latitude"
                          value={field.value?.lat ?? ""}
                          onChange={(e) => {
                            const value = e.target.value
                              ? parseFloat(e.target.value)
                              : undefined;
                            field.onChange({ ...field.value, lat: value });
                          }}
                        />
                        <Input
                          type="number"
                          placeholder="Longitude"
                          value={field.value?.lng ?? ""}
                          onChange={(e) => {
                            const value = e.target.value
                              ? parseFloat(e.target.value)
                              : undefined;
                            field.onChange({ ...field.value, lng: value });
                          }}
                        />
                      </div>
                      <div className="flex items-center mt-2 text-sm">
                        <MapPin className="text-primary h-4 w-4 mr-1" />
                        <span>
                          {formatCoordinates(
                            field.value?.lat,
                            field.value?.lng,
                          )}
                        </span>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="mapsUrl"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Google Maps Link (Optional)</FormLabel>
                      <div className="flex gap-2">
                        <FormControl>
                          <Input
                            placeholder="https://maps.app.goo.gl/your-location-link"
                            {...field}
                            value={field.value || ""}
                          />
                        </FormControl>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleExtractFromMapsUrl}
                          disabled={isExtractingData || !field.value}
                          className="flex-shrink-0"
                        >
                          {isExtractingData ? (
                            <>
                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mr-2" />
                              Extracting...
                            </>
                          ) : (
                            <>
                              <Download className="h-4 w-4 mr-2" />
                              Extract
                            </>
                          )}
                        </Button>
                      </div>
                      <div className="text-xs text-gray-500 mt-1">
                        Paste a Google Maps link and click "Extract" to auto-fill
                        the coordinates
                      </div>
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
              <Button type="submit" disabled={isSubmitting || isExtractingData}>
                {isSubmitting ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
