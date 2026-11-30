import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { X, CloudUpload } from "lucide-react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle,
  DialogFooter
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
import { Switch } from "@/components/ui/switch";
import { DateRangePicker } from "@/components/ui/date-picker";

const journeySchema = z.object({
  title: z.string().min(3, "Title must be at least 3 characters"),
  startDate: z.date({
    error: "Start date is required",
  }),
  endDate: z.date({
    error: "End date is required",
  }),
  startLocation: z.string().optional(),
  finishLocation: z.string().optional(),
  finishSameAsStart: z.boolean().default(true),
  imageUrl: z.string().optional(),
  description: z.string().optional(),
});

type JourneyFormValues = z.infer<typeof journeySchema>;

interface CreateJourneyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function CreateJourneyModal({ isOpen, onClose }: CreateJourneyModalProps) {
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const form = useForm<z.input<typeof journeySchema>, unknown, JourneyFormValues>({
    resolver: zodResolver(journeySchema),
    defaultValues: {
      title: "",
      imageUrl: "",
      description: "",
      startLocation: "",
      finishLocation: "",
      finishSameAsStart: true,
    },
  });

  const createJourneyMutation = useMutation({
    mutationFn: async (data: JourneyFormValues) => {
      const response = await apiRequest("/api/journeys", {
        method: "POST",
        body: JSON.stringify({
          ...data,
          // For round trips, the finish location mirrors the start location.
          finishLocation: data.finishSameAsStart ? data.startLocation : data.finishLocation,
          status: "upcoming"
        }),
      });
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/journeys"] });
      toast({
        title: "Journey created",
        description: "Your journey has been successfully created.",
      });
      onClose();
      form.reset();
    },
    onError: (error) => {
      toast({
        title: "Error",
        description: `Failed to create journey: ${error.message}`,
        variant: "destructive",
      });
    },
  });

  const handleClose = () => {
    if (!isSubmitting) {
      onClose();
      form.reset();
    }
  };

  const onSubmit = async (data: JourneyFormValues) => {
    setIsSubmitting(true);
    try {
      await createJourneyMutation.mutateAsync(data);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">Create New Journey</DialogTitle>
        </DialogHeader>
        
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Journey Title</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="e.g., Summer Vacation in Italy" 
                      {...field} 
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            <div className="grid grid-cols-1 gap-4">
              <FormItem className="flex flex-col space-y-1.5">
                <FormLabel>Date Range</FormLabel>
                <DateRangePicker
                  dateRange={{
                    from: form.watch("startDate"),
                    to: form.watch("endDate"),
                  }}
                  onDateRangeChange={(range) => {
                    if (range.from) form.setValue("startDate", range.from);
                    if (range.to) form.setValue("endDate", range.to);
                  }}
                  placeholder="Select dates"
                />
                {(form.formState.errors.startDate || form.formState.errors.endDate) && (
                  <FormMessage>
                    {form.formState.errors.startDate?.message || form.formState.errors.endDate?.message}
                  </FormMessage>
                )}
              </FormItem>
            </div>

            <FormField
              control={form.control}
              name="startLocation"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Start Location</FormLabel>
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

            <FormField
              control={form.control}
              name="finishSameAsStart"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Finish same as start</FormLabel>
                    <div className="text-sm text-muted-foreground">
                      Round trip — you return to where you started
                    </div>
                  </div>
                  <FormControl>
                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )}
            />

            {!form.watch("finishSameAsStart") && (
              <FormField
                control={form.control}
                name="finishLocation"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Finish Location</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., Rome, Italy"
                        {...field}
                        value={field.value || ""}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="imageUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Cover Image URL (Optional)</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Input placeholder="https://example.com/image.jpg" {...field} />
                    </div>
                  </FormControl>
                  <div className="border border-dashed border-gray-300 rounded-lg p-4 text-center mt-2">
                    <CloudUpload className="h-8 w-8 text-primary mx-auto mb-2" />
                    <p className="text-sm text-gray-500 mb-2">
                      Enter a URL above or upload an image
                    </p>
                    <Button type="button" variant="outline" size="sm" className="text-primary">
                      Choose File
                    </Button>
                  </div>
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
                      placeholder="Add some details about your journey..."
                      className="resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            <DialogFooter className="pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button 
                type="submit" 
                disabled={isSubmitting}
              >
                {isSubmitting ? "Creating..." : "Create Journey"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
