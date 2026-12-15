import express from 'express';
import { requireRole } from '../middleware/auth.js';
import { listUsers, getUser, createUser, updateUser } from '../services/authService.js';

const router = express.Router();

router.use(requireRole('admin'));

router.get('/', (req, res) => {
  res.json({ rows: listUsers() });
});

router.get('/:id', (req, res, next) => {
  try {
    res.json(getUser(req.params.id));
  } catch (error) {
    next(error);
  }
});

router.post('/', (req, res, next) => {
  try {
    res.status(201).json(createUser(req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.put('/:id', (req, res, next) => {
  try {
    res.json(updateUser(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
