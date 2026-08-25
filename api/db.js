// Couche base a double pilote.
//
// DATABASE_URL defini  -> node-postgres vers Supabase ou tout PostgreSQL.
// DATABASE_URL absent  -> PGlite, un vrai PostgreSQL compile en WASM,
//                         dans le process Node, sans installation ni reseau.
//
// La bascule est donc une variable d'environnement, exactement ce que le
// plan de secours du cahier des charges exige (section 12). Le SQL est
// identique des deux cotes : aucune fonction proprietaire (NF-07).

import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(HERE, '.pgdata');

let client = null;
let driver = null;

async function connect() {
  if (client) return client;

  const url = process.env.DATABASE_URL?.trim();

  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({
      connectionString: url,
      ssl: url.includes('localhost') ? false : { rejectUnauthorized: false },
    });
    await pool.query('SELECT 1');
    client = {
      query: (text, params) => pool.query(text, params),
      exec: (sql) => pool.query(sql),
      close: () => pool.end(),
    };
    driver = 'postgres';
  } else {
    const { PGlite } = await import('@electric-sql/pglite');

    // Un arret brutal du serveur pendant une ecriture peut laisser le dossier
    // de donnees dans un etat que PGlite ne sait plus ouvrir : initdb avorte
    // et le prototype ne demarre plus. Devant un jury, ce serait une panne
    // sans explication. On repart donc d'une base neuve plutot que de rester
    // bloque — les donnees sont de toute facon rechargeables par une commande.
    let pg;
    try {
      pg = new PGlite(DATA_DIR);
      await pg.waitReady;
    } catch (err) {
      console.warn(
        `Base locale illisible (${err.message}). Reconstruction, puis « npm run db:reset ».`,
      );
      const fs = await import('node:fs/promises');
      await fs.rm(DATA_DIR, { recursive: true, force: true });
      pg = new PGlite(DATA_DIR);
      await pg.waitReady;
    }

    client = {
      query: (text, params) => pg.query(text, params ?? []),
      exec: (sql) => pg.exec(sql),
      close: () => pg.close(),
    };
    driver = 'pglite';
  }

  return client;
}

/** Execute une requete parametree. Retourne toujours { rows }. */
export async function query(text, params) {
  const c = await connect();
  const res = await c.query(text, params);
  return { rows: res.rows ?? [] };
}

/** Execute un script SQL multi-instructions (migrations, seed). */
export async function exec(sql) {
  const c = await connect();
  return c.exec(sql);
}

/** Raccourci : premiere ligne ou undefined. */
export async function one(text, params) {
  const { rows } = await query(text, params);
  return rows[0];
}

export async function driverName() {
  await connect();
  return driver;
}

export async function close() {
  if (!client) return;
  await client.close();
  client = null;
  driver = null;
}

/**
 * Rouvre la connexion a neuf.
 *
 * Indispensable avant un rechargement complet du schema. Une connexion garde
 * en cache les identifiants internes des tables ; quand le schema les detruit
 * et les recree, ces identifiants ne pointent plus sur rien et PostgreSQL
 * repond « cache lookup failed for relation ». Repartir d'une connexion
 * propre supprime le probleme a la racine.
 */
export async function reconnect() {
  await close();
  await connect();
}

export default { query, exec, one, driverName, close, reconnect };
