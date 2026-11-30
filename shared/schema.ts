import { pgTable, text, serial, integer, timestamp, json, real, jsonb, decimal, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export const journeys = pgTable("journeys", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  title: text("title").notNull(),
  description: text("description"),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date").notNull(),
  startLocation: text("start_location"),
  finishLocation: text("finish_location"),
  finishSameAsStart: boolean("finish_same_as_start").notNull().default(true),  // round trip: finish == start
  // Map info for the start/finish endpoints (mirrors a location's coordinates + Google Maps link)
  startCoordinates: json("start_coordinates").$type<{ lat: number; lng: number }>(),
  startLocationMapsUrl: text("start_location_maps_url"),
  finishCoordinates: json("finish_coordinates").$type<{ lat: number; lng: number }>(),
  finishLocationMapsUrl: text("finish_location_maps_url"),
  imageUrl: text("image_url"),
  status: text("status").notNull().default("upcoming"),  // upcoming, in_progress, completed
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Updated schema to handle string dates
export const insertJourneySchema = createInsertSchema(journeys)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    startDate: z.string().or(z.date()).transform(val => 
      typeof val === 'string' ? new Date(val) : val
    ),
    endDate: z.string().or(z.date()).transform(val => 
      typeof val === 'string' ? new Date(val) : val
    ),
  });

