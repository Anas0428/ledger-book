import express from 'express';
import { SESSION_COOKIE } from '../config.js';
import { requirePermission } from '../middleware/auth.js';
import { listBackups, createBackup, restoreBackup } from '../services/backupService.js';
import { getDb } from '../db/database.js';

const router = express.Router();

router.get('/', requirePermission('backup.read'), async (req, res, next) => {
  try {
    const data = await listBackups(req.user);
    const logs = await getDb()
      .prepare('SELECT * FROM backup_logs ORDER BY created_at DESC, id DESC LIMIT 20')
      .all();
    res.json({ ...data, logs });
  } catch (error) {
    next(error);
  }
});

router.post('/', requirePermission('backup.create'), async (req, res, next) => {
  try {
    const result = await createBackup(req.user, { type: 'manual' });
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
});

router.post('/restore', requirePermission('backup.restore'), async (req, res, next) => {
  try {
    const result = await restoreBackup(req.body?.filename, req.user);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
