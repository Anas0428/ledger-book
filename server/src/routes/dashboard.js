import express from 'express';
import { dashboardData } from '../services/dashboardService.js';

const router = express.Router();

router.get('/', (req, res) => {
  res.json(dashboardData(req.user));
});

export default router;
