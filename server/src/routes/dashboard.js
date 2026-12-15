import express from 'express';
import { dashboardData } from '../services/dashboardService.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json(await dashboardData(req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
