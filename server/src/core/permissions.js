/**
 * Role → permission catalogue. The business layer checks these permissions;
 * the UI uses them only to hide controls it should not offer.
 */
export const ROLE_PERMISSIONS = {
  admin: ['*'],
  manager: [
    'masters.read',
    'masters.write',
    'masters.archive',
    'reports.read',
    'accounts.read',
    'accounts.write',
    'stock.read',
    'stock.create',
    'stock.finalize',
    'audit.read',
    'compensation.read',
    'settings.read',
    'company.read',
    'company.write',
    'backup.read',
    'backup.create',
    'shortcuts.write',
    'sales.read',
    'sales.write',
    'sales.cancel',
    'purchases.read',
    'purchases.write',
    'purchases.cancel',
    'slips.read',
    'slips.generate',
    'slips.export',
    'ledger.read',
    'ledger.export',
  ],
  operator: [
    'masters.read',
    'masters.write',
    'reports.read',
    'accounts.read',
    'stock.read',
    'stock.create',
    'settings.read',
    'company.read',
    'sales.read',
    'sales.write',
    'purchases.read',
    'purchases.write',
    'slips.read',
    'slips.generate',
    'slips.export',
    'ledger.read',
  ],
  stock: [
    'masters.read',
    'masters.write',
    'reports.read',
    'accounts.read',
    'stock.read',
    'stock.create',
    'stock.finalize',
    'audit.read',
    'settings.read',
    'company.read',
  ],
};

export const ROLES = Object.keys(ROLE_PERMISSIONS);

export function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] || [];
}

export function hasPermission(user, permission) {
  if (!user) return false;
  const perms = permissionsFor(user.role);
  return perms.includes('*') || perms.includes(permission);
}

export function can(user, permission) {
  return hasPermission(user, permission);
}
