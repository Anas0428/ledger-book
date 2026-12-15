import express from 'express';
import { RESOURCES, refDefinition } from '../meta/resources.js';
import {
  visibleResourceMeta,
  referenceOptions,
  createReference,
} from '../services/masterService.js';
import { requirePermission } from '../middleware/auth.js';
import { getSetting } from '../core/settings.js';
import { getDb } from '../db/database.js';
import { ROLES } from '../core/permissions.js';

const router = express.Router();

router.get('/meta', async (req, res, next) => {
  try {
    const resources = Object.values(RESOURCES).map((resource) => {
      const meta = visibleResourceMeta(resource, req.user);
      if (resource.table === 'items') {
        meta.fields = meta.fields.map((field) => {
          if (field.custom === 1) return { ...field, label: getSetting('item.custom1_label') };
          if (field.custom === 2) return { ...field, label: getSetting('item.custom2_label') };
          if (field.custom === 3) return { ...field, label: getSetting('item.custom3_label') };
          return field;
        });
      }
      return meta;
    });
    const company = await getDb().prepare('SELECT name, currency, locale, date_format, logo_path FROM company_profile WHERE id = 1').get();
    res.json({
      resources,
      company,
      roles: ROLES,
      settings: {
        page_size: getSetting('ui.page_size'),
        currency: company?.currency || 'PKR',
        locale: company?.locale || 'en-PK',
        date_format: company?.date_format || 'dd/MM/yyyy',
        item_custom_labels: [
          getSetting('item.custom1_label'),
          getSetting('item.custom2_label'),
          getSetting('item.custom3_label'),
        ],
        min_password_length: getSetting('security.min_password_length'),
      },
      server_time: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

router.get('/options/:ref', async (req, res, next) => {
  try {
    const def = refDefinition(req.params.ref);
    if (!def) {
      res.status(404).json({ error: 'Unknown reference list' });
      return;
    }
    res.json({ options: await referenceOptions(req.params.ref, req.user) });
  } catch (error) {
    next(error);
  }
});

router.post('/options/:ref', requirePermission('masters.write'), async (req, res, next) => {
  try {
    res.status(201).json(await createReference(req.params.ref, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/shortcuts', async (req, res, next) => {
  try {
    const rows = await getDb()
      .prepare('SELECT id, label, route FROM shortcut_links WHERE active = 1 ORDER BY sort_order, label')
      .all();
    res.json({ shortcuts: rows });
  } catch (error) {
    next(error);
  }
});

export default router;
