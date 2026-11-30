import session from "express-session";
import type Database from "better-sqlite3";

// express-session Store on top of the app's own better-sqlite3 database, so a
// login survives a server restart and long uptimes do not pile sessions up in
// RAM. One row per session; expired rows are pruned on a timer and ignored on
// read. Kept deliberately small — only what express-session calls.
export class SqliteSessionStore extends session.Store {
  private readonly db: Database.Database;
  private readonly pruneTimer: NodeJS.Timeout;

  constructor(db: Database.Database, pruneIntervalMs = 15 * 60 * 1000) {
    super();
    this.db = db;
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        sid TEXT PRIMARY KEY,
        sess TEXT NOT NULL,
        expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS sessions_expires ON sessions (expires);
    `);
    this.prune();
    this.pruneTimer = setInterval(() => this.prune(), pruneIntervalMs);
    this.pruneTimer.unref(); // never keep the process alive just for this
  }

  private expiresAt(sess: session.SessionData): number {
    const expires = sess.cookie?.expires;
    if (expires) return new Date(expires).getTime();
    const maxAge = sess.cookie?.maxAge ?? 86400000;
    return Date.now() + maxAge;
  }

  prune() {
    this.db.prepare("DELETE FROM sessions WHERE expires <= ?").run(Date.now());
  }

  get(sid: string, cb: (err: any, session?: session.SessionData | null) => void) {
    try {
      const row = this.db
        .prepare("SELECT sess FROM sessions WHERE sid = ? AND expires > ?")
        .get(sid, Date.now()) as { sess: string } | undefined;
      cb(null, row ? (JSON.parse(row.sess) as session.SessionData) : null);
    } catch (error) {
      cb(error);
    }
  }

  set(sid: string, sess: session.SessionData, cb?: (err?: any) => void) {
    try {
      this.db
        .prepare("INSERT OR REPLACE INTO sessions (sid, sess, expires) VALUES (?, ?, ?)")
        .run(sid, JSON.stringify(sess), this.expiresAt(sess));
      cb?.();
    } catch (error) {
      cb?.(error);
    }
  }

  destroy(sid: string, cb?: (err?: any) => void) {
    try {
      this.db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
      cb?.();
    } catch (error) {
      cb?.(error);
    }
  }

  touch(sid: string, sess: session.SessionData, cb?: () => void) {
    try {
      this.db.prepare("UPDATE sessions SET expires = ? WHERE sid = ?").run(this.expiresAt(sess), sid);
    } catch (error) {
      console.error("Could not touch session:", error);
    }
    cb?.();
  }

  clear(cb?: (err?: any) => void) {
    try {
      this.db.prepare("DELETE FROM sessions").run();
      cb?.();
    } catch (error) {
      cb?.(error);
    }
  }

  length(cb: (err: any, length?: number) => void) {
    try {
      const row = this.db
        .prepare("SELECT COUNT(*) AS count FROM sessions WHERE expires > ?")
        .get(Date.now()) as { count: number };
      cb(null, row.count);
    } catch (error) {
      cb(error);
    }
  }
}
