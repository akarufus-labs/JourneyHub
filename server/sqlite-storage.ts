import Database from "better-sqlite3";
import fs from "fs";
import { randomBytes } from "crypto";
import path from "path";
import session from "express-session";
import { SqliteSessionStore } from "./sqlite-session-store";
import {
  type User, type InsertUser,
  type Journey, type InsertJourney,
  type Location, type InsertLocation,
  type Connection,
  type ConnectionStop, type ConnectionStopInput, type ConnectionWithStops,
  type LocationActivity, type InsertLocationActivity
} from "@shared/schema";
import type { IStorage } from "./storage";

// The app was called Journey Tracker before; a database created under the old
// default name is renamed once (with its WAL/SHM side files) so an existing
// instance keeps its data after the upgrade.
function adoptLegacyDatabase(dir: string, file: string) {
  const legacy = path.join(dir, "journeytracker.db");
  if (fs.existsSync(file) || !fs.existsSync(legacy)) return;
  for (const suffix of ["", "-wal", "-shm"]) {
    if (fs.existsSync(legacy + suffix)) fs.renameSync(legacy + suffix, file + suffix);
  }
  console.log(`Renamed ${legacy} to ${file}`);
}

// File-backed SQLite storage. Row shapes follow the Drizzle schema in shared/;
// dates are stored as ISO-8601 TEXT, JSON columns as serialized TEXT, and
// booleans as INTEGER 0/1 (except is_whole_day, which the API models as the
// strings 'true'/'false').
export class SqliteStorage implements IStorage {
  private db: Database.Database;
  sessionStore: session.Store;

  constructor(dbPath?: string) {
    const defaultDir = path.join(process.cwd(), "data");
    const file = dbPath || process.env.SQLITE_PATH || path.join(defaultDir, "journeyhub.db");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!dbPath && !process.env.SQLITE_PATH) {
      adoptLegacyDatabase(defaultDir, file);
    }

    this.db = new Database(file);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");

    this.initDb();

