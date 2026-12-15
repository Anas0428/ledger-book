import express from 'express';
import { createAudit, getAudit, listAudits, saveCounts, finalizeAudit } from '../services/stockAuditService.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json({ rows: await listAudits(req.user) });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await createAudit(req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    res.json(await getAudit(req.params.id, req.user, req.query));
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/counts', async (req, res, next) => {
  try {
    res.json(await saveCounts(req.params.id, req.body?.counts, req.user));
  } catch (error) {
    next(error);
  }
});

router.post('/:id/finalize', async (req, res, next) => {
  try {
    res.json(await finalizeAudit(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
