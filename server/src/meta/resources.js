import { PAKISTAN_BANKS, PAKISTAN_BANK_GROUPS } from './pakistanBanks.js';

/**
 * Reference lists used by selection controls and inline "Add new" actions.
 * Each reference points at a master table and the column shown to users.
 */
export const REFS = {
  customerGroups: {
    table: 'customer_groups',
    column: 'title',
    label: 'Customer group',
    inline: true,
  },
  supplierGroups: {
    table: 'supplier_groups',
    column: 'title',
    label: 'Supplier group',
    inline: true,
  },
  sectors: { table: 'locations', column: 'title', label: 'Sector', kind: 'sector', inline: true },
  areas: { table: 'locations', column: 'title', label: 'Area', kind: 'area', inline: true },
  zones: { table: 'locations', column: 'title', label: 'Zone', kind: 'zone', inline: true },
  cities: { table: 'locations', column: 'title', label: 'City', kind: 'city', inline: true },
  countries: { table: 'locations', column: 'title', label: 'Country', kind: 'country', inline: true },
  categories: { table: 'categories', column: 'title', label: 'Category', inline: true },
  measures: { table: 'measures', column: 'title', label: 'Measure', inline: true },
  brands: { table: 'brands', column: 'title', label: 'Brand / company', inline: true },
  accounts: { table: 'accounts', column: 'title', label: 'Account', inline: false },
  banks: { table: 'banks', column: 'name', label: 'Bank', inline: false },
  customers: {
    table: 'customers',
    column: 'first_name',
    labelSql: "COALESCE(NULLIF(trim(account_title), ''), trim(first_name || ' ' || COALESCE(last_name, ''))) || CASE WHEN manual_code IS NOT NULL AND trim(manual_code) <> '' THEN ' (' || manual_code || ')' ELSE '' END",
    label: 'Customer',
    inline: false,
  },
  suppliers: {
    table: 'suppliers',
    column: 'first_name',
    labelSql: "COALESCE(NULLIF(trim(account_title), ''), trim(first_name || ' ' || COALESCE(last_name, ''))) || CASE WHEN manual_code IS NOT NULL AND trim(manual_code) <> '' THEN ' (' || manual_code || ')' ELSE '' END",
    label: 'Supplier',
    inline: false,
  },
  items: {
    table: 'items',
    column: 'title',
    labelSql: "title || CASE WHEN manual_code IS NOT NULL AND trim(manual_code) <> '' THEN ' (' || manual_code || ')' ELSE '' END",
    label: 'Item',
    inline: false,
  },
};

const date = (name, label, extra = {}) => ({
  name,
  label,
  type: 'date',
  ...extra,
});
const text = (name, label, extra = {}) => ({
  name,
  label,
  type: 'text',
  max: 250,
  ...extra,
});
const bankSelect = (name, label, extra = {}) => ({
  name,
  label,
  type: 'select',
  options: PAKISTAN_BANKS,
  optionGroups: PAKISTAN_BANK_GROUPS,
  placeholder: 'Select bank…',
  default: '',
  ...extra,
});