export const locations = pgTable("locations", {
  id: serial("id").primaryKey(),
  journeyId: integer("journey_id").notNull().references(() => journeys.id),
  title: text("title").notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  startDate: timestamp("start_date").notNull(),
  endDate: timestamp("end_date").notNull(),
  coordinates: json("coordinates").$type<{ lat: number; lng: number }>(),
  googleMapsUrl: text("google_maps_url"),
  status: text("status").notNull().default("planned"),  // planned, visited, booked
  order: integer("order").notNull(),
  notes: json("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Updated schema to handle string dates
export const insertLocationSchema = createInsertSchema(locations)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    startDate: z.string().or(z.date()).transform(val => 
      typeof val === 'string' ? new Date(val) : val
    ),
    endDate: z.string().or(z.date()).transform(val => 
      typeof val === 'string' ? new Date(val) : val
    ),
  });

// Transport types available for connection stops
export const transportTypes = ["car", "train", "plane", "ferry", "bus", "other"] as const;
export type TransportType = (typeof transportTypes)[number];

// Connection model: a connection sits in the gap BETWEEN two adjacent
// locations. `order` is the gap index: the connection at gap i describes
// travel from the location at sorted position i to the one at position i + 1.
// Two virtual gaps cover the journey endpoints: gap -1 is the trip from the
// journey's start location to the first location, and gap L-1 (L = location
// count) is the trip from the last location to the journey's finish location.
// Connections follow the gap — reordering locations never moves them.
export const connections = pgTable("connections", {
  id: serial("id").primaryKey(),
  journeyId: integer("journey_id").notNull().references(() => journeys.id),
  order: integer("order").notNull(), // gap index between sorted locations [order] and [order + 1]
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Connection legs: a connection's route is an alternating chain of legs and
// named stops — From → leg → stop → leg → … → stop → leg → To. Each row here is
// one LEG (the transport segment: car, ferry, …) and carries the name of the
// inline stop it DEPARTS FROM. The first leg (order 1) departs the origin
// location, so its `name` is null; every later leg departs a named waypoint.
// Thus the number of legs always equals the number of stops + 1.
//
// A stop `name` is a lightweight inline place (e.g. "Calais", "Rest stop") — it
// is NOT a `locations` entity: no dates or activities, and it only exists
// within this route. Like a location it can carry map info (coordinates and a
// Google Maps link). (The table keeps its historical `connection_stops` name;
// each row is a leg.)
export const connectionStops = pgTable("connection_stops", {
  id: serial("id").primaryKey(),
  connectionId: integer("connection_id").notNull().references(() => connections.id),
  name: text("name"), // inline name of the stop this leg departs from (null for the first leg)
  coordinates: json("coordinates").$type<{ lat: number; lng: number }>(), // map info of that stop
  googleMapsUrl: text("google_maps_url"),
  transportType: text("transport_type").notNull().default("other"), // car, train, plane, ferry, bus, other
  durationHours: real("duration_hours"),
  order: integer("order").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Schema for inserting connections
export const insertConnectionSchema = createInsertSchema(connections).omit({
  id: true,
  createdAt: true,
});

// Schema for a single stop when creating/updating a connection
export const connectionStopInputSchema = z.object({
  name: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      const trimmed = typeof val === "string" ? val.trim() : val;
      return trimmed ? trimmed : null;
    }),
  coordinates: z
    .object({ lat: z.number(), lng: z.number() })
    .nullable()
    .optional(),
  googleMapsUrl: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => {
      const trimmed = typeof val === "string" ? val.trim() : val;
      return trimmed ? trimmed : null;
    }),
  transportType: z.enum(transportTypes).default("other"),
  durationHours: z.union([
    z.number(),
    z.string().transform(val => (val === "" ? null : parseFloat(val))),
    z.null(),
  ]).nullable().optional(),
});

// Payload for creating/replacing a gap's connection (stops are replaced wholesale)
export const upsertConnectionSchema = z.object({
  stops: z.array(connectionStopInputSchema).default([]),
});

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Journey = typeof journeys.$inferSelect;
export type InsertJourney = z.infer<typeof insertJourneySchema>;

export type Location = typeof locations.$inferSelect;
export type InsertLocation = z.infer<typeof insertLocationSchema>;

export type Connection = typeof connections.$inferSelect;
export type InsertConnection = z.infer<typeof insertConnectionSchema>;

export type ConnectionStop = typeof connectionStops.$inferSelect;
export type ConnectionStopInput = z.infer<typeof connectionStopInputSchema>;
export type UpsertConnection = z.infer<typeof upsertConnectionSchema>;

// Connection together with its ordered stops — the shape returned by the API
export type ConnectionWithStops = Connection & { stops: ConnectionStop[] };

// New Location Activities table for tracking accommodations, activities, and food & drinks
export const locationActivities = pgTable("location_activities", {
  id: serial("id").primaryKey(),
  locationId: integer("location_id").notNull().references(() => locations.id),
  category: text("category").notNull(), // "accommodation", "activity", "food_drinks"
  title: text("title").notNull(),
  description: text("description"),
  imageUrl: text("image_url"),
  link: text("link"),
  googleMapsLink: text("google_maps_link"),
  googleMapsUrl: text("google_maps_url"),
  coordinates: text("coordinates"), // JSON string of {lat: number, lng: number}
  cost: decimal("cost", { precision: 10, scale: 2 }),
  currency: text("currency").default("USD"),
  status: text("status").notNull().default("planned"), // planned, booked, confirmed, completed, cancelled
  activityDate: timestamp("activity_date"),
  isWholeDay: text("is_whole_day").default("false"),
  startTime: timestamp("start_time"),
  endTime: timestamp("end_time"),
  durationHours: real("duration_hours"),
  durationDays: integer("duration_days"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// Schema for inserting location activities
export const insertLocationActivitySchema = createInsertSchema(locationActivities)
  .omit({
    id: true,
    createdAt: true,
  })
  .extend({
    activityDate: z.string().or(z.date()).nullable().optional().transform(val => 
      val ? (typeof val === 'string' ? new Date(val) : val) : null
    ),
    startTime: z.string().or(z.date()).nullable().optional().transform(val => 
      val ? (typeof val === 'string' ? new Date(val) : val) : null
    ),
    endTime: z.string().or(z.date()).nullable().optional().transform(val => 
      val ? (typeof val === 'string' ? new Date(val) : val) : null
    ),
    cost: z.union([
      z.number(),
      z.string().transform(val => val === "" ? null : Number(val)),
      z.null()
    ]).nullable().optional(),
    category: z.enum(["accommodation", "activity", "food_drinks"]),
    status: z.enum(["planned", "booked", "confirmed", "completed", "cancelled"]).default("planned"),
    isWholeDay: z.string().default("false").transform(val => val === "true"),
    durationHours: z.number().nullable().optional(),
    durationDays: z.number().int().nullable().optional()
  });

export type LocationActivity = typeof locationActivities.$inferSelect;
export type InsertLocationActivity = z.infer<typeof insertLocationActivitySchema>;
