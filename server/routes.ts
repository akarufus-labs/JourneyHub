import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import {
  insertJourneySchema,
  insertLocationSchema,
  upsertConnectionSchema,
  insertLocationActivitySchema,
  Location,
  LocationActivity
} from "@shared/schema";
import { z } from "zod";
import { setupAuth, isAuthenticated } from "./auth";
import {
  findExploredActivity,
  getExploration,
  getExplorerStatus,
  markActivitySelected,
  startExploration,
} from "./activity-explorer";
import { ClaudeLoginError, cancelLogin, startLogin, submitCode } from "./claude-login";

export async function registerRoutes(app: Express): Promise<Server> {
  // Set up authentication
  setupAuth(app);
  // Journey routes
  app.get("/api/journeys", isAuthenticated, async (req: Request, res: Response) => {
    try {
      // If user is authenticated, req.user is available from Passport
      const userId = req.user?.id;
      
      // Get only journeys belonging to this user
      const journeys = userId 
        ? await storage.getJourneysByUserId(userId)
        : await storage.getJourneys();
      
      res.json(journeys);
    } catch (error) {
      console.error("Error fetching journeys:", error);
      res.status(500).json({ message: "Failed to fetch journeys" });
    }
  });

  // Totals across the user's journeys for the overview page. Registered
  // before "/api/journeys/:id" so "stats" isn't taken for an id.
  app.get("/api/journeys/stats", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const userId = req.user?.id;
      const journeys = userId
        ? await storage.getJourneysByUserId(userId)
        : await storage.getJourneys();

      const dayCount = (start: Date | string, end: Date | string) =>
        Math.max(
          0,
          Math.round(
            (new Date(end).getTime() - new Date(start).getTime()) / 86_400_000,
          ) + 1,
        );

      const stats = {
        journeys: journeys.length,
        days: 0,
        locations: 0,
        connections: 0,
        activities: 0,
        byStatus: { upcoming: 0, in_progress: 0, completed: 0 } as Record<string, number>,
      };

      for (const journey of journeys) {
        stats.days += dayCount(journey.startDate, journey.endDate);
        stats.byStatus[journey.status] = (stats.byStatus[journey.status] ?? 0) + 1;

        const [locations, connections] = await Promise.all([
          storage.getLocations(journey.id),
          storage.getConnections(journey.id),
        ]);
        stats.locations += locations.length;
        stats.connections += connections.length;

        const activities = await Promise.all(
          locations.map((location) => storage.getLocationActivities(location.id)),
        );
        stats.activities += activities.reduce((sum, list) => sum + list.length, 0);
      }

      res.json(stats);
    } catch (error) {
      console.error("Error computing journey stats:", error);
      res.status(500).json({ message: "Failed to compute journey stats" });
    }
  });

  app.get("/api/journeys/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const journey = await storage.getJourney(id);
      
      if (!journey) {
        return res.status(404).json({ message: "Journey not found" });
      }
      
      // If journey has a userId and doesn't belong to current user
      if (journey.userId && journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to view this journey" });
      }
      
      res.json(journey);
    } catch (error) {
      console.error("Error fetching journey:", error);
      res.status(500).json({ message: "Failed to fetch journey" });
    }
  });

  app.post("/api/journeys", isAuthenticated, async (req: Request, res: Response) => {
    try {
      // Add the current user's ID to the journey data
      const journeyData = {
        ...req.body,
        userId: req.user?.id
      };
      
      const validatedData = insertJourneySchema.parse(journeyData);
      const journey = await storage.createJourney(validatedData);
      res.status(201).json(journey);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid journey data", 
          errors: error.issues 
        });
      }
      console.error("Error creating journey:", error);
      res.status(500).json({ message: "Failed to create journey" });
    }
  });

  app.patch("/api/journeys/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const journey = await storage.getJourney(id);
      
      if (!journey) {
        return res.status(404).json({ message: "Journey not found" });
      }
      
      // Check if the journey belongs to the current user
      if (journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to update this journey" });
      }
      
      const validatedData = insertJourneySchema.partial().parse(req.body);
      const updatedJourney = await storage.updateJourney(id, validatedData);
      res.json(updatedJourney);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid journey data", 
          errors: error.issues 
        });
      }
      console.error("Error updating journey:", error);
      res.status(500).json({ message: "Failed to update journey" });
    }
  });

  app.delete("/api/journeys/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const journey = await storage.getJourney(id);
      
      if (!journey) {
        return res.status(404).json({ message: "Journey not found" });
      }
      
      // Check if the journey belongs to the current user
      if (journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to delete this journey" });
      }
      
      await storage.deleteJourney(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting journey:", error);
      res.status(500).json({ message: "Failed to delete journey" });
    }
  });

  // Location routes
  app.get("/api/journeys/:journeyId/locations", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const journeyId = Number(req.params.journeyId);
      const journey = await storage.getJourney(journeyId);
      
      if (!journey) {
        return res.status(404).json({ message: "Journey not found" });
      }
      
      // Check if user owns this journey or if it's a public journey (userId is null)
      if (journey.userId && journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to view these locations" });
      }
      
      const locations = await storage.getLocations(journeyId);
      res.json(locations);
    } catch (error) {
      console.error("Error fetching locations:", error);
      res.status(500).json({ message: "Failed to fetch locations" });
    }
  });

  app.get("/api/locations/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const location = await storage.getLocation(id);
      
      if (!location) {
        return res.status(404).json({ message: "Location not found" });
      }
      
      // Get journey to check ownership
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if user owns this journey or if it's a public journey (userId is null)
      if (journey?.userId && journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to view this location" });
      }
      
      res.json(location);
    } catch (error) {
      console.error("Error fetching location:", error);
      res.status(500).json({ message: "Failed to fetch location" });
    }
  });

  app.post("/api/journeys/:journeyId/locations", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const journeyId = Number(req.params.journeyId);
      const journey = await storage.getJourney(journeyId);
      
      if (!journey) {
        return res.status(404).json({ message: "Journey not found" });
      }
      
      // Check if the journey belongs to the current user
      if (journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to add locations to this journey" });
      }
      
      // Get existing locations
      const existingLocations = await storage.getLocations(journeyId);
      const sortedLocations = [...existingLocations].sort((a, b) => a.order - b.order);
      
      // Check if we're inserting relative to another location
      const relativeTo = req.body.relativeTo;
      let order: number;

      if (relativeTo && relativeTo.locationId && relativeTo.position) {
        // Find the reference location
        const referenceLocationIndex = sortedLocations.findIndex(loc => loc.id === relativeTo.locationId);

        if (referenceLocationIndex === -1) {
          return res.status(404).json({ message: "Reference location not found" });
        }

        if (relativeTo.position === 'above') {
          // Insert above the reference location
          // Get the order value halfway between the previous location and the reference location
          if (referenceLocationIndex > 0) {
            const prevOrder = sortedLocations[referenceLocationIndex - 1].order;
            const refOrder = sortedLocations[referenceLocationIndex].order;
            order = Math.floor(prevOrder + (refOrder - prevOrder) / 2);

            // Ensure order is always at least 1 less than refOrder if they're adjacent
            if (order >= refOrder) {
              order = refOrder - 1;
            }
          } else {
            // If it's the first location, set an order below it
            order = Math.max(1, sortedLocations[referenceLocationIndex].order - 1);
          }
        } else if (relativeTo.position === 'below') {
          // Insert below the reference location
          // Get the order value halfway between the reference location and the next location
          if (referenceLocationIndex < sortedLocations.length - 1) {
            const refOrder = sortedLocations[referenceLocationIndex].order;
            const nextOrder = sortedLocations[referenceLocationIndex + 1].order;
            order = Math.floor(refOrder + (nextOrder - refOrder) / 2);

            // Ensure order is different from adjacent locations
            if (order <= refOrder) {
              order = refOrder + 1;
            }
            if (order >= nextOrder) {
              order = nextOrder - 1;
            }
          } else {
            // If it's the last location, set an order after it
            order = sortedLocations[referenceLocationIndex].order + 1;
          }
        } else {
          order = existingLocations.length > 0
            ? Math.max(...existingLocations.map(loc => loc.order)) + 1
            : 1;
        }
      } else {
        // Default behavior: add at the end
        order = existingLocations.length > 0
          ? Math.max(...existingLocations.map(loc => loc.order)) + 1
          : 1;
      }

      // Remove relativeTo from the data before saving
      const { relativeTo: _, ...locationDataWithoutRelative } = req.body;

      const locationData = { ...locationDataWithoutRelative, journeyId, order };
      const validatedData = insertLocationSchema.parse(locationData);
      const location = await storage.createLocation(validatedData);

      res.status(201).json(location);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid location data", 
          errors: error.issues 
        });
      }
      console.error("Error creating location:", error);
      res.status(500).json({ message: "Failed to create location" });
    }
  });

  app.patch("/api/locations/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const location = await storage.getLocation(id);
      
      if (!location) {
        return res.status(404).json({ message: "Location not found" });
      }
      
      // Get journey to check ownership
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if the journey belongs to the current user
      if (!journey || journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to update this location" });
      }
      
      const validatedData = insertLocationSchema.partial().parse(req.body);
      const updatedLocation = await storage.updateLocation(id, validatedData);
      
      res.json(updatedLocation);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid location data", 
          errors: error.issues 
        });
      }
      console.error("Error updating location:", error);
      res.status(500).json({ message: "Failed to update location" });
    }
  });

  app.patch("/api/journeys/:journeyId/locations/reorder", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const journeyId = Number(req.params.journeyId);
      const journey = await storage.getJourney(journeyId);
      
      if (!journey) {
        return res.status(404).json({ message: "Journey not found" });
      }
      
      // Check if the journey belongs to the current user
      if (journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to reorder locations in this journey" });
      }
      
      const schema = z.object({
        locationIds: z.array(z.number())
      });
      
      const { locationIds } = schema.parse(req.body);
      const success = await storage.updateLocationOrder(journeyId, locationIds);

      if (success) {
        // Connections follow the gap between adjacent cards — nothing to repair
        const updatedLocations = await storage.getLocations(journeyId);
        res.json(updatedLocations);
      } else {
        res.status(500).json({ message: "Failed to update location order" });
      }
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: "Invalid data",
          errors: error.issues
        });
      }
      console.error("Error reordering locations:", error);
      res.status(500).json({ message: "Failed to reorder locations" });
    }
  });

  app.delete("/api/locations/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const location = await storage.getLocation(id);
      
      if (!location) {
        return res.status(404).json({ message: "Location not found" });
      }
      
      // Get journey to check ownership
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if the journey belongs to the current user
      if (!journey || journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to delete this location" });
      }
      
      // Delete the location — the storage layer repairs the connection gap
      // indexes around the removed position
      await storage.deleteLocation(id);

      res.status(204).send();
    } catch (error) {
      console.error("Error deleting location:", error);
      res.status(500).json({ message: "Failed to delete location" });
    }
  });

  // Location Activities routes (Accommodations, Activities, Food & Drinks)
  app.get("/api/locations/:locationId/activities", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const locationId = Number(req.params.locationId);
      const location = await storage.getLocation(locationId);
      
      if (!location) {
        return res.status(404).json({ message: "Location not found" });
      }
      
      // Get journey to check ownership
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if user owns this journey or if it's a public journey (userId is null)
      if (journey?.userId && journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to view these activities" });
      }
      
      const activities = await storage.getLocationActivities(locationId);
      res.json(activities);
    } catch (error) {
      console.error("Error fetching location activities:", error);
      res.status(500).json({ message: "Failed to fetch location activities" });
    }
  });

  app.post("/api/locations/:locationId/activities", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const locationId = Number(req.params.locationId);
      const location = await storage.getLocation(locationId);
      
      if (!location) {
        return res.status(404).json({ message: "Location not found" });
      }
      
      // Get journey to check ownership
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if user owns this journey
      if (!journey || journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to add activities to this location" });
      }
      
      const activityData = { ...req.body, locationId };
      const validatedData = insertLocationActivitySchema.parse(activityData);
      const activity = await storage.createLocationActivity(validatedData);
      res.status(201).json(activity);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid activity data", 
          errors: error.issues 
        });
      }
      console.error("Error creating location activity:", error);
      res.status(500).json({ message: "Failed to create location activity" });
    }
  });

  app.get("/api/location-activities/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const activity = await storage.getLocationActivity(id);
      
      if (!activity) {
        return res.status(404).json({ message: "Activity not found" });
      }
      
      // Get location and journey to check ownership
      const location = await storage.getLocation(activity.locationId);
      if (!location) {
        return res.status(404).json({ message: "Associated location not found" });
      }
      
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if user owns this journey or if it's a public journey (userId is null)
      if (journey?.userId && journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to view this activity" });
      }
      
      res.json(activity);
    } catch (error) {
      console.error("Error fetching location activity:", error);
      res.status(500).json({ message: "Failed to fetch location activity" });
    }
  });

  app.patch("/api/location-activities/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const activity = await storage.getLocationActivity(id);
      
      if (!activity) {
        return res.status(404).json({ message: "Activity not found" });
      }
      
      // Get location and journey to check ownership
      const location = await storage.getLocation(activity.locationId);
      if (!location) {
        return res.status(404).json({ message: "Associated location not found" });
      }
      
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if user owns this journey
      if (!journey || journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to update this activity" });
      }
      
      console.log('Received update data:', req.body);
      const validatedData = insertLocationActivitySchema.partial().parse(req.body);
      console.log('Validated data:', validatedData);
      const updatedActivity = await storage.updateLocationActivity(id, validatedData);
      console.log('Updated activity from storage:', updatedActivity);
      res.json(updatedActivity);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ 
          message: "Invalid activity data", 
          errors: error.issues 
        });
      }
      console.error("Error updating location activity:", error);
      res.status(500).json({ message: "Failed to update location activity" });
    }
  });

  app.delete("/api/location-activities/:id", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      const activity = await storage.getLocationActivity(id);
      
      if (!activity) {
        return res.status(404).json({ message: "Activity not found" });
      }
      
      // Get location and journey to check ownership
      const location = await storage.getLocation(activity.locationId);
      if (!location) {
        return res.status(404).json({ message: "Associated location not found" });
      }
      
      const journey = await storage.getJourney(location.journeyId);
      
      // Check if user owns this journey
      if (!journey || journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to delete this activity" });
      }
      
      await storage.deleteLocationActivity(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting location activity:", error);
      res.status(500).json({ message: "Failed to delete location activity" });
    }
  });

  // Connection routes
  // A connection lives in the gap between two adjacent locations (identified
  // by its gap index) and is made up of stops
  app.get("/api/journeys/:journeyId/connections", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const journeyId = Number(req.params.journeyId);
      const journey = await storage.getJourney(journeyId);

      if (!journey) {
        return res.status(404).json({ message: "Journey not found" });
      }

      // Check if user owns this journey or if it's a public journey (userId is null)
      if (journey.userId && journey.userId !== req.user?.id) {
        return res.status(403).json({ message: "You don't have permission to view these connections" });
      }

      const connections = await storage.getConnections(journeyId);
      res.json(connections);
    } catch (error) {
      console.error("Error fetching connections:", error);
      res.status(500).json({ message: "Failed to fetch connections" });
    }
  });

  // Resolve a gap-connection request: auth + gap bounds. Returns the journey
  // id and gap index, or undefined after writing the error response.
  const resolveConnectionGap = async (req: Request, res: Response): Promise<{ journeyId: number; gapIndex: number } | undefined> => {
    const journeyId = Number(req.params.journeyId);
    const gapIndex = Number(req.params.gapIndex);
    const journey = await storage.getJourney(journeyId);

    if (!journey) {
      res.status(404).json({ message: "Journey not found" });
      return undefined;
    }

    // Check if the journey belongs to the current user
    if (journey.userId !== req.user?.id) {
      res.status(403).json({ message: "You don't have permission to modify these connections" });
      return undefined;
    }

    // Valid gaps: -1 (start location -> first location), 0..L-2 (between
    // adjacent locations) and L-1 (last location -> finish location)
    const locations = await storage.getLocations(journeyId);
    if (!Number.isInteger(gapIndex) || locations.length < 1 || gapIndex < -1 || gapIndex > locations.length - 1) {
      res.status(400).json({ message: "Invalid gap index" });
      return undefined;
    }

    return { journeyId, gapIndex };
  };

  app.put("/api/journeys/:journeyId/connections/:gapIndex", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const gap = await resolveConnectionGap(req, res);
      if (!gap) return;

      const { stops } = upsertConnectionSchema.parse(req.body);
      const connection = await storage.upsertConnectionForGap(gap.journeyId, gap.gapIndex, stops);

      res.json(connection);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          message: "Invalid connection data",
          errors: error.issues
        });
      }
      console.error("Error saving connection:", error);
      res.status(500).json({ message: "Failed to save connection" });
    }
  });

  app.delete("/api/journeys/:journeyId/connections/:gapIndex", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const gap = await resolveConnectionGap(req, res);
      if (!gap) return;

      await storage.deleteConnectionForGap(gap.journeyId, gap.gapIndex);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting connection:", error);
      res.status(500).json({ message: "Failed to delete connection" });
    }
  });

  // ---------------------------------------------------------------------
  // Agentic activity exploration
  // POST  /api/locations/:locationId/explore/activities            start a job
  // GET   /api/locations/:locationId/explore/activities            poll the job
  // POST  /api/locations/:locationId/explore/activities/:id/select add to list
  // ---------------------------------------------------------------------

  // Auth + ownership guard shared by the exploration endpoints. Returns the
  // location, or undefined after writing the error response. "read" follows
  // the app's read convention (public journeys with NULL userId are viewable);
  // "write" follows the mutation convention (owner only).
  const resolveExploreLocation = async (
    req: Request,
    res: Response,
    mode: "read" | "write",
  ): Promise<Location | undefined> => {
    const locationId = Number(req.params.locationId);
    const location = await storage.getLocation(locationId);

    if (!location) {
      res.status(404).json({ message: "Location not found" });
      return undefined;
    }

    const journey = await storage.getJourney(location.journeyId);
    const denied =
      mode === "write"
        ? !journey || journey.userId !== req.user?.id
        : !!journey?.userId && journey.userId !== req.user?.id;
    if (denied) {
      res.status(403).json({ message: "You don't have permission to explore this location" });
      return undefined;
    }

    return location;
  };

  // ---------------------------------------------------------------------
  // Explorer setup: status and the in-app Claude Code login
  // GET    /api/explore/status                        provider + readiness
  // POST   /api/explore/claude-login                  start, returns the sign-in URL
  // POST   /api/explore/claude-login/:sessionId/code  submit the code, verify, store
  // DELETE /api/explore/claude-login/:sessionId       cancel
  // The OAuth token stays on the server; responses never include it.
  // ---------------------------------------------------------------------

  app.get("/api/explore/status", isAuthenticated, async (_req: Request, res: Response) => {
    try {
      const status = await getExplorerStatus();
      res.json({
        ...status,
        canConnectClaude: status.provider === "claude-code" && status.reason === "not_logged_in",
      });
    } catch (error) {
      console.error("Error checking the explorer status:", error);
      res.status(500).json({ message: "Failed to check the AI exploration setup" });
    }
  });

  const sendLoginError = (res: Response, error: unknown, fallback: string) => {
    if (error instanceof ClaudeLoginError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error(`${fallback}:`, (error as any)?.message ?? error);
    res.status(500).json({ message: fallback });
  };

  app.post("/api/explore/claude-login", isAuthenticated, async (_req: Request, res: Response) => {
    try {
      // Only offered while Claude Code is the provider and has no working
      // login — a connected setup can't be replaced from the browser.
      const status = await getExplorerStatus();
      if (status.configured) {
        return res.status(409).json({ message: "AI exploration is already set up — Claude is connected." });
      }
      if (status.provider !== "claude-code") {
        return res.status(409).json({ message: status.detail });
      }
      if (status.reason === "cli_missing") {
        return res.status(503).json({ message: status.detail });
      }
      res.json(await startLogin());
    } catch (error) {
      sendLoginError(res, error, "Failed to start the Claude login");
    }
  });

  app.post("/api/explore/claude-login/:sessionId/code", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const code = typeof req.body?.code === "string" ? req.body.code : "";
      await submitCode(req.params.sessionId, code);
      const status = await getExplorerStatus();
      res.json({ connected: status.configured, detail: status.detail });
    } catch (error) {
      sendLoginError(res, error, "Failed to complete the Claude login");
    }
  });

  app.delete("/api/explore/claude-login/:sessionId", isAuthenticated, (req: Request, res: Response) => {
    cancelLogin(req.params.sessionId);
    res.status(204).end();
  });

  app.post("/api/locations/:locationId/explore/activities", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const location = await resolveExploreLocation(req, res, "write");
      if (!location) return;

      const explorer = await getExplorerStatus();
      if (!explorer.configured) {
        return res.status(503).json({
          message: `AI exploration is not configured. ${explorer.detail}`,
          // Lets the page offer the in-app "Connect Claude" flow instead
          ...(explorer.reason ? { code: `claude_${explorer.reason}` } : {}),
        });
      }

      const coordinates = location.coordinates as { lat: number; lng: number } | null;
      if (!coordinates || typeof coordinates.lat !== "number" || typeof coordinates.lng !== "number") {
        return res.status(400).json({
          message: "This location has no coordinates yet. Add coordinates first so the agent knows where to search.",
        });
      }

      const job = startExploration(location);
      res.status(202).json(job);
    } catch (error) {
      console.error("Error starting activity exploration:", error);
      res.status(500).json({ message: "Failed to start activity exploration" });
    }
  });

  app.get("/api/locations/:locationId/explore/activities", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const location = await resolveExploreLocation(req, res, "read");
      if (!location) return;

      res.json(getExploration(location.id));
    } catch (error) {
      console.error("Error fetching activity exploration:", error);
      res.status(500).json({ message: "Failed to fetch activity exploration" });
    }
  });

  app.post("/api/locations/:locationId/explore/activities/:activityId/select", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const location = await resolveExploreLocation(req, res, "write");
      if (!location) return;

      const explored = findExploredActivity(location.id, req.params.activityId);
      if (!explored) {
        return res.status(404).json({
          message: "Recommendation not found. The exploration results may have expired — explore again.",
        });
      }

      // Already added — return the existing activity instead of duplicating
      if (explored.selected && explored.addedActivityId) {
        const existing = await storage.getLocationActivity(explored.addedActivityId);
        if (existing) return res.json(existing);
      }

      // The in-memory selected flag doesn't survive re-explorations or server
      // restarts — dedup against the database too
      const existingActivities = await storage.getLocationActivities(location.id);
      const duplicate = existingActivities.find(
        (a) =>
          a.category === "activity" &&
          a.title.trim().toLowerCase() === explored.title.trim().toLowerCase(),
      );
      if (duplicate) {
        markActivitySelected(location.id, explored.id, duplicate.id);
        return res.json(duplicate);
      }

      const mapsQuery = explored.coordinates
        ? `${explored.coordinates.lat},${explored.coordinates.lng}`
        : [explored.title, explored.area].filter(Boolean).join(", ");

      const activityData = insertLocationActivitySchema.parse({
        locationId: location.id,
        category: "activity",
        title: explored.title,
        description: [explored.description, explored.highlight].filter(Boolean).join(" "),
        link: explored.websiteUrl,
        googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`,
        coordinates: explored.coordinates ? JSON.stringify(explored.coordinates) : null,
        cost: explored.priceFrom,
        currency: explored.currency ?? "USD",
        durationHours: explored.durationHours,
        status: "planned",
      });

      const activity = await storage.createLocationActivity(activityData);
      markActivitySelected(location.id, explored.id, activity.id);

      res.status(201).json(activity);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid activity data", errors: error.issues });
      }
      console.error("Error selecting explored activity:", error);
      res.status(500).json({ message: "Failed to add the activity" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