const CUSTOMER_FIELDS = [
  date('registration_date', 'Registration date', { required: true, section: 'Registration' }),
  {
    name: 'customer_group_id',
    label: 'Customer group',
    type: 'ref',
    ref: 'customerGroups',
    inline: true,
    section: 'Registration',
  },
  {
    name: 'category_id',
    label: 'Customer category',
    type: 'ref',
    ref: 'categories',
    inline: true,
    section: 'Registration',
  },
  text('account_title', 'Account title', { max: 200, section: 'Account' }),
  text('manual_code', 'Manual code', {
    max: 60,
    section: 'Account',
    readOnly: true,
    placeholder: 'Auto-generated',
    help: "Auto-generated 4-digit code shared with the same person's supplier and employee records.",
  }),
  text('ntn', 'NTN', { type: 'ntn', section: 'Account', max: 30 }),
  text('cnic', 'CNIC', { type: 'cnic', section: 'Account', max: 30 }),
  text('first_name', 'First name', { required: true, max: 120, section: 'Personal details' }),
  text('last_name', 'Last name', { max: 120, section: 'Personal details' }),
  text('father_name', "Father's name", { max: 160, section: 'Personal details' }),
  text('mobile', 'Mobile number', { type: 'phone', required: true, max: 40, section: 'Contact' }),
  text('mobile2', 'Second mobile number', { type: 'phone', max: 40, section: 'Contact' }),
  text('email', 'Email', { type: 'email', max: 200, section: 'Contact' }),
  text('telephone', 'Telephone', { type: 'phone', max: 40, section: 'Contact' }),
  {
    name: 'is_cash',
    label: 'Cash',
    type: 'boolean',
    default: false,
    serverDefault: true,
    section: 'Bank',
    help: 'Tick if this customer pays in cash; bank details are not needed.',
  },
  bankSelect('bank_name', 'Bank name', {
    section: 'Bank',
    required: true,
    showWhen: { field: 'is_cash', equals: false },
    help: 'Choose a bank licensed by the State Bank of Pakistan.',
  }),
  text('bank_title', 'Bank title', {
    max: 160,
    section: 'Bank',
    showWhen: { field: 'is_cash', equals: false },
  }),
  text('bank_account_number', 'Bank account number', {
    max: 60,
    section: 'Bank',
    showWhen: { field: 'is_cash', equals: false },
    help: 'Stored as text so leading zeroes and non-numeric identifiers are preserved.',
  }),
  { name: 'sector_id', label: 'Sector', type: 'ref', ref: 'sectors', inline: true, section: 'Location' },
  { name: 'area_id', label: 'Area', type: 'ref', ref: 'areas', inline: true, section: 'Location' },
  { name: 'zone_id', label: 'Zone', type: 'ref', ref: 'zones', inline: true, section: 'Location' },
  { name: 'city_id', label: 'City', type: 'ref', ref: 'cities', inline: true, section: 'Location' },
  { name: 'country_id', label: 'Country', type: 'ref', ref: 'countries', inline: true, section: 'Location' },
  { name: 'address', label: 'Address', type: 'textarea', max: 1000, section: 'Location' },
  { name: 'notes', label: 'Notes', type: 'textarea', max: 2000, section: 'Additional' },
  { name: 'image_path', label: 'Image', type: 'image', section: 'Additional' },
];

const SUPPLIER_FIELDS = [
  { name: 'supplier_group_id', label: 'Supplier group', type: 'ref', ref: 'supplierGroups', inline: true, section: 'Account' },
  text('account_title', 'Account title', { max: 200, section: 'Account' }),
  text('manual_code', 'Manual code', {
    max: 60,
    section: 'Account',
    readOnly: true,
    placeholder: 'Auto-generated',
    help: "Auto-generated 4-digit code shared with the same person's customer and employee records.",
  }),
  text('first_name', 'First name', { required: true, max: 120, section: 'Personal details' }),
  text('last_name', 'Last name', { max: 120, section: 'Personal details' }),
  text('mobile', 'Mobile number', { type: 'phone', required: true, max: 40, section: 'Contact' }),
  text('telephone', 'Telephone', { type: 'phone', max: 40, section: 'Contact' }),
  text('email', 'Email', { type: 'email', max: 200, section: 'Contact' }),
  text('cnic', 'CNIC', { type: 'cnic', max: 30, section: 'Account' }),
  text('ntn', 'NTN', { type: 'ntn', max: 30, section: 'Account' }),
  bankSelect('bank_name', 'Bank name', {
    section: 'Bank',
    help: 'Choose a bank licensed by the State Bank of Pakistan.',
  }),
  text('bank_title', 'Bank title', { max: 160, section: 'Bank' }),
  text('bank_account_number', 'Bank account number', { max: 60, section: 'Bank', help: 'Stored as text so leading zeroes and non-numeric identifiers are preserved.' }),
  { name: 'city_id', label: 'City', type: 'ref', ref: 'cities', inline: true, section: 'Location' },
  { name: 'address', label: 'Address', type: 'textarea', max: 1000, section: 'Location' },
];

