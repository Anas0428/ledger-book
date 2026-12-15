import express from 'express';
import { requireRole } from '../middleware/auth.js';
import { listUsers, getUser, createUser, updateUser } from '../services/authService.js';

const router = express.Router();

router.use(requireRole('admin'));

router.get('/', async (req, res, next) => {
  try {
    res.json({ rows: await listUsers() });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    res.json(await getUser(req.params.id));
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await createUser(req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await updateUser(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
