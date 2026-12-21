import pg from "pg";
import { DatabaseSync } from "node:sqlite";

export const cloud = Boolean(
  process.env.DATABASE_URL && process.env.DB !== ":memory:",
);
if (process.env.VERCEL && !cloud)
  throw new Error("Production requires DATABASE_URL");
const pool = cloud
  ? new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 4,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
    })
  : null;
const local = cloud
  ? null
  : new DatabaseSync(process.env.DB || "twiggy.sqlite");
const schema =
  "CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE,password TEXT,state TEXT); CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid TEXT REFERENCES users(id),expires BIGINT)";
if (local) local.exec("PRAGMA journal_mode=WAL;" + schema);
let ready;
async function initialize() {
  if (!ready)
    ready = pool.query(schema).catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}
export async function query(sql, ...args) {
  if (local) {
    const stmt = local.prepare(sql);
    return sql.startsWith("SELECT") ? stmt.get(...args) : stmt.run(...args);
  }
  await initialize();
  let index = 0;
  const result = await pool.query(
    sql.replaceAll("?", () => "$" + ++index),
    args,
  );
  return result.rows[0];
}
export async function read(uid) {
  return JSON.parse(
    (await query("SELECT state FROM users WHERE id=?", uid)).state,
  );
}
export async function update(uid, fn) {
  if (local) {
    local.exec("BEGIN IMMEDIATE");
    try {
      const state = JSON.parse(
        local.prepare("SELECT state FROM users WHERE id=?").get(uid).state,
      );
      const value = fn(state);
      local
        .prepare("UPDATE users SET state=? WHERE id=?")
        .run(JSON.stringify(state), uid);
      local.exec("COMMIT");
      return value;
    } catch (error) {
      local.exec("ROLLBACK");
      throw error;
    }
  }
  await initialize();
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const { rows } = await c.query(
      "SELECT state FROM users WHERE id=$1 FOR UPDATE",
      [uid],
    );
    const state = JSON.parse(rows[0].state);
    const value = fn(state);
    const next = JSON.stringify(state);
    if (next !== rows[0].state)
      await c.query("UPDATE users SET state=$1 WHERE id=$2", [next, uid]);
    await c.query("COMMIT");
    return value;
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
}
export function groupHost(hash) {
  return query(
    cloud
      ? "SELECT id FROM users WHERE state::jsonb #>> '{group,hash}'=? AND (state::jsonb #>> '{group,expires}')::bigint>?"
      : "SELECT id FROM users WHERE json_extract(state,'$.group.hash')=? AND json_extract(state,'$.group.expires')>?",
    hash,
    Date.now(),
  );
}
