import {
  type User, type InsertUser,
  type Journey, type InsertJourney,
  type Location, type InsertLocation,
  type Connection,
  type ConnectionStop, type ConnectionStopInput, type ConnectionWithStops,
  type LocationActivity, type InsertLocationActivity
} from "@shared/schema";
import session from 'express-session';
import createMemoryStore from 'memorystore';

const MemoryStore = createMemoryStore(session);

export interface IStorage {
  // User management
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  // Journey management
  getJourneys(): Promise<Journey[]>;
  getJourneysByUserId(userId: number): Promise<Journey[]>;
  getJourney(id: number): Promise<Journey | undefined>;
  createJourney(journey: InsertJourney): Promise<Journey>;
  updateJourney(id: number, journey: Partial<InsertJourney>): Promise<Journey | undefined>;
  deleteJourney(id: number): Promise<boolean>;
  
  // Location management
  getLocations(journeyId: number): Promise<Location[]>;
  getLocation(id: number): Promise<Location | undefined>;
  createLocation(location: InsertLocation): Promise<Location>;
  updateLocation(id: number, location: Partial<InsertLocation>): Promise<Location | undefined>;
  updateLocationOrder(journeyId: number, locationIds: number[]): Promise<boolean>;
  deleteLocation(id: number): Promise<boolean>;
  
  // Location Activities management (accommodations, activities, food & drinks)
  getLocationActivities(locationId: number): Promise<LocationActivity[]>;
  getLocationActivity(id: number): Promise<LocationActivity | undefined>;
  createLocationActivity(activity: InsertLocationActivity): Promise<LocationActivity>;
  updateLocationActivity(id: number, activity: Partial<InsertLocationActivity>): Promise<LocationActivity | undefined>;
  deleteLocationActivity(id: number): Promise<boolean>;
  
  // Connection management (a connection lives in the gap between two adjacent
  // locations; its `order` is the gap index and it follows the gap on reorder)
  getConnections(journeyId: number): Promise<ConnectionWithStops[]>;
  getConnectionByGap(journeyId: number, gapIndex: number): Promise<ConnectionWithStops | undefined>;
  upsertConnectionForGap(journeyId: number, gapIndex: number, stops: ConnectionStopInput[]): Promise<ConnectionWithStops>;
  deleteConnectionForGap(journeyId: number, gapIndex: number): Promise<boolean>;

  // Session storage, and the cookie secret to use when SESSION_SECRET is not
  // set (undefined = sessions do not outlive the process anyway)
  sessionStore: session.Store;
  sessionSecret(): string | undefined;
}

export class MemStorage implements IStorage {
  private users: Map<number, User>;
  private journeys: Map<number, Journey>;
  private locations: Map<number, Location>;
  private locationActivities: Map<number, LocationActivity>;
  private connections: Map<number, Connection>;
  private connectionStops: Map<number, ConnectionStop>;
  private currentUserId: number;
  private currentJourneyId: number;
  private currentLocationId: number;
  private currentConnectionId: number;
  private currentConnectionStopId: number;
  private currentLocationActivityId: number;
  sessionStore: session.Store;

  constructor() {
    this.users = new Map();
    this.journeys = new Map();
    this.locations = new Map();
    this.locationActivities = new Map();
    this.connections = new Map();
    this.connectionStops = new Map();
    this.currentUserId = 1;
    this.currentJourneyId = 1;
    this.currentLocationId = 1;
    this.currentConnectionId = 1;
    this.currentConnectionStopId = 1;
    this.currentLocationActivityId = 1;
    this.sessionStore = new MemoryStore({
      checkPeriod: 86400000, // prune expired entries every 24h
    });
  }

  sessionSecret() {
    return undefined;
  }

