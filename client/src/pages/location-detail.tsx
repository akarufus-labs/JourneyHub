import { useState, useEffect } from "react";
import { useRoute, Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Location, LocationActivity } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import LocationPanel from "@/components/location-panel";
import LocationActivityDetail from "@/components/location-activity-detail";
import ExploreLocation from "@/components/explore-location";
import EditLocationModal from "@/components/edit-location-modal";
import { LocationActivityModal } from "@/components/location-activity-modal";

export default function LocationDetailPage() {
  const [_, params] = useRoute("/locations/:id");
  const locationId = params?.id ? parseInt(params.id, 10) : 0;

  const [isEditLocationModalOpen, setIsEditLocationModalOpen] = useState(false);
  const [selectedActivityId, setSelectedActivityId] = useState<
    number | undefined
  >(undefined);
  const [isActivityModalOpen, setIsActivityModalOpen] = useState(false);
  // The activity being edited; undefined while adding a new one
  const [activityToEdit, setActivityToEdit] = useState<
    LocationActivity | undefined
  >(undefined);

  // Fetch location details
  const { data: location, isLoading: locationLoading } = useQuery<Location>({
    queryKey: [`/api/locations/${locationId}`],
    enabled: !!locationId,
  });

  // Fetch location activities
  const { data: activities = [], isLoading: activitiesLoading } = useQuery<
    LocationActivity[]
  >({
    queryKey: [`/api/locations/${locationId}/activities`],
    queryFn: async () => {
      if (!locationId) return [];
      const response = await apiRequest(
        `/api/locations/${locationId}/activities`,
      );
      if (!response.ok) {
        throw new Error("Failed to fetch activities");
      }
      return response.json();
    },
    enabled: !!locationId,
  });

  const handleEditActivity = (activity: LocationActivity) => {
    setActivityToEdit(activity);
    setIsActivityModalOpen(true);
  };

  const handleAddActivity = () => {
    setActivityToEdit(undefined);
    setIsActivityModalOpen(true);
  };

  const handleCloseActivityModal = () => {
    setIsActivityModalOpen(false);
    setActivityToEdit(undefined);
  };

  // Selecting an activity shows it in the content area; selecting it again
  // returns to the explored activities
  const handleSelectActivity = (activityId: number) => {
    setSelectedActivityId((current) =>
      current === activityId ? undefined : activityId,
    );
  };

  // Listen for edit activity events (e.g. from the activity detail header)
  useEffect(() => {
    const handleEditActivityEvent = (event: CustomEvent) => {
      const activity = event.detail as LocationActivity;
      handleEditActivity(activity);
    };

    window.addEventListener(
      "editLocationActivity" as any,
      handleEditActivityEvent,
    );
    return () => {
      window.removeEventListener(
        "editLocationActivity" as any,
        handleEditActivityEvent,
      );
    };
  }, []);

  // Listen for edit location events
  useEffect(() => {
    const handleEditLocationEvent = () => {
      setIsEditLocationModalOpen(true);
    };

    window.addEventListener("editLocation" as any, handleEditLocationEvent);
    return () => {
      window.removeEventListener(
        "editLocation" as any,
        handleEditLocationEvent,
      );
    };
  }, []);

  if (!locationLoading && !location) {
    return <LocationNotFound />;
  }

  const selectedActivity = activities.find(
    (activity) => activity.id === selectedActivityId,
  );

  return (
    <div className="flex min-h-screen">
      {/* Left lane: location header + selected activities, like the journey pages */}
      <LocationPanel
        location={location}
        activities={activities}
        isLoading={locationLoading}
        activitiesLoading={activitiesLoading}
        selectedActivityId={selectedActivityId}
        onSelectActivity={handleSelectActivity}
        onAddActivity={handleAddActivity}
        onEditActivity={handleEditActivity}
        onEditLocation={() => setIsEditLocationModalOpen(true)}
      />

      {/* Content: the selected activity, or the explored activities */}
      <main className="flex-1 min-w-0 px-6 lg:px-10 py-8">
        {selectedActivity ? (
          <LocationActivityDetail activity={selectedActivity} />
        ) : (
          <ExploreLocation locationId={locationId} />
        )}
      </main>

      {/* Edit Location Modal */}
      {isEditLocationModalOpen && location && (
        <EditLocationModal
          isOpen={isEditLocationModalOpen}
          onClose={() => setIsEditLocationModalOpen(false)}
          location={location}
        />
      )}

      {/* Add / Edit Activity Modal */}
      <LocationActivityModal
        isOpen={isActivityModalOpen}
        onClose={handleCloseActivityModal}
        locationId={locationId}
        activity={activityToEdit}
      />
    </div>
  );
}

function LocationNotFound() {
  return (
    <div className="text-center py-12">
      <div className="bg-red-100 inline-flex rounded-full p-4 mb-4">
        <AlertCircle className="h-10 w-10 text-red-500" />
      </div>
      <h3 className="text-xl font-semibold mb-2">Location Not Found</h3>
      <p className="text-gray-600 mb-6">
        The location you are looking for does not exist or has been removed.
      </p>
      <Link href="/">
        <Button>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Journeys
        </Button>
      </Link>
    </div>
  );
}
