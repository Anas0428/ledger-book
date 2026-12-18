import express from 'express';
import { getDb, nowIso, tx } from '../db/database.js';
import { requirePermission } from '../middleware/auth.js';
import { recordAudit } from '../core/audit.js';
import { unprocessable } from '../core/errors.js';
import { EMAIL_RE } from '../core/validation.js';
import { hasPermission } from '../core/permissions.js';
import { invalidateMetaCache } from '../core/cache.js';

const router = express.Router();

const TEXT_LIMITS = {
  name: 200,
  legal_name: 200,
  ntn: 30,
  cnic: 30,
  phone: 40,
  email: 200,
  website: 250,
  address: 1000,
  city: 120,
  country: 120,
  logo_path: 250,
};

router.get('/', async (req, res, next) => {
  try {
    const row = await getDb().prepare('SELECT * FROM company_profile WHERE id = 1').get();
    res.json({ company: row, can_edit: hasPermission(req.user, 'company.write') });
  } catch (error) {
    next(error);
  }
});

router.put('/', requirePermission('company.write'), async (req, res, next) => {
  try {
    const db = getDb();
    const before = await db.prepare('SELECT * FROM company_profile WHERE id = 1').get();
    const payload = req.body || {};
    const errors = {};
    const data = {};
    for (const [field, max] of Object.entries(TEXT_LIMITS)) {
      if (payload[field] === undefined) continue;
      const value = payload[field] === null ? null : String(payload[field]).trim() || null;
      if (value && value.length > max) errors[field] = `Use ${max} characters or fewer.`;
      data[field] = value;
    }
    if (payload.name !== undefined && !String(payload.name || '').trim()) {
      errors.name = 'Company name is required.';
    }
    if (payload.email) {
      if (!EMAIL_RE.test(String(payload.email))) errors.email = 'Enter a valid email address.';
    }
    if (payload.currency !== undefined) {
      const currency = String(payload.currency || '').trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(currency)) errors.currency = 'Use a three-letter currency code.';
      data.currency = currency;
    }
    if (payload.locale !== undefined) data.locale = String(payload.locale || 'en-PK').trim() || 'en-PK';
    if (payload.date_format !== undefined) {
      const allowed = ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'dd-MM-yyyy'];
      if (!allowed.includes(payload.date_format)) errors.date_format = 'Select a supported date format.';
      data.date_format = payload.date_format;
    }
    for (const [field, min, max] of [
      ['qty_precision', 0, 4],
      ['money_precision', 0, 4],
    ]) {
      if (payload[field] === undefined) continue;
      const n = Number(payload[field]);
      if (!Number.isInteger(n) || n < min || n > max) errors[field] = `Use a whole number from ${min} to ${max}.`;
      data[field] = n;
    }
    if (Object.keys(errors).length) throw unprocessable('Please correct the highlighted fields.', errors);

    const columns = Object.keys(data);
    if (columns.length) {
      await tx(async () => {
        await db.prepare(
          `UPDATE company_profile SET ${columns.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = 1`,
        ).run(...columns.map((c) => data[c]), nowIso(), req.user.id);
      });
    }
    const after = await db.prepare('SELECT * FROM company_profile WHERE id = 1').get();
    await recordAudit({
      actor: req.user,
      entity: 'company_profile',
      recordId: 1,
      action: 'update',
      before,
      after,
      reason: 'Company profile updated',
    });
    invalidateMetaCache();
    res.json({ company: after });
  } catch (error) {
    next(error);
  }
});

export default router;
