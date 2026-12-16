import express from 'express';
import {
  listExpenseMappings,
  createExpenseMapping,
  updateExpenseMapping,
  archiveExpenseMapping,
} from '../services/expenseMappingService.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json(await listExpenseMappings(req.query, req.user));
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await createExpenseMapping(req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await updateExpenseMapping(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    res.json(await archiveExpenseMapping(req.params.id, req.user, false));
  } catch (error) {
    next(error);
  }
});

router.post('/:id/restore', async (req, res, next) => {
  try {
    res.json(await archiveExpenseMapping(req.params.id, req.user, true));
  } catch (error) {
    next(error);
  }
});

export default router;