const EMPLOYEE_FIELDS = [
  date('registration_date', 'Registration date', { required: true, section: 'Employment' }),
  text('employee_code', 'Employee code', {
    max: 60,
    section: 'Employment',
    readOnly: true,
    placeholder: 'Auto-generated',
    help: "Auto-generated 4-digit code shared with the same person's customer and supplier records.",
  }),
  text('account_title', 'Account title', { max: 200, section: 'Employment' }),
  text('designation', 'Designation', { max: 160, section: 'Employment' }),
  {
    name: 'salary_type',
    label: 'Salary type',
    type: 'select',
    options: ['Monthly', 'Commission', 'Salary + Commission'],
    required: true,
    section: 'Salary',
  },
  {
    name: 'salary_amount',
    label: 'Salary amount',
    type: 'money',
    section: 'Salary',
    permission: 'compensation.read',
    showWhen: { field: 'salary_type', in: ['Monthly', 'Salary + Commission'] },
  },
  {
    name: 'commission_amount',
    label: 'Commission amount',
    type: 'money',
    section: 'Salary',
    permission: 'compensation.read',
    showWhen: { field: 'salary_type', in: ['Commission', 'Salary + Commission'] },
  },
  text('first_name', 'First name', { required: true, max: 120, section: 'Personal & contact' }),
  text('last_name', 'Last name', { max: 120, section: 'Personal & contact' }),
  text('email', 'Email', { type: 'email', max: 200, section: 'Personal & contact' }),
  text('mobile', 'Mobile number', { type: 'phone', max: 40, section: 'Personal & contact' }),
  text('telephone', 'Telephone', { type: 'phone', max: 40, section: 'Personal & contact' }),
  { name: 'address', label: 'Address', type: 'textarea', max: 1000, section: 'Personal & contact' },
  { name: 'city_id', label: 'City', type: 'ref', ref: 'cities', inline: true, section: 'Personal & contact' },
  bankSelect('bank_name', 'Bank name', {
    section: 'Bank',
    help: 'Choose a bank licensed by the State Bank of Pakistan.',
  }),
  text('bank_title', 'Bank title', { max: 160, section: 'Bank' }),
  text('bank_account', 'Bank account', { max: 60, section: 'Bank' }),
  { name: 'image_path', label: 'Image', type: 'image', section: 'Media' },
];

const ITEM_FIELDS = [
  { name: 'category_id', label: 'Category', type: 'ref', ref: 'categories', inline: true, section: 'Item' },
  text('manual_code', 'Manual code (M.CODE)', { max: 60, section: 'Item' }),
  text('title', 'Item title', { required: true, max: 250, section: 'Item' }),
  { name: 'description', label: 'Description', type: 'textarea', max: 2000, section: 'Item' },
  { name: 'measure_id', label: 'Measure', type: 'ref', ref: 'measures', inline: true, section: 'Item' },
  { name: 'brand_id', label: 'Company / brand', type: 'ref', ref: 'brands', inline: true, section: 'Item' },
  text('barcode', 'Barcode', { max: 80, section: 'Item', help: 'Leave blank to generate a barcode automatically.' }),
  {
    name: 'opening_qty',
    label: 'Opening stock',
    type: 'qty',
    section: 'Stock',
    createOnly: true,
    virtual: true,
    help: 'Recorded as an opening stock movement. Later stock changes use stock adjustments or audits.',
  },
  {
    name: 'stock_qty',
    label: 'Total stock',
    type: 'qty',
    section: 'Stock',
    readOnly: true,
    help: 'Stock changes are made through identified movements and stock audits only.',
  },
  { name: 'purchase_price', label: 'Purchase price', type: 'money', section: 'Pricing' },
  { name: 'sale_price', label: 'Sale price', type: 'money', section: 'Pricing' },
  { name: 'purchase_fixed', label: 'Purchase fixed price', type: 'boolean', section: 'Pricing', help: 'Prevents price changes in purchase workflows.' },
  { name: 'sale_fixed', label: 'Sale fixed price', type: 'boolean', section: 'Pricing', help: 'Prevents price changes in sales workflows.' },
  { name: 'sale_discount', label: 'Sale discount (%)', type: 'percent', max: 100, section: 'Pricing' },
  { name: 'min_sale_price', label: 'Minimum sale price', type: 'money', section: 'Pricing' },
  { name: 'min_qty', label: 'Minimum quantity (demand threshold)', type: 'qty', section: 'Stock', help: 'Items at or below this quantity appear on the demand list.' },
  { name: 'comments', label: 'Comments', type: 'textarea', max: 2000, section: 'Attributes' },
  {
    name: 'scan_type',
    label: 'Scan type',
    type: 'select',
    options: ['General', 'Barcode', 'Manual'],
    section: 'Attributes',
  },
  text('custom_1', 'Custom field 1', { max: 160, section: 'Attributes', custom: 1 }),
  text('custom_2', 'Custom field 2', { max: 160, section: 'Attributes', custom: 2 }),
  text('custom_3', 'Custom field 3', { max: 160, section: 'Attributes', custom: 3 }),
  { name: 'image_path', label: 'Image', type: 'image', section: 'Media' },
];

