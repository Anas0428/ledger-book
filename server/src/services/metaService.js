import { RESOURCES } from '../meta/resources.js';
import { visibleResourceMeta } from './masterService.js';
import { getSetting } from '../core/settings.js';
import { getDb } from '../db/database.js';
import { ROLES } from '../core/permissions.js';

/**
 * Build the metadata payload shared by `/api/meta` and the auth bootstrap
 * endpoints. Delivering it with `/api/auth/me` and login removes the serial
 * boot waterfall of auth -> meta requests.
 */
export async function buildMeta(user) {
  const resources = Object.values(RESOURCES).map((resource) => {
    const meta = visibleResourceMeta(resource, user);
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
  const db = getDb();
  const [company, shortcuts] = await Promise.all([
    db
      .prepare('SELECT name, currency, locale, date_format, logo_path FROM company_profile WHERE id = 1')
      .get(),
    db
      .prepare('SELECT id, label, route FROM shortcut_links WHERE active = 1 ORDER BY sort_order, label')
      .all(),
  ]);
  return {
    resources,
    company,
    roles: ROLES,
    shortcuts,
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
      mobile_regex: getSetting('validation.mobile_regex'),
      cnic_regex: getSetting('validation.cnic_regex'),
      ntn_regex: getSetting('validation.ntn_regex'),
    },
    server_time: new Date().toISOString(),
  };
}
