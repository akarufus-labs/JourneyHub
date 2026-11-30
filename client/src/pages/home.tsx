import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Plus, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import CreateJourneyModal from "@/components/create-journey-modal";
import JourneyCard from "@/components/journey-card";
import HomePanel from "@/components/home-panel";
import { Journey } from "@shared/schema";

export default function Home() {
  const [searchQuery, setSearchQuery] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const {
    data: journeys,
    isLoading,
    error,
  } = useQuery<Journey[]>({
    queryKey: ["/api/journeys"],
  });

  // Filter journeys based on search query
  const filteredJourneys = journeys?.filter((journey) =>
    journey.title.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="flex min-h-screen">
      <HomePanel
        journeys={journeys}
        isLoading={isLoading}
        onCreateJourney={() => setIsCreateModalOpen(true)}
      />

      <main className="flex-1 min-w-0 px-6 lg:px-10 py-8">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-bold font-heading text-[#818D96] mb-4 sm:mb-0">
            My Journeys
          </h2>
          <div className="flex flex-col sm:flex-row space-y-3 sm:space-y-0 sm:space-x-4">
            <div className="relative">
              <Input
                type="text"
                placeholder="Search journeys..."
                className="pl-10 bg-accent text-muted"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
            </div>
            <Button
              onClick={() => setIsCreateModalOpen(true)}
              className="flex items-center justify-center"
            >
              <Plus className="mr-2 h-4 w-4" />
              New Journey
            </Button>
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
            {[...Array(3)].map((_, i) => (
              <div
                key={i}
                className="bg-white rounded-xl shadow-md overflow-hidden"
              >
                <Skeleton className="h-40 w-full" />
                <div className="p-5 space-y-4">
                  <div className="flex justify-between items-center">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </div>
                  <Skeleton className="h-4 w-36" />
                  <div className="flex justify-between pt-2">
                    <Skeleton className="h-8 w-16" />
                    <Skeleton className="h-8 w-24" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
            Error loading journeys. Please try again later.
          </div>
        ) : filteredJourneys && filteredJourneys.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-10">
            {filteredJourneys.map((journey) => (
              <JourneyCard key={journey.id} journey={journey} />
            ))}
          </div>
        ) : journeys && journeys.length > 0 ? (
          <div className="bg-amber-50 border border-amber-200 text-amber-700 px-4 py-3 rounded-lg">
            No journeys match your search. Try a different query.
          </div>
        ) : (
          <div className="text-center py-12">
            <div className="bg-primary/10 inline-flex rounded-full p-4 mb-4">
              <MapPin className="h-10 w-10 text-primary" />
            </div>
            <h3 className="text-xl font-semibold mb-2">No journeys yet</h3>
            <p className="text-gray-600 mb-6">
              Start by creating your first journey to track your travels.
            </p>
            <Button onClick={() => setIsCreateModalOpen(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Create Your First Journey
            </Button>
          </div>
        )}

        <CreateJourneyModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
        />
      </main>
    </div>
  );
}