    // Sessions live in the same database, so a login survives a restart
    this.sessionStore = new SqliteSessionStore(this.db);
  }

  // The cookie-signing secret has to be stable across restarts for persisted
  // sessions to stay valid. If SESSION_SECRET is not configured, one is
  // generated on first start and kept in the settings table.
  sessionSecret(): string {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = 'session_secret'").get() as
      | { value: string }
      | undefined;
    if (row) return row.value;
    const secret = randomBytes(32).toString("hex");
    this.db.prepare("INSERT INTO settings (key, value) VALUES ('session_secret', ?)").run(secret);
    return secret;
  }

  private initDb() {
    // Fresh schema — no legacy migrations needed for a new SQLite database
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );

      CREATE TABLE IF NOT EXISTS journeys (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id),
        title TEXT NOT NULL,
        description TEXT,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        start_location TEXT,
        finish_location TEXT,
        finish_same_as_start INTEGER NOT NULL DEFAULT 1,
        start_coordinates TEXT,
        start_location_maps_url TEXT,
        finish_coordinates TEXT,
        finish_location_maps_url TEXT,
        image_url TEXT,
        status TEXT NOT NULL DEFAULT 'upcoming',
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );

      CREATE TABLE IF NOT EXISTS locations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT,
        image_url TEXT,
        start_date TEXT NOT NULL,
        end_date TEXT NOT NULL,
        coordinates TEXT,
        google_maps_url TEXT,
        status TEXT NOT NULL DEFAULT 'planned',
        "order" INTEGER NOT NULL,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );

      CREATE TABLE IF NOT EXISTS connections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        journey_id INTEGER NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
        "order" INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );

      CREATE TABLE IF NOT EXISTS connection_stops (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        connection_id INTEGER NOT NULL REFERENCES connections(id) ON DELETE CASCADE,
        name TEXT,
        coordinates TEXT,
        google_maps_url TEXT,
        transport_type TEXT NOT NULL DEFAULT 'other',
        duration_hours REAL,
        "order" INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );

      CREATE TABLE IF NOT EXISTS location_activities (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        location_id INTEGER NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        image_url TEXT,
        link TEXT,
        google_maps_link TEXT,
        google_maps_url TEXT,
        coordinates TEXT,
        cost TEXT,
        currency TEXT DEFAULT 'USD',
        status TEXT NOT NULL DEFAULT 'planned',
        activity_date TEXT,
        is_whole_day TEXT DEFAULT 'false',
        start_time TEXT,
        end_time TEXT,
        duration_hours REAL,
        duration_days INTEGER,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
    `);

    // Columns added after the table above first shipped (SQLite has no
    // ADD COLUMN IF NOT EXISTS)
    this.ensureColumn("connection_stops", "coordinates", "TEXT");
    this.ensureColumn("connection_stops", "google_maps_url", "TEXT");

    console.log("SQLite database initialized");
  }

  /** Add a column to an existing table if it is missing */
  private ensureColumn(table: string, column: string, type: string) {
    const columns = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!columns.some((c) => c.name === column)) {
      this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }

  // ---- value marshalling -------------------------------------------------

  // camelCase -> snake_case column names
  private transformForDb(obj: any): any {
    const result: any = {};
    for (const [key, value] of Object.entries(obj)) {
      const snakeKey = key.replace(/([A-Z])/g, "_$1").toLowerCase();
      result[snakeKey] = key === "cost" && value !== null && value !== undefined ? String(value) : value;
    }
    return result;
  }

  // Convert a JS value to something better-sqlite3 can bind
  private toDbValue(key: string, value: any): any {
    if (value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "boolean") {
      // is_whole_day is modeled as the strings 'true'/'false' throughout the API
      return key === "is_whole_day" ? String(value) : (value ? 1 : 0);
    }
    if (value !== null && typeof value === "object") return JSON.stringify(value);
    return value;
  }

  private parseJson(value: any): any {
    if (value === null || value === undefined) return null;
    if (typeof value !== "string") return value;
    try { return JSON.parse(value); } catch { return null; }
  }

  // ---- row mappers (DB rows -> shared/schema types) ----------------------

  private mapUser(row: any): User {
    return {
      id: row.id,
      username: row.username,
      password: row.password,
      createdAt: new Date(row.created_at)
    };
  }

  private mapJourney = (row: any): Journey => ({
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    startDate: new Date(row.start_date),
    endDate: new Date(row.end_date),
    startLocation: row.start_location ?? null,
    finishLocation: row.finish_location ?? null,
    finishSameAsStart: row.finish_same_as_start == null ? true : !!row.finish_same_as_start,
    startCoordinates: this.parseJson(row.start_coordinates),
    startLocationMapsUrl: row.start_location_maps_url ?? null,
    finishCoordinates: this.parseJson(row.finish_coordinates),
    finishLocationMapsUrl: row.finish_location_maps_url ?? null,
    imageUrl: row.image_url,
    status: row.status,
    createdAt: new Date(row.created_at)
  });

  private mapLocation = (row: any): Location => ({
    id: row.id,
    journeyId: row.journey_id,
    title: row.title,
    description: row.description,
    startDate: new Date(row.start_date),
    endDate: new Date(row.end_date),
    imageUrl: row.image_url,
    coordinates: this.parseJson(row.coordinates),
    googleMapsUrl: row.google_maps_url,
    status: row.status,
    order: row.order,
    notes: this.parseJson(row.notes),
    createdAt: new Date(row.created_at)
  });

  private mapLocationActivity = (row: any): LocationActivity => ({
    id: row.id,
    locationId: row.location_id,
    category: row.category,
    title: row.title,
    description: row.description,
    imageUrl: row.image_url,
    link: row.link,
    googleMapsLink: row.google_maps_link,
    googleMapsUrl: row.google_maps_url,
    coordinates: row.coordinates, // plain TEXT column: JSON string passes through
    cost: row.cost !== null && row.cost !== undefined ? String(row.cost) : null,
    currency: row.currency,
    status: row.status || "planned",
    activityDate: row.activity_date ? new Date(row.activity_date) : null,
    isWholeDay: row.is_whole_day || "false",
    startTime: row.start_time ? new Date(row.start_time) : null,
    endTime: row.end_time ? new Date(row.end_time) : null,
    durationHours: row.duration_hours || null,
    durationDays: row.duration_days || null,
    createdAt: new Date(row.created_at)
  });

  private mapConnection = (row: any): Connection => ({
    id: row.id,
    journeyId: row.journey_id,
    order: row.order,
    createdAt: new Date(row.created_at)
  });

  private mapConnectionStop = (row: any): ConnectionStop => ({
    id: row.id,
    connectionId: row.connection_id,
    name: row.name ?? null,
    coordinates: this.parseJson(row.coordinates),
    googleMapsUrl: row.google_maps_url ?? null,
    transportType: row.transport_type || "other",
    durationHours: row.duration_hours,
    order: row.order,
    createdAt: new Date(row.created_at)
  });

  // ---- User management ---------------------------------------------------

  async getUser(id: number): Promise<User | undefined> {
    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    return row ? this.mapUser(row) : undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const row = this.db.prepare("SELECT * FROM users WHERE username = ?").get(username);
    return row ? this.mapUser(row) : undefined;
  }

  async createUser(user: InsertUser): Promise<User> {
    const row = this.db.prepare(
      "INSERT INTO users (username, password) VALUES (?, ?) RETURNING *"
    ).get(user.username, user.password);
    return this.mapUser(row);
  }

  // ---- Journey management ------------------------------------------------

  async getJourneys(): Promise<Journey[]> {
    const rows = this.db.prepare("SELECT * FROM journeys ORDER BY created_at DESC").all();
    return rows.map(this.mapJourney);
  }

  async getJourneysByUserId(userId: number): Promise<Journey[]> {
    const rows = this.db.prepare("SELECT * FROM journeys WHERE user_id = ? ORDER BY created_at DESC").all(userId);
    return rows.map(this.mapJourney);
  }

  async getJourney(id: number): Promise<Journey | undefined> {
    const row = this.db.prepare("SELECT * FROM journeys WHERE id = ?").get(id);
    return row ? this.mapJourney(row) : undefined;
  }

  async createJourney(journey: InsertJourney): Promise<Journey> {
    const data = this.transformForDb(journey);
    const row = this.db.prepare(
      `INSERT INTO journeys (title, description, start_date, end_date, start_location, finish_location, finish_same_as_start, start_coordinates, start_location_maps_url, finish_coordinates, finish_location_maps_url, image_url, status, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    ).get(
      data.title,
      data.description ?? null,
      this.toDbValue("start_date", data.start_date),
      this.toDbValue("end_date", data.end_date),
      data.start_location ?? null,
      data.finish_location ?? null,
      this.toDbValue("finish_same_as_start", data.finish_same_as_start ?? true),
      data.start_coordinates ? JSON.stringify(data.start_coordinates) : null,
      data.start_location_maps_url ?? null,
      data.finish_coordinates ? JSON.stringify(data.finish_coordinates) : null,
      data.finish_location_maps_url ?? null,
      data.image_url ?? null,
      data.status || "upcoming",
      data.user_id ?? null
    );
    return this.mapJourney(row);
  }

  async updateJourney(id: number, journey: Partial<InsertJourney>): Promise<Journey | undefined> {
    if (Object.keys(journey).length === 0) {
      return this.getJourney(id);
    }
    const data = this.transformForDb(journey);
    const setClauses: string[] = [];
    const values: any[] = [];
    for (const [key, value] of Object.entries(data)) {
      setClauses.push(`${key} = ?`);
      values.push(this.toDbValue(key, value));
    }
    values.push(id);
    const row = this.db.prepare(
      `UPDATE journeys SET ${setClauses.join(", ")} WHERE id = ? RETURNING *`
    ).get(...values);
    return row ? this.mapJourney(row) : undefined;
  }

  async deleteJourney(id: number): Promise<boolean> {
    const result = this.db.prepare("DELETE FROM journeys WHERE id = ?").run(id);
    return result.changes > 0;
  }

  // ---- Location management -----------------------------------------------

  async getLocations(journeyId: number): Promise<Location[]> {
    const rows = this.db.prepare(
      'SELECT * FROM locations WHERE journey_id = ? ORDER BY "order" ASC'
    ).all(journeyId);
    return rows.map(this.mapLocation);
  }

  async getLocation(id: number): Promise<Location | undefined> {
    const row = this.db.prepare("SELECT * FROM locations WHERE id = ?").get(id);
    return row ? this.mapLocation(row) : undefined;
  }

  async createLocation(location: InsertLocation): Promise<Location> {
    const data = this.transformForDb(location);
    const row = this.db.prepare(
      `INSERT INTO locations (journey_id, title, description, start_date, end_date,
                              image_url, coordinates, google_maps_url, status, "order", notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    ).get(
      data.journey_id,
      data.title,
      data.description ?? null,
      this.toDbValue("start_date", data.start_date),
      this.toDbValue("end_date", data.end_date),
      data.image_url ?? null,
      data.coordinates ? JSON.stringify(data.coordinates) : null,
      data.google_maps_url ?? null,
      data.status || "planned",
      data.order,
      data.notes ? JSON.stringify(data.notes) : null
    );
    const created = this.mapLocation(row);

    // A location inserted mid-journey pushes the gaps after it down the list
    const insertPos = this.getLocationPosition(created.journeyId, created.id);
    const countRow = this.db.prepare(
      "SELECT COUNT(*) AS count FROM locations WHERE journey_id = ?"
    ).get(created.journeyId) as { count: number };
    const oldLocationCount = (countRow?.count ?? 1) - 1;
    this.shiftConnectionGapsForInsert(created.journeyId, insertPos, oldLocationCount);

    return created;
  }

  async updateLocation(id: number, location: Partial<InsertLocation>): Promise<Location | undefined> {
    if (Object.keys(location).length === 0) {
      return this.getLocation(id);
    }
    const data = this.transformForDb(location);
    const setClauses: string[] = [];
    const values: any[] = [];
    for (const [key, value] of Object.entries(data)) {
      setClauses.push(`${key === "order" ? '"order"' : key} = ?`);
      values.push(this.toDbValue(key, value));
    }
    values.push(id);
    const row = this.db.prepare(
      `UPDATE locations SET ${setClauses.join(", ")} WHERE id = ? RETURNING *`
    ).get(...values);
    return row ? this.mapLocation(row) : undefined;
  }

  async updateLocationOrder(journeyId: number, locationIds: number[]): Promise<boolean> {
    try {
      const update = this.db.prepare(
        'UPDATE locations SET "order" = ? WHERE id = ? AND journey_id = ?'
      );
      this.db.transaction(() => {
        for (let i = 0; i < locationIds.length; i++) {
          update.run(i + 1, locationIds[i], journeyId);
        }
      })();
      return true;
    } catch (error) {
      console.error("Error updating location order:", error);
      return false;
    }
  }

  async deleteLocation(id: number): Promise<boolean> {
    // Capture the removed location's position before deleting so the
    // connection gap indexes can be repaired afterwards
    const locationRow = this.db.prepare("SELECT journey_id FROM locations WHERE id = ?").get(id) as any;
    if (!locationRow) return false;

    const journeyId = locationRow.journey_id;
    const removedPos = this.getLocationPosition(journeyId, id);
    const countRow = this.db.prepare(
      "SELECT COUNT(*) AS count FROM locations WHERE journey_id = ?"
    ).get(journeyId) as { count: number };
    const locationCount = countRow?.count ?? 0;

    // Cascade delete removes related location activities
    const result = this.db.prepare("DELETE FROM locations WHERE id = ?").run(id);
    if (result.changes === 0) return false;

    this.repairConnectionGapsForRemoval(journeyId, removedPos, locationCount - 1);
    return true;
  }

  // ---- Location Activities management ------------------------------------

  async getLocationActivities(locationId: number): Promise<LocationActivity[]> {
    const rows = this.db.prepare(
      "SELECT * FROM location_activities WHERE location_id = ?"
    ).all(locationId);
    return rows.map(this.mapLocationActivity);
  }

  async getLocationActivity(id: number): Promise<LocationActivity | undefined> {
    const row = this.db.prepare("SELECT * FROM location_activities WHERE id = ?").get(id);
    return row ? this.mapLocationActivity(row) : undefined;
  }

  async createLocationActivity(activity: InsertLocationActivity): Promise<LocationActivity> {
    const data = this.transformForDb(activity);
    const keys = Object.keys(data);
    const columns = keys.map(k => (k === "order" ? '"order"' : k)).join(", ");
    const placeholders = keys.map(() => "?").join(", ");
    const values = keys.map(k => this.toDbValue(k, data[k]));

    const row = this.db.prepare(
      `INSERT INTO location_activities (${columns}) VALUES (${placeholders}) RETURNING *`
    ).get(...values);
    return this.mapLocationActivity(row);
  }

  async updateLocationActivity(id: number, activity: Partial<InsertLocationActivity>): Promise<LocationActivity | undefined> {
    const existing = this.db.prepare("SELECT * FROM location_activities WHERE id = ?").get(id);
    if (!existing) return undefined;

    const data = this.transformForDb(activity);
    const setClauses: string[] = [];
    const values: any[] = [];
    for (const [key, value] of Object.entries(data)) {
      setClauses.push(`${key} = ?`);
      values.push(this.toDbValue(key, value));
    }
    if (setClauses.length === 0) return this.mapLocationActivity(existing);
    values.push(id);

    const row = this.db.prepare(
      `UPDATE location_activities SET ${setClauses.join(", ")} WHERE id = ? RETURNING *`
    ).get(...values);
    return this.mapLocationActivity(row);
  }

  async deleteLocationActivity(id: number): Promise<boolean> {
    const result = this.db.prepare("DELETE FROM location_activities WHERE id = ?").run(id);
    return result.changes > 0;
  }

  // ---- Connection management ---------------------------------------------

  async getConnections(journeyId: number): Promise<ConnectionWithStops[]> {
    const rows = this.db.prepare(
      'SELECT * FROM connections WHERE journey_id = ? ORDER BY "order" ASC'
    ).all(journeyId) as any[];
    if (rows.length === 0) return [];

    const ids = rows.map(row => row.id);
    const stopRows = this.db.prepare(
      `SELECT * FROM connection_stops WHERE connection_id IN (${ids.map(() => "?").join(", ")}) ORDER BY "order" ASC`
    ).all(...ids) as any[];

    const stopsByConnection = new Map<number, ConnectionStop[]>();
    for (const row of stopRows) {
      const stop = this.mapConnectionStop(row);
      const list = stopsByConnection.get(stop.connectionId) || [];
      list.push(stop);
      stopsByConnection.set(stop.connectionId, list);
    }

    return rows.map(row => ({
      ...this.mapConnection(row),
      stops: stopsByConnection.get(row.id) || []
    }));
  }

  async getConnectionByGap(journeyId: number, gapIndex: number): Promise<ConnectionWithStops | undefined> {
    const row = this.db.prepare(
      'SELECT * FROM connections WHERE journey_id = ? AND "order" = ?'
    ).get(journeyId, gapIndex);
    if (!row) return undefined;

    const connection = this.mapConnection(row);
    const stopRows = this.db.prepare(
      'SELECT * FROM connection_stops WHERE connection_id = ? ORDER BY "order" ASC'
    ).all(connection.id);
    return { ...connection, stops: stopRows.map(this.mapConnectionStop) };
  }

  async upsertConnectionForGap(journeyId: number, gapIndex: number, stops: ConnectionStopInput[]): Promise<ConnectionWithStops> {
    return this.db.transaction(() => {
      // Find or create the connection for this gap
      let connectionRow = this.db.prepare(
        'SELECT * FROM connections WHERE journey_id = ? AND "order" = ?'
      ).get(journeyId, gapIndex) as any;

      if (!connectionRow) {
        connectionRow = this.db.prepare(
          'INSERT INTO connections (journey_id, "order") VALUES (?, ?) RETURNING *'
        ).get(journeyId, gapIndex);
      }

      // Replace the stops wholesale
      this.db.prepare("DELETE FROM connection_stops WHERE connection_id = ?").run(connectionRow.id);

      const insertStop = this.db.prepare(
        `INSERT INTO connection_stops (connection_id, name, coordinates, google_maps_url, transport_type, duration_hours, "order")
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`
      );
      const insertedStops: ConnectionStop[] = [];
      for (let i = 0; i < stops.length; i++) {
        const stop = stops[i];
        const row = insertStop.get(
          connectionRow.id,
          stop.name ?? null,
          stop.coordinates ? JSON.stringify(stop.coordinates) : null,
          stop.googleMapsUrl ?? null,
          stop.transportType || "other",
          stop.durationHours ?? null,
          i + 1
        );
        insertedStops.push(this.mapConnectionStop(row));
      }

      return { ...this.mapConnection(connectionRow), stops: insertedStops };
    })();
  }

  async deleteConnectionForGap(journeyId: number, gapIndex: number): Promise<boolean> {
    // Stops are removed by the ON DELETE CASCADE on connection_stops
    const result = this.db.prepare(
      'DELETE FROM connections WHERE journey_id = ? AND "order" = ?'
    ).run(journeyId, gapIndex);
    return result.changes > 0;
  }

  // Sorted position of a location within its journey (0-based)
  private getLocationPosition(journeyId: number, locationId: number): number {
    const row = this.db.prepare(
      `SELECT COUNT(*) AS pos
       FROM locations l
       WHERE l.journey_id = ?
         AND (l."order" < (SELECT "order" FROM locations WHERE id = ?)
              OR (l."order" = (SELECT "order" FROM locations WHERE id = ?) AND l.id < ?))`
    ).get(journeyId, locationId, locationId, locationId) as { pos: number };
    return row?.pos ?? 0;
  }

  // Keep gap indexes in step with the location list on insert/removal.
  // See MemStorage for the semantics: connections follow the gap, the start
  // gap (-1) never moves, and the finish gap stays pinned after the last
  // location.
  private shiftConnectionGapsForInsert(journeyId: number, insertPos: number, oldLocationCount: number): void {
    if (oldLocationCount < 1) return;

    this.db.transaction(() => {
      // The finish gap sits at oldLocationCount - 1 (unambiguous: regular
      // gaps only go up to oldLocationCount - 2)
      const finish = this.db.prepare(
        'SELECT id FROM connections WHERE journey_id = ? AND "order" = ?'
      ).get(journeyId, oldLocationCount - 1) as any;
      const finishId: number | null = finish?.id ?? null;

      // Shift the regular gaps at or after the insert position
      this.db.prepare(
        `UPDATE connections SET "order" = "order" + 1
         WHERE journey_id = ? AND "order" >= ? AND "order" BETWEEN 0 AND ?
           AND (? IS NULL OR id != ?)`
      ).run(journeyId, insertPos, oldLocationCount - 2, finishId, finishId);

      // Pin the finish gap to the new last position
      if (finishId !== null) {
        this.db.prepare('UPDATE connections SET "order" = ? WHERE id = ?')
          .run(oldLocationCount, finishId);
      }
    })();
  }

  private repairConnectionGapsForRemoval(journeyId: number, removedPos: number, newLocationCount: number): void {
    this.db.transaction(() => {
      // No locations left: every gap (including the endpoint gaps) is gone
      if (newLocationCount < 1) {
        this.db.prepare("DELETE FROM connections WHERE journey_id = ?").run(journeyId);
        return;
      }

      const oldLocationCount = newLocationCount + 1;

      // The finish gap sits at oldLocationCount - 1; exclude it (and the
      // start gap at -1) from the regular merge/shift below
      const finish = this.db.prepare(
        'SELECT id FROM connections WHERE journey_id = ? AND "order" = ?'
      ).get(journeyId, oldLocationCount - 1) as any;
      const finishId: number | null = finish?.id ?? null;

      // Merge the gaps around the removed position: keep the inbound gap's
      // connection, fall back to the outbound one
      const outbound = this.db.prepare(
        `SELECT id FROM connections
         WHERE journey_id = ? AND "order" = ? AND "order" BETWEEN 0 AND ?
           AND (? IS NULL OR id != ?)`
      ).get(journeyId, removedPos, oldLocationCount - 2, finishId, finishId) as any;

      if (outbound) {
        const inbound = this.db.prepare(
          `SELECT id FROM connections
           WHERE journey_id = ? AND "order" = ? AND "order" >= 0
             AND (? IS NULL OR id != ?)`
        ).get(journeyId, removedPos - 1, finishId, finishId) as any;

        if (removedPos === 0 || inbound) {
          this.db.prepare("DELETE FROM connections WHERE id = ?").run(outbound.id);
        } else {
          this.db.prepare('UPDATE connections SET "order" = ? WHERE id = ?')
            .run(removedPos - 1, outbound.id);
        }
      }

      // Shift the regular gaps after the removed position up the list
      this.db.prepare(
        `UPDATE connections SET "order" = "order" - 1
         WHERE journey_id = ? AND "order" > ? AND "order" BETWEEN 0 AND ?
           AND (? IS NULL OR id != ?)`
      ).run(journeyId, removedPos, oldLocationCount - 2, finishId, finishId);

      // Drop regular connections whose gap no longer exists
      this.db.prepare(
        `DELETE FROM connections
         WHERE journey_id = ? AND "order" > ? AND (? IS NULL OR id != ?)`
      ).run(journeyId, newLocationCount - 2, finishId, finishId);

      // Pin the finish gap to the new last position
      if (finishId !== null) {
        this.db.prepare('UPDATE connections SET "order" = ? WHERE id = ?')
          .run(newLocationCount - 1, finishId);
      }
    })();
  }
}