  // User methods
  async getUser(id: number): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = this.currentUserId++;
    const user: User = { 
      ...insertUser, 
      id,
      createdAt: new Date() 
    };
    this.users.set(id, user);
    return user;
  }
  
  // Journey methods
  async getJourneys(): Promise<Journey[]> {
    return Array.from(this.journeys.values()).sort((a, b) => 
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }
  
  async getJourneysByUserId(userId: number): Promise<Journey[]> {
    return Array.from(this.journeys.values())
      .filter(journey => journey.userId === userId)
      .sort((a, b) => 
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }
  
  async getJourney(id: number): Promise<Journey | undefined> {
    return this.journeys.get(id);
  }
  
  async createJourney(insertJourney: InsertJourney): Promise<Journey> {
    const id = this.currentJourneyId++;
    const journey: Journey = { 
      id,
      userId: insertJourney.userId ?? null,
      title: insertJourney.title,
      description: insertJourney.description || null,
      startDate: insertJourney.startDate,
      endDate: insertJourney.endDate,
      startLocation: insertJourney.startLocation ?? null,
      finishLocation: insertJourney.finishLocation ?? null,
      finishSameAsStart: insertJourney.finishSameAsStart ?? true,
      startCoordinates: insertJourney.startCoordinates ?? null,
      startLocationMapsUrl: insertJourney.startLocationMapsUrl ?? null,
      finishCoordinates: insertJourney.finishCoordinates ?? null,
      finishLocationMapsUrl: insertJourney.finishLocationMapsUrl ?? null,
      imageUrl: insertJourney.imageUrl || null,
      status: insertJourney.status || 'upcoming',
      createdAt: new Date()
    };
    this.journeys.set(id, journey);
    return journey;
  }
  
  async updateJourney(id: number, journeyData: Partial<InsertJourney>): Promise<Journey | undefined> {
    const journey = this.journeys.get(id);
    if (!journey) return undefined;
    
    const updatedJourney = { ...journey, ...journeyData };
    this.journeys.set(id, updatedJourney);
    return updatedJourney;
  }
  
  async deleteJourney(id: number): Promise<boolean> {
    // Delete associated locations (and their connections) first
    const journeyLocations = Array.from(this.locations.values())
      .filter(location => location.journeyId === id);

    for (const location of journeyLocations) {
      await this.deleteLocation(location.id);
    }

    return this.journeys.delete(id);
  }
  
  // Location methods
  async getLocations(journeyId: number): Promise<Location[]> {
    return Array.from(this.locations.values())
      .filter(location => location.journeyId === journeyId)
      .sort((a, b) => a.order - b.order);
  }
  
  async getLocation(id: number): Promise<Location | undefined> {
    return this.locations.get(id);
  }
  
  async createLocation(insertLocation: InsertLocation): Promise<Location> {
    const id = this.currentLocationId++;
    const location: Location = { 
      id,
      journeyId: insertLocation.journeyId,
      title: insertLocation.title,
      description: insertLocation.description || null,
      startDate: insertLocation.startDate,
      endDate: insertLocation.endDate,
      imageUrl: insertLocation.imageUrl || null,
      coordinates: insertLocation.coordinates || null,
      googleMapsUrl: insertLocation.googleMapsUrl || null,
      status: insertLocation.status || 'planned',
      order: insertLocation.order,
      notes: insertLocation.notes || null,
      createdAt: new Date()
    };
    this.locations.set(id, location);

    // A location inserted mid-journey pushes the gaps after it down the list
    const sorted = Array.from(this.locations.values())
      .filter(loc => loc.journeyId === location.journeyId)
      .sort((a, b) => a.order - b.order || a.id - b.id);
    const insertPos = sorted.findIndex(loc => loc.id === id);
    this.shiftConnectionGapsForInsert(location.journeyId, insertPos, sorted.length - 1);

    return location;
  }
  
  async updateLocation(id: number, locationData: Partial<InsertLocation>): Promise<Location | undefined> {
    const location = this.locations.get(id);
    if (!location) return undefined;

    // No special processing needed
    const processedData = { ...locationData };
    
    const updatedLocation = { ...location, ...processedData };
    this.locations.set(id, updatedLocation);
    return updatedLocation;
  }
  
  async updateLocationOrder(journeyId: number, locationIds: number[]): Promise<boolean> {
    try {
      locationIds.forEach((locationId, index) => {
        const location = this.locations.get(locationId);
        if (location && location.journeyId === journeyId) {
          location.order = index + 1;
          this.locations.set(locationId, location);
        }
      });
      return true;
    } catch (error) {
      console.error("Error updating location order:", error);
      return false;
    }
  }
  
  async deleteLocation(id: number): Promise<boolean> {
    // Delete associated activities first
    const locationActivitiesToDelete = Array.from(this.locationActivities.values())
      .filter(activity => activity.locationId === id);

    locationActivitiesToDelete.forEach(activity => {
      this.locationActivities.delete(activity.id);
    });

    // Repair connection gap indexes around the removed location's position
    const location = this.locations.get(id);
    if (!location) return false;

    const sorted = Array.from(this.locations.values())
      .filter(loc => loc.journeyId === location.journeyId)
      .sort((a, b) => a.order - b.order || a.id - b.id);
    const removedPos = sorted.findIndex(loc => loc.id === id);

    this.locations.delete(id);
    this.repairConnectionGapsForRemoval(location.journeyId, removedPos, sorted.length - 1);
    return true;
  }
  
  // Location Activities methods
  async getLocationActivities(locationId: number): Promise<LocationActivity[]> {
    return Array.from(this.locationActivities.values())
      .filter(activity => activity.locationId === locationId);
  }
  
  async getLocationActivity(id: number): Promise<LocationActivity | undefined> {
    return this.locationActivities.get(id);
  }
  
  async createLocationActivity(insertActivity: InsertLocationActivity): Promise<LocationActivity> {
    const id = this.currentLocationActivityId++;
    const activity: LocationActivity = {
      id,
      locationId: insertActivity.locationId,
      category: insertActivity.category,
      title: insertActivity.title,
      description: insertActivity.description || null,
      imageUrl: insertActivity.imageUrl || null,
      link: insertActivity.link || null,
      googleMapsLink: insertActivity.googleMapsLink || null,
      googleMapsUrl: insertActivity.googleMapsUrl || null,
      coordinates: insertActivity.coordinates ? JSON.stringify(insertActivity.coordinates) : null,
      cost: insertActivity.cost !== null && insertActivity.cost !== undefined ? String(insertActivity.cost) : null,
      currency: insertActivity.currency || "USD",
      status: insertActivity.status || "planned",
      activityDate: insertActivity.activityDate || null,
      isWholeDay: insertActivity.isWholeDay ? "true" : "false",
      startTime: insertActivity.startTime || null,
      endTime: insertActivity.endTime || null,
      durationHours: insertActivity.durationHours || null,
      durationDays: insertActivity.durationDays || null,
      createdAt: new Date()
    };
    this.locationActivities.set(id, activity);
    return activity;
  }
  
  async updateLocationActivity(id: number, activityData: Partial<InsertLocationActivity>): Promise<LocationActivity | undefined> {
    const activity = this.locationActivities.get(id);
    if (!activity) return undefined;
    
    // The insert shape differs from the stored one: cost is a decimal
    // string, coordinates a JSON string, isWholeDay "true"/"false" — same
    // conversions as createLocationActivity.
    const { cost, coordinates, isWholeDay, ...rest } = activityData;
    const processedData: Partial<LocationActivity> = { ...rest };
    if (cost !== undefined) {
      processedData.cost = cost === null ? null : String(cost);
    }
    if (coordinates !== undefined) {
      processedData.coordinates = coordinates ? JSON.stringify(coordinates) : coordinates;
    }
    if (isWholeDay !== undefined) {
      processedData.isWholeDay = isWholeDay ? "true" : "false";
    }

    const updatedActivity: LocationActivity = { ...activity, ...processedData };
    this.locationActivities.set(id, updatedActivity);
    return updatedActivity;
  }
  
  async deleteLocationActivity(id: number): Promise<boolean> {
    return this.locationActivities.delete(id);
  }
  
  // Connection methods
  private getStopsForConnection(connectionId: number): ConnectionStop[] {
    return Array.from(this.connectionStops.values())
      .filter(stop => stop.connectionId === connectionId)
      .sort((a, b) => a.order - b.order);
  }

  private withStops(connection: Connection): ConnectionWithStops {
    return { ...connection, stops: this.getStopsForConnection(connection.id) };
  }

  private journeyConnections(journeyId: number): Connection[] {
    return Array.from(this.connections.values())
      .filter(connection => connection.journeyId === journeyId);
  }

  private deleteConnectionEntity(connection: Connection): void {
    for (const stop of this.getStopsForConnection(connection.id)) {
      this.connectionStops.delete(stop.id);
    }
    this.connections.delete(connection.id);
  }

  async getConnections(journeyId: number): Promise<ConnectionWithStops[]> {
    return this.journeyConnections(journeyId)
      .sort((a, b) => a.order - b.order)
      .map(connection => this.withStops(connection));
  }

  async getConnectionByGap(journeyId: number, gapIndex: number): Promise<ConnectionWithStops | undefined> {
    const connection = this.journeyConnections(journeyId)
      .find(conn => conn.order === gapIndex);
    return connection ? this.withStops(connection) : undefined;
  }

  async upsertConnectionForGap(journeyId: number, gapIndex: number, stops: ConnectionStopInput[]): Promise<ConnectionWithStops> {
    // Find or create the connection for this gap
    let connection = this.journeyConnections(journeyId)
      .find(conn => conn.order === gapIndex);

    if (!connection) {
      const id = this.currentConnectionId++;
      connection = {
        id,
        journeyId,
        order: gapIndex,
        createdAt: new Date()
      };
      this.connections.set(id, connection);
    }

    // Replace the stops wholesale
    for (const stop of this.getStopsForConnection(connection.id)) {
      this.connectionStops.delete(stop.id);
    }

    stops.forEach((stop, index) => {
      const stopId = this.currentConnectionStopId++;
      this.connectionStops.set(stopId, {
        id: stopId,
        connectionId: connection!.id,
        name: stop.name ?? null,
        coordinates: stop.coordinates ?? null,
        googleMapsUrl: stop.googleMapsUrl ?? null,
        transportType: stop.transportType || 'other',
        durationHours: stop.durationHours ?? null,
        order: index + 1,
        createdAt: new Date()
      });
    });

    return this.withStops(connection);
  }

  async deleteConnectionForGap(journeyId: number, gapIndex: number): Promise<boolean> {
    const connection = this.journeyConnections(journeyId)
      .find(conn => conn.order === gapIndex);
    if (!connection) return false;

    this.deleteConnectionEntity(connection);
    return true;
  }

  // Keep gap indexes in step with the location list: when a location is
  // inserted at sorted position `insertPos`, every regular gap at or after
  // that position shifts one slot down the list. The start gap (-1) never
  // moves and the finish gap stays pinned after the last location.
  private shiftConnectionGapsForInsert(journeyId: number, insertPos: number, oldLocationCount: number): void {
    if (oldLocationCount < 1) return;

    const conns = this.journeyConnections(journeyId);
    const finishConn = conns.find(c => c.order === oldLocationCount - 1);

    for (const connection of conns) {
      if (connection === finishConn || connection.order < 0) continue;
      if (connection.order >= insertPos) {
        connection.order += 1;
        this.connections.set(connection.id, connection);
      }
    }

    // Pin the finish gap to the new last position
    if (finishConn) {
      finishConn.order = oldLocationCount;
      this.connections.set(finishConn.id, finishConn);
    }
  }

  // When the location at sorted position `removedPos` is removed, the gaps
  // around it merge: keep the inbound gap's connection (falling back to the
  // outbound one), shift later gaps up, and drop anything out of range.
  // The start gap (-1) follows the new first location; the finish gap stays
  // pinned after the new last location.
  private repairConnectionGapsForRemoval(journeyId: number, removedPos: number, newLocationCount: number): void {
    // No locations left: every gap (including the endpoint gaps) is gone
    if (newLocationCount < 1) {
      for (const connection of this.journeyConnections(journeyId)) {
        this.deleteConnectionEntity(connection);
      }
      return;
    }

    const oldLocationCount = newLocationCount + 1;
    const conns = this.journeyConnections(journeyId);
    const finishConn = conns.find(c => c.order === oldLocationCount - 1);
    const isRegular = (c: Connection) => c !== finishConn && c.order >= 0;

    const inbound = conns.find(c => isRegular(c) && c.order === removedPos - 1);
    const outbound = conns.find(c => isRegular(c) && c.order === removedPos);

    if (outbound) {
      if (removedPos === 0 || inbound) {
        this.deleteConnectionEntity(outbound);
      } else {
        outbound.order = removedPos - 1;
        this.connections.set(outbound.id, outbound);
      }
    }

    for (const connection of this.journeyConnections(journeyId)) {
      if (isRegular(connection) && connection.order > removedPos) {
        connection.order -= 1;
        this.connections.set(connection.id, connection);
      }
    }

    // Drop regular connections whose gap no longer exists
    const maxGap = newLocationCount - 2;
    for (const connection of this.journeyConnections(journeyId)) {
      if (isRegular(connection) && connection.order > maxGap) {
        this.deleteConnectionEntity(connection);
      }
    }

    // Pin the finish gap to the new last position
    if (finishConn) {
      finishConn.order = newLocationCount - 1;
      this.connections.set(finishConn.id, finishConn);
    }
  }
}

// Choose which storage implementation to use based on environment:
// - STORAGE=memory -> in-memory (no persistence)
// - otherwise      -> local SQLite file (data/journeytracker.db, override with SQLITE_PATH)
import { SqliteStorage } from "./sqlite-storage";

export const storage: IStorage = process.env.STORAGE === "memory"
  ? new MemStorage()
  : new SqliteStorage();
