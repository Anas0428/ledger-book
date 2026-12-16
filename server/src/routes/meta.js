import express from 'express';
import { refDefinition } from '../meta/resources.js';
import { referenceOptions, createReference } from '../services/masterService.js';
import { buildMeta } from '../services/metaService.js';
import { requirePermission } from '../middleware/auth.js';
import { getDb } from '../db/database.js';

const router = express.Router();

router.get('/meta', async (req, res, next) => {
  try {
    res.json(await buildMeta(req.user));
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
    res.json({ options: await referenceOptions(req.params.ref, req.user) });
  } catch (error) {
    next(error);
  }
});

router.post('/options/:ref', requirePermission('masters.write'), async (req, res, next) => {
  try {
    res.status(201).json(await createReference(req.params.ref, req.body || {}, req.user));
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