const ACCOUNT_FIELDS = [
  text('code', 'Account code', { max: 40, section: 'Account' }),
  text('title', 'Account name', { required: true, max: 200, section: 'Account' }),
  {
    name: 'classification',
    label: 'Classification',
    type: 'select',
    options: ['Asset', 'Liability', 'Equity', 'Income', 'Expense', 'Shareholder'],
    required: true,
    section: 'Account',
  },
  { name: 'parent_id', label: 'Parent account', type: 'ref', ref: 'accounts', section: 'Account' },
  { name: 'opening_balance', label: 'Opening balance', type: 'money', section: 'Balance' },
  { name: 'is_expense', label: 'Expense account', type: 'boolean', section: 'Classification' },
  { name: 'is_shareholder', label: 'Shareholder account', type: 'boolean', section: 'Classification' },
];

function resource(def) {
  return {
    permission: { read: 'masters.read', write: 'masters.write' },
    archiveColumn: 'active',
    defaultSort: 'id',
    defaultDir: 'desc',
    pageSize: 20,
    ...def,
  };
}

export const RESOURCES = {
  customers: resource({
    key: 'customers',
    title: 'Customers',
    singular: 'Customer',
    table: 'customers',
    description: 'Customer master, reports and bulk location maintenance.',
    fields: CUSTOMER_FIELDS,
    listColumns: ['display_name', 'manual_code', 'mobile', 'city_id', 'category_id', 'customer_group_id', 'registration_date'],
    searchFields: ['first_name', 'last_name', 'account_title', 'manual_code', 'mobile', 'mobile2', 'cnic', 'email', 'bank_name'],
    dateField: 'registration_date',
    sortable: ['id', 'registration_date', 'first_name', 'last_name', 'account_title', 'manual_code', 'mobile', 'created_at'],
    filters: [
      { param: 'customer_group_id', column: 'customer_group_id', type: 'ref', ref: 'customerGroups', label: 'Customer group' },
      { param: 'city_id', column: 'city_id', type: 'ref', ref: 'cities', label: 'City' },
      { param: 'category_id', column: 'category_id', type: 'ref', ref: 'categories', label: 'Category' },
      { param: 'area_id', column: 'area_id', type: 'ref', ref: 'areas', label: 'Area' },
      { param: 'sector_id', column: 'sector_id', type: 'ref', ref: 'sectors', label: 'Sector' },
      { param: 'manual_code', column: 'manual_code', type: 'text', label: 'M. code' },
      { param: 'cnic', column: 'cnic', type: 'text', label: 'CNIC' },
      { param: 'account_title', column: 'account_title', type: 'text', label: 'Customer name' },
    ],
    unique: [{ field: 'manual_code', label: 'Customer manual code' }],
  }),

  suppliers: resource({
    key: 'suppliers',
    title: 'Suppliers',
    singular: 'Supplier',
    table: 'suppliers',
    description: 'Supplier master and supplier reports.',
    fields: SUPPLIER_FIELDS,
    listColumns: ['display_name', 'manual_code', 'mobile', 'city_id', 'supplier_group_id', 'bank_name', 'email'],
    searchFields: ['first_name', 'last_name', 'account_title', 'manual_code', 'mobile', 'email', 'cnic', 'bank_name', 'bank_account_number'],
    sortable: ['id', 'first_name', 'last_name', 'account_title', 'manual_code', 'mobile', 'email', 'created_at'],
    filters: [
      { param: 'supplier_group_id', column: 'supplier_group_id', type: 'ref', ref: 'supplierGroups', label: 'Supplier group' },
      { param: 'city_id', column: 'city_id', type: 'ref', ref: 'cities', label: 'City' },
      { param: 'manual_code', column: 'manual_code', type: 'text', label: 'M. code' },
      { param: 'cnic', column: 'cnic', type: 'text', label: 'CNIC' },
      { param: 'mobile', column: 'mobile', type: 'text', label: 'Supplier mobile' },
      { param: 'email', column: 'email', type: 'text', label: 'Email' },
    ],
    unique: [{ field: 'manual_code', label: 'Supplier manual code' }],
  }),

  employees: resource({
    key: 'employees',
    title: 'Employees',
    singular: 'Employee',
    table: 'employees',
    description: 'Employee management including salary and bank details.',
    fields: EMPLOYEE_FIELDS,
    listColumns: ['display_name', 'employee_code', 'designation', 'city_id', 'salary_type', 'salary_amount'],
    searchFields: ['first_name', 'last_name', 'account_title', 'employee_code', 'designation', 'email', 'mobile'],
    dateField: 'registration_date',
    sortable: ['id', 'employee_code', 'first_name', 'last_name', 'designation', 'created_at'],
    filters: [
      { param: 'city_id', column: 'city_id', type: 'ref', ref: 'cities', label: 'City' },
      { param: 'salary_type', column: 'salary_type', type: 'select', options: ['Monthly', 'Commission', 'Salary + Commission'], label: 'Salary type' },
    ],
    unique: [{ field: 'employee_code', label: 'Employee code' }],
  }),

  banks: resource({
    key: 'banks',
    title: 'Banks',
    singular: 'Bank',
    table: 'banks',
    description: 'Bank master with merchant/non-merchant classification.',
    fields: [
      bankSelect('name', 'Bank name', {
        required: true,
        section: 'Bank',
        help: 'Choose a bank licensed by the State Bank of Pakistan.',
      }),
      {
        name: 'type',
        label: 'Bank type',
        type: 'select',
        options: ['Non Merchant', 'Merchant'],
        required: true,
        section: 'Bank',
      },
      { name: 'charges_rate', label: 'Charges / rate (%)', type: 'percent', max: 100, section: 'Bank' },
      { name: 'description', label: 'Description', type: 'textarea', max: 1000, section: 'Bank' },
    ],
    listColumns: ['name', 'type', 'charges_rate', 'description'],
    searchFields: ['name', 'description'],
    sortable: ['id', 'name', 'type', 'created_at'],
    uniqueComposite: [{ fields: ['name', 'type'], label: 'Bank name and type', normalize: [['name', 'lower']] }],
  }),

  categories: resource({
    key: 'categories',
    title: 'Categories',
    singular: 'Category',
    table: 'categories',
    description: 'Item categories with optional code and icon.',
    fields: [
      text('title', 'Category title', { required: true, max: 160, section: 'Category' }),
      text('code', 'Category code', { max: 40, section: 'Category' }),
      { name: 'icon_path', label: 'Icon', type: 'image', section: 'Category' },
    ],
    listColumns: ['title', 'code', 'icon_path'],
    searchFields: ['title', 'code'],
    sortable: ['id', 'title', 'code', 'created_at'],
  }),

  measures: resource({
    key: 'measures',
    title: 'Measures',
    singular: 'Measure',
    table: 'measures',
    description: 'Units of measure used by items.',
    fields: [
      text('title', 'Measure title', { required: true, max: 80, section: 'Measure' }),
      text('abbreviation', 'Abbreviation', { max: 20, section: 'Measure' }),
    ],
    listColumns: ['title', 'abbreviation'],
    searchFields: ['title', 'abbreviation'],
    sortable: ['id', 'title', 'created_at'],
    unique: [{ field: 'title', label: 'Measure title' }],
  }),

  brands: resource({
    key: 'brands',
    title: 'Brands',
    singular: 'Brand',
    table: 'brands',
    description: 'Company / brand values available to items.',
    fields: [text('title', 'Brand / company title', { required: true, max: 160, section: 'Brand' })],
    listColumns: ['title'],
    searchFields: ['title'],
    sortable: ['id', 'title', 'created_at'],
    unique: [{ field: 'title', label: 'Brand title' }],
  }),

  items: resource({
    key: 'items',
    title: 'Items',
    singular: 'Item',
    table: 'items',
    description: 'Item master, pricing, stock thresholds and demand list.',
    fields: ITEM_FIELDS,
    listColumns: ['title', 'manual_code', 'barcode', 'category_id', 'brand_id', 'stock_qty', 'sale_price', 'min_qty'],
    searchFields: ['title', 'manual_code', 'barcode', 'description', 'custom_1', 'custom_2', 'custom_3'],
    sortable: ['id', 'title', 'manual_code', 'barcode', 'stock_qty', 'sale_price', 'purchase_price', 'created_at'],
    filters: [
      { param: 'category_id', column: 'category_id', type: 'ref', ref: 'categories', label: 'Category' },
      { param: 'brand_id', column: 'brand_id', type: 'ref', ref: 'brands', label: 'Company / brand' },
      { param: 'measure_id', column: 'measure_id', type: 'ref', ref: 'measures', label: 'Measure' },
      { param: 'barcode', column: 'barcode', type: 'text', label: 'Barcode' },
      { param: 'manual_code', column: 'manual_code', type: 'text', label: 'Article / M. code' },
      { param: 'custom_1', column: 'custom_1', type: 'text', label: 'Custom 1' },
      { param: 'custom_2', column: 'custom_2', type: 'text', label: 'Custom 2' },
      { param: 'custom_3', column: 'custom_3', type: 'text', label: 'Custom 3' },
      { param: 'hide_zero', column: 'stock_qty', type: 'hideZero', label: 'Hide zero-stock items' },
    ],
    unique: [
      { field: 'manual_code', label: 'Item manual code' },
      { field: 'barcode', label: 'Item barcode' },
    ],
  }),

  accounts: resource({
    key: 'accounts',
    title: 'Chart of Accounts',
    singular: 'Account',
    table: 'accounts',
    description: 'Account hierarchy, classifications and balance movements.',
    permission: { read: 'accounts.read', write: 'accounts.write' },
    fields: ACCOUNT_FIELDS,
    listColumns: ['code', 'title', 'parent_id', 'classification', 'opening_balance', 'is_expense', 'is_shareholder'],
    searchFields: ['code', 'title'],
    sortable: ['id', 'code', 'title', 'classification', 'created_at'],
    filters: [
      { param: 'classification', column: 'classification', type: 'select', options: ['Asset', 'Liability', 'Equity', 'Income', 'Expense', 'Shareholder'], label: 'Classification' },
    ],
    unique: [{ field: 'code', label: 'Account code' }],
  }),

  expenseAccounts: resource({
    key: 'expenseAccounts',
    title: 'Expense Accounts',
    singular: 'Expense account',
    table: 'accounts',
    description: 'Expense-classified accounts.',
    permission: { read: 'accounts.read', write: 'accounts.write' },
    baseFilter: 't.is_expense = 1',
    force: { is_expense: 1 },
    fields: ACCOUNT_FIELDS,
    listColumns: ['code', 'title', 'classification', 'opening_balance'],
    searchFields: ['code', 'title'],
    sortable: ['id', 'code', 'title', 'created_at'],
    unique: [{ field: 'code', label: 'Account code' }],
  }),

  shareholderAccounts: resource({
    key: 'shareholderAccounts',
    title: 'Shareholders Accounts',
    singular: 'Shareholder account',
    table: 'accounts',
    description: 'Shareholder-classified accounts.',
    permission: { read: 'accounts.read', write: 'accounts.write' },
    baseFilter: 't.is_shareholder = 1',
    force: { is_shareholder: 1 },
    fields: ACCOUNT_FIELDS,
    listColumns: ['code', 'title', 'classification', 'opening_balance'],
    searchFields: ['code', 'title'],
    sortable: ['id', 'code', 'title', 'created_at'],
    unique: [{ field: 'code', label: 'Account code' }],
  }),

  customerGroups: resource({
    key: 'customerGroups',
    title: 'Customer Groups',
    singular: 'Customer group',
    table: 'customer_groups',
    description: 'Reusable customer group values.',
    fields: [text('title', 'Group title', { required: true, max: 120, section: 'Group' })],
    listColumns: ['title'],
    searchFields: ['title'],
    sortable: ['id', 'title', 'created_at'],
    unique: [{ field: 'title', label: 'Customer group' }],
  }),

  supplierGroups: resource({
    key: 'supplierGroups',
    title: 'Supplier Groups',
    singular: 'Supplier group',
    table: 'supplier_groups',
    description: 'Reusable supplier group values.',
    fields: [text('title', 'Group title', { required: true, max: 120, section: 'Group' })],
    listColumns: ['title'],
    searchFields: ['title'],
    sortable: ['id', 'title', 'created_at'],
    unique: [{ field: 'title', label: 'Supplier group' }],
  }),

  sectors: locationResource('sectors', 'Sectors', 'sector'),
  areas: locationResource('areas', 'Areas', 'area'),
  zones: locationResource('zones', 'Zones', 'zone'),
  cities: locationResource('cities', 'Cities', 'city'),
  countries: locationResource('countries', 'Countries', 'country'),

  shortcutLinks: resource({
    key: 'shortcutLinks',
    title: 'Shortcut Links',
    singular: 'Shortcut',
    table: 'shortcut_links',
    description: 'Quick links displayed in the application navigation.',
    permission: { read: 'masters.read', write: 'shortcuts.write' },
    fields: [
      text('label', 'Label', { required: true, max: 80, section: 'Shortcut' }),
      text('route', 'Destination route', { required: true, max: 250, section: 'Shortcut', help: 'For example /customers, /reports/demand, /stock-audits or /accounts.' }),
      { name: 'sort_order', label: 'Sort order', type: 'number', min: 0, max: 9999, section: 'Shortcut' },
      { name: 'active', label: 'Active', type: 'boolean', default: true, section: 'Shortcut' },
    ],
    listColumns: ['label', 'route', 'sort_order', 'active'],
    searchFields: ['label', 'route'],
    sortable: ['id', 'label', 'sort_order', 'created_at'],
    archiveColumn: 'active',
  }),
};

function locationResource(key, title, kind) {
  return resource({
    key,
    title,
    singular: title.slice(0, -1),
    table: 'locations',
    baseFilter: `t.kind = '${kind}'`,
    force: { kind },
    description: `Reusable ${kind} values.`,
    fields: [text('title', `${title.slice(0, -1)} title`, { required: true, max: 120, section: 'Location' })],
    listColumns: ['title'],
    searchFields: ['title'],
    sortable: ['id', 'title', 'created_at'],
    unique: [{ field: 'title', label: `${kind} title` }],
  });
}

export function getResource(key) {
  return RESOURCES[key] || null;
}

export function refDefinition(name) {
  return REFS[name] || null;
}

export function isLocationRef(name) {
  return ['sectors', 'areas', 'zones', 'cities', 'countries'].includes(name);
}

/** Field visibility based on business permissions (e.g. compensation). */
export function visibleFields(resource, user, hasPermission) {
  return resource.fields.filter(
    (f) => !f.permission || hasPermission(user, f.permission),
  );
}

/** Fields accepted from an API payload. */
export function writableFields(resource) {
  return resource.fields.filter((f) => !f.readOnly);
}
