import express from 'express';
import { getDb } from '../db/database.js';

const router = express.Router();

router.get('/', (req, res) => {
  const db = getDb();
  const integrity = db.pragma('integrity_check', { simple: true });
  res.json({
    ok: true,
    application: 'Ledger Book',
    version: 1,
    database: integrity,
    time: new Date().toISOString(),
  });
});

export default router;
