import express from 'express';
import { getDb } from '../db/database.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    await getDb().prepare('SELECT 1 AS ok').get();
    res.json({
      ok: true,
      application: 'Ledger Book',
      version: 1,
      database: 'ok',
      time: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

export default router;
