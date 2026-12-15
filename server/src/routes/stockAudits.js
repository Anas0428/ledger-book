import express from 'express';
import { createAudit, getAudit, listAudits, saveCounts, finalizeAudit } from '../services/stockAuditService.js';

const router = express.Router();

router.get('/', (req, res, next) => {
  try {
    res.json({ rows: listAudits(req.user) });
  } catch (error) {
    next(error);
  }
});

router.post('/', (req, res, next) => {
  try {
    res.status(201).json(createAudit(req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', (req, res, next) => {
  try {
    res.json(getAudit(req.params.id, req.user, req.query));
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/counts', (req, res, next) => {
  try {
    res.json(saveCounts(req.params.id, req.body?.counts, req.user));
  } catch (error) {
    next(error);
  }
});

router.post('/:id/finalize', (req, res, next) => {
  try {
    res.json(finalizeAudit(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
