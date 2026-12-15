import express from 'express';
import { SETTING_DEFS, SETTING_MAP, readAllSettings, saveSetting, validateSetting } from '../core/settings.js';
import { requirePermission } from '../middleware/auth.js';
import { recordAudit } from '../core/audit.js';
import { getDb, tx } from '../db/database.js';
import { unprocessable } from '../core/errors.js';

const router = express.Router();

router.get('/', (req, res) => {
  const values = readAllSettings();
  res.json({
    settings: SETTING_DEFS.filter((d) => !d.hidden).map((def) => ({
      ...def,
      value: values[def.key],
    })),
    groups: [...new Set(SETTING_DEFS.filter((d) => !d.hidden).map((d) => d.group))],
  });
});

router.put('/', requirePermission('settings.manage'), (req, res, next) => {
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

    const before = readAllSettings();
    tx(() => {
      for (const [def, value] of updates) saveSetting(def.key, value, req.user.id);
    });
    const after = readAllSettings();
    recordAudit({
      actor: req.user,
      entity: 'settings',
      recordId: 'settings',
      action: 'update',
      before,
      after,
      reason: 'Misc. Settings update',
    });
    res.json({ settings: SETTING_DEFS.filter((d) => !d.hidden).map((def) => ({ ...def, value: after[def.key] })) });
  } catch (error) {
    next(error);
  }
});

router.get('/database-location', (req, res) => {
  const row = getDb().prepare("SELECT file FROM pragma_database_list WHERE name = 'main'").get();
  res.json({ location: row?.file || null });
});

export default router;
