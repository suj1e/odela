import * as SQLite from 'expo-sqlite'

import type { SessionSnapshot } from '../workspace/types'

const DB_NAME = 'odela.db'
let database: Promise<SQLite.SQLiteDatabase> | null = null

const migrate = async (db: SQLite.SQLiteDatabase): Promise<void> => {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS session_cache (
      session_id TEXT PRIMARY KEY NOT NULL,
      updated_at INTEGER NOT NULL,
      snapshot TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS outbox (
      id TEXT PRIMARY KEY NOT NULL,
      session_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `)
}

export const openMobileDatabase = (): Promise<SQLite.SQLiteDatabase> => {
  database ??= SQLite.openDatabaseAsync(DB_NAME).then(async (db) => {
    await migrate(db)
    return db
  })
  return database
}

export const cacheSnapshot = async (snapshot: SessionSnapshot): Promise<void> => {
  const db = await openMobileDatabase()
  await db.runAsync(
    `INSERT INTO session_cache (session_id, updated_at, snapshot)
     VALUES (?, ?, ?)
     ON CONFLICT(session_id) DO UPDATE SET updated_at=excluded.updated_at, snapshot=excluded.snapshot`,
    [snapshot.session.id, Date.now(), JSON.stringify(snapshot)],
  )
}

export const readCachedSnapshot = async (sessionId: string): Promise<SessionSnapshot | null> => {
  const db = await openMobileDatabase()
  const row = await db.getFirstAsync<{ snapshot: string }>(
    'SELECT snapshot FROM session_cache WHERE session_id = ?',
    [sessionId],
  )
  if (!row) return null
  try {
    return JSON.parse(row.snapshot) as SessionSnapshot
  } catch {
    return null
  }
}

export interface OutboxItem {
  id: string
  sessionId: string
  kind: 'prompt' | 'ui.response'
  payload: string
  createdAt: number
}

export const enqueueOutbox = async (item: OutboxItem): Promise<void> => {
  const db = await openMobileDatabase()
  await db.runAsync(
    `INSERT OR REPLACE INTO outbox (id, session_id, kind, payload, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [item.id, item.sessionId, item.kind, item.payload, item.createdAt],
  )
}

export const listOutbox = async (): Promise<OutboxItem[]> => {
  const db = await openMobileDatabase()
  const rows = await db.getAllAsync<{
    id: string
    session_id: string
    kind: 'prompt' | 'ui.response'
    payload: string
    created_at: number
  }>('SELECT * FROM outbox ORDER BY created_at ASC')
  return rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    kind: row.kind,
    payload: row.payload,
    createdAt: row.created_at,
  }))
}

export const removeOutbox = async (id: string): Promise<void> => {
  const db = await openMobileDatabase()
  await db.runAsync('DELETE FROM outbox WHERE id = ?', [id])
}
