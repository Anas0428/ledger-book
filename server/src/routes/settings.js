import express from 'express';
import { SETTING_DEFS, SETTING_MAP, readAllSettings, saveSetting, validateSetting } from '../core/settings.js';
import { requirePermission } from '../middleware/auth.js';
import { recordAudit } from '../core/audit.js';
import { tx } from '../db/database.js';
import { unprocessable } from '../core/errors.js';
import { invalidateMetaCache } from '../core/cache.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const values = await readAllSettings();
    res.json({
      settings: SETTING_DEFS.filter((d) => !d.hidden).map((def) => ({
        ...def,
        value: values[def.key],
      })),
      groups: [...new Set(SETTING_DEFS.filter((d) => !d.hidden).map((d) => d.group))],
    });
  } catch (error) {
    next(error);
  }
});

router.put('/', requirePermission('settings.manage'), async (req, res, next) => {
  try {
    const payload = req.body || {};
    const errors = {};
    const updates = [];
    for (const [key, value] of Object.entries(payload)) {
      const def = SETTING_MAP.get(key);
      if (!def || def.hidden) {
        errors[key] = 'Unknown setting.';
        continue;
      }
      const error = validateSetting(def, value);
      if (error) errors[key] = error;
      else updates.push([def, value]);
    }
    if (Object.keys(errors).length) throw unprocessable('Some settings are invalid.', errors);

    const before = await readAllSettings();
    await tx(async () => {
      for (const [def, value] of updates) await saveSetting(def.key, value, req.user.id);
    });
    const after = await readAllSettings();
    await recordAudit({
      actor: req.user,
      entity: 'settings',
      recordId: 'settings',
      action: 'update',
      before,
      after,
      reason: 'Misc. Settings update',
    });
    invalidateMetaCache();
    res.json({ settings: SETTING_DEFS.filter((d) => !d.hidden).map((def) => ({ ...def, value: after[def.key] })) });
  } catch (error) {
    next(error);
  }
});

router.get('/database-location', (req, res) => {
  res.json({ location: process.env.DATABASE_URL ? 'Managed PostgreSQL (Neon)' : null });
});

export default router;
