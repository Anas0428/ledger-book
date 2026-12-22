export const PERSON_ROLE_LABELS = {
  customer: 'Customer',
  supplier: 'Supplier',
  employee: 'Employee',
};

export const PERSON_ROLE_TONES = {
  customer: 'blue',
  supplier: 'amber',
  employee: 'teal',
};

export const PERSON_ROLE_BY_RESOURCE = {
  customers: 'customer',
  suppliers: 'supplier',
  employees: 'employee',
};

export function isPersonResource(resourceKey) {
  return Boolean(PERSON_ROLE_BY_RESOURCE[resourceKey]);
}
