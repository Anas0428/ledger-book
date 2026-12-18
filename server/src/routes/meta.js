import express from 'express';
import { refDefinition } from '../meta/resources.js';
import { referenceOptions, createReference } from '../services/masterService.js';
import { buildMeta } from '../services/metaService.js';
import { requirePermission } from '../middleware/auth.js';
import { getDb } from '../db/database.js';
import { cached, invalidateMetaCache } from '../core/cache.js';

const router = express.Router();

function permissionFingerprint(user) {
  const perms = Array.isArray(user?.permissions) ? [...user.permissions].sort() : [];
  return `${user?.role || 'user'}:${perms.join(',')}`;
}

router.get('/meta', async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'private, max-age=30, stale-while-revalidate=120');
    const key = `meta:${permissionFingerprint(req.user)}`;
    res.json(await cached(key, 60_000, () => buildMeta(req.user)));
  } catch (error) {
    next(error);
  }
});

router.get('/options/:ref', async (req, res, next) => {
  try {
    const def = refDefinition(req.params.ref);
    if (!def) {
      res.status(404).json({ error: 'Unknown reference list' });
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=60, stale-while-revalidate=300');
    const key = `options:${req.params.ref}:${permissionFingerprint(req.user)}`;
    res.json({ options: await cached(key, 300_000, () => referenceOptions(req.params.ref, req.user)) });
  } catch (error) {
    next(error);
  }
});

router.post('/options/:ref', requirePermission('masters.write'), async (req, res, next) => {
  try {
    const result = await createReference(req.params.ref, req.body || {}, req.user);
    invalidateMetaCache();
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

router.get('/shortcuts', async (req, res, next) => {
  try {
    const rows = await getDb()
      .prepare('SELECT id, label, route FROM shortcut_links WHERE active = 1 ORDER BY sort_order, label')
      .all();
    res.json({ shortcuts: rows });
  } catch (error) {
    next(error);
  }
});

export default router;
