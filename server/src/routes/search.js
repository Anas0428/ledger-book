import express from 'express';
import { getDb } from '../db/database.js';
import { hasPermission } from '../core/permissions.js';
import { forbidden } from '../core/errors.js';

const router = express.Router();

const FUZZY_CACHE = new Map();
const LOOKUP_SQL = `
  SELECT id, title, manual_code, barcode,
         GREATEST(
           similarity(title, ?),
           similarity(COALESCE(manual_code, ''), ?),
           similarity(COALESCE(barcode, ''), ?)
         ) AS score
  FROM items
  WHERE active = 1
    AND (
      title ILIKE ? OR manual_code ILIKE ? OR barcode ILIKE ?
      OR title % ? OR manual_code % ?
    )
  ORDER BY score DESC, title ASC
  LIMIT 8
`;

router.get('/items', async (req, res, next) => {
  try {
    if (!hasPermission(req.user, 'items.read')) {
      throw forbidden('You do not have permission to search items.');
    }
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) {
      res.json({ items: [] });
      return;
    }
    const key = q.toLowerCase();
    const now = Date.now();
    const hit = FUZZY_CACHE.get(key);
    if (hit && hit.expiresAt > now) {
      res.json({ items: hit.items });
      return;
    }
    const contains = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    const rows = await getDb()
      .prepare(LOOKUP_SQL)
      .all(q, q, q, contains, contains, contains, q, q);
    if (FUZZY_CACHE.size > 200) FUZZY_CACHE.clear();
    FUZZY_CACHE.set(key, { items: rows, expiresAt: now + 30_000 });
    res.json({ items: rows });
  } catch (error) {
    next(error);
  }
});

export default router;
