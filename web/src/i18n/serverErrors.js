// Generated matcher for server error and validation messages.
import { translateMeta } from './meta.js';

const MATCHERS = [
  {
    "key": "e68",
    "placeholders": [],
    "regex": "^Sales and purchase entries must be reversed by cancelling the transaction so both sides stay balanced\\.$"
  },
  {
    "key": "e23",
    "placeholders": [],
    "regex": "^A reversal entry cannot be reversed again\\. Post an adjustment movement instead\\.$"
  },
  {
    "key": "e86",
    "placeholders": [],
    "regex": "^The database is waking up\\. This can take a few seconds on the first load\\.$"
  },
  {
    "key": "e60",
    "placeholders": [],
    "regex": "^No saved slip PDF exists for this transaction\\. Generate the slip first\\.$"
  },
  {
    "key": "e63",
    "placeholders": [],
    "regex": "^Only an administrator or manager may override the minimum sale price\\.$"
  },
  {
    "key": "e62",
    "placeholders": [],
    "regex": "^Only an administrator may permit duplicate expense account mappings\\.$"
  },
  {
    "key": "e88",
    "placeholders": [],
    "regex": "^The record references data that does not exist or is incomplete\\.$"
  },
  {
    "key": "e91",
    "placeholders": [],
    "regex": "^This account is archived\\. Restore it before posting movements\\.$"
  },
  {
    "key": "e125",
    "placeholders": [],
    "regex": "^You do not have permission to manage expense account mappings\\.$"
  },
  {
    "key": "e36",
    "placeholders": [],
    "regex": "^Backup restored\\. All sessions were signed out; sign in again\\.$"
  },
  {
    "key": "e100",
    "placeholders": [],
    "regex": "^Too many failed sign-in attempts\\. Try again in a few minutes\\.$"
  },
  {
    "key": "e80",
    "placeholders": [],
    "regex": "^Select filters or explicitly confirm updating all customers\\.$"
  },
  {
    "key": "e94",
    "placeholders": [],
    "regex": "^This expense type is already mapped to the selected account\\.$"
  },
  {
    "key": "e133",
    "placeholders": [],
    "regex": "^You do not have permission to view expense account mappings\\.$"
  },
  {
    "key": "e137",
    "placeholders": [],
    "regex": "^You do not have permission to view the Chart of Accounts\\.$"
  },
  {
    "key": "e105",
    "placeholders": [],
    "regex": "^Unsupported image type\\. Use PNG, JPEG, WEBP, GIF or ICO\\.$"
  },
  {
    "key": "e119",
    "placeholders": [],
    "regex": "^You do not have permission to export the General Ledger\\.$"
  },
  {
    "key": "e39",
    "placeholders": [],
    "regex": "^Confirmation is required before applying a bulk update\\.$"
  },
  {
    "key": "e38",
    "placeholders": [],
    "regex": "^Choose a password different from the current password\\.$"
  },
  {
    "key": "e96",
    "placeholders": [],
    "regex": "^This parent would create a circular account hierarchy\\.$"
  },
  {
    "key": "e138",
    "placeholders": [],
    "regex": "^You do not have permission to view the General Ledger\\.$"
  },
  {
    "key": "e99",
    "placeholders": [],
    "regex": "^This reference list does not support inline creation\\.$"
  },
  {
    "key": "e122",
    "placeholders": [],
    "regex": "^You do not have permission to look up person records\\.$"
  },
  {
    "key": "e118",
    "placeholders": [],
    "regex": "^You do not have permission to export or share slips\\.$"
  },
  {
    "key": "e120",
    "placeholders": [],
    "regex": "^You do not have permission to finalize stock audits\\.$"
  },
  {
    "key": "e92",
    "placeholders": [],
    "regex": "^This account is archived\\. Select an active account\\.$"
  },
  {
    "key": "e67",
    "placeholders": [],
    "regex": "^Sale price cannot be below the minimum sale price\\.$"
  },
  {
    "key": "e25",
    "placeholders": [],
    "regex": "^A voucher with this serial number already exists\\.$"
  },
  {
    "key": "e129",
    "placeholders": [],
    "regex": "^You do not have permission to start stock audits\\.$"
  },
  {
    "key": "e61",
    "placeholders": [],
    "regex": "^No slip has been generated for this transaction\\.$"
  },
  {
    "key": "e89",
    "placeholders": [],
    "regex": "^The selected file is larger than the 5 MB limit\\.$"
  },
  {
    "key": "e123",
    "placeholders": [],
    "regex": "^You do not have permission to maintain accounts\\.$"
  },
  {
    "key": "e124",
    "placeholders": [],
    "regex": "^You do not have permission to maintain vouchers\\.$"
  },
  {
    "key": "e136",
    "placeholders": [],
    "regex": "^You do not have permission to view stock audits\\.$"
  },
  {
    "key": "e21",
    "placeholders": [],
    "regex": "^A reason is required to reverse a ledger entry\\.$"
  },
  {
    "key": "e31",
    "placeholders": [],
    "regex": "^An unexpected error occurred\\. Please try again\\.$"
  },
  {
    "key": "e32",
    "placeholders": [],
    "regex": "^Another backup or restore operation is running\\.$"
  },
  {
    "key": "e33",
    "placeholders": [],
    "regex": "^At least one active administrator must remain\\.$"
  },
  {
    "key": "e121",
    "placeholders": [],
    "regex": "^You do not have permission to generate slips\\.$"
  },
  {
    "key": "e20",
    "placeholders": [],
    "regex": "^A reason is required for a stock adjustment\\.$"
  },
  {
    "key": "e84",
    "placeholders": [],
    "regex": "^The backup does not contain a GTEX database\\.$"
  },
  {
    "key": "e95",
    "placeholders": [],
    "regex": "^This ledger entry has already been reversed\\.$"
  },
  {
    "key": "e132",
    "placeholders": [],
    "regex": "^You do not have permission to view accounts\\.$"
  },
  {
    "key": "e139",
    "placeholders": [],
    "regex": "^You do not have permission to view vouchers\\.$"
  },
  {
    "key": "e85",
    "placeholders": [],
    "regex": "^The backup file is not a valid GTEX backup\\.$"
  },
  {
    "key": "e114",
    "placeholders": [],
    "regex": "^You do not have permission to adjust stock\\.$"
  },
  {
    "key": "e127",
    "placeholders": [],
    "regex": "^You do not have permission to search items\\.$"
  },
  {
    "key": "e22",
    "placeholders": [],
    "regex": "^A record with these values already exists\\.$"
  },
  {
    "key": "e59",
    "placeholders": [],
    "regex": "^No customers matched the selected filters\\.$"
  },
  {
    "key": "e66",
    "placeholders": [],
    "regex": "^Please correct the highlighted line items\\.$"
  },
  {
    "key": "e64",
    "placeholders": [],
    "regex": "^Only general vouchers can be edited here\\.$"
  },
  {
    "key": "e107",
    "placeholders": [],
    "regex": "^Username contains unsupported characters\\.$"
  },
  {
    "key": "e134",
    "placeholders": [],
    "regex": "^You do not have permission to view items\\.$"
  },
  {
    "key": "e135",
    "placeholders": [],
    "regex": "^You do not have permission to view slips\\.$"
  },
  {
    "key": "e142",
    "placeholders": [],
    "regex": "^The image is larger than the 5 MB limit\\.$"
  },
  {
    "key": "e74",
    "placeholders": [],
    "regex": "^Select a valid party before previewing\\.$"
  },
  {
    "key": "e77",
    "placeholders": [],
    "regex": "^Select at least one customer to export\\.$"
  },
  {
    "key": "e112",
    "placeholders": [],
    "regex": "^You cannot deactivate your own account\\.$"
  },
  {
    "key": "e17",
    "placeholders": [],
    "regex": "^A backup operation is already running\\.$"
  },
  {
    "key": "e65",
    "placeholders": [],
    "regex": "^Please correct the highlighted fields\\.$"
  },
  {
    "key": "e83",
    "placeholders": [],
    "regex": "^Stock quantity cannot become negative\\.$"
  },
  {
    "key": "e70",
    "placeholders": [],
    "regex": "^Select a sector and/or area to apply\\.$"
  },
  {
    "key": "e140",
    "placeholders": [],
    "regex": "^Your role does not allow this action\\.$"
  },
  {
    "key": "e29",
    "placeholders": [],
    "regex": "^An account cannot be its own parent\\.$"
  },
  {
    "key": "e40",
    "placeholders": [],
    "regex": "^Counted quantity cannot be negative\\.$"
  },
  {
    "key": "e57",
    "placeholders": [],
    "regex": "^Missing request verification header\\.$"
  },
  {
    "key": "e97",
    "placeholders": [],
    "regex": "^This record type cannot be archived\\.$"
  },
  {
    "key": "e98",
    "placeholders": [],
    "regex": "^This record type cannot be restored\\.$"
  },
  {
    "key": "e19",
    "placeholders": [],
    "regex": "^A finalized audit cannot be edited\\.$"
  },
  {
    "key": "e90",
    "placeholders": [],
    "regex": "^There are no active items to audit\\.$"
  },
  {
    "key": "e18",
    "placeholders": [],
    "regex": "^A cancellation reason is required\\.$"
  },
  {
    "key": "e41",
    "placeholders": [],
    "regex": "^Counted quantity must be a number\\.$"
  },
  {
    "key": "e28",
    "placeholders": [],
    "regex": "^Amount must be a positive number\\.$"
  },
  {
    "key": "e44",
    "placeholders": [],
    "regex": "^Enter a non-zero quantity change\\.$"
  },
  {
    "key": "e49",
    "placeholders": [],
    "regex": "^Expense account mapping not found$"
  },
  {
    "key": "e50",
    "placeholders": [],
    "regex": "^Export format must be csv or pdf\\.$"
  },
  {
    "key": "e69",
    "placeholders": [],
    "regex": "^Select a category for this audit\\.$"
  },
  {
    "key": "e109",
    "placeholders": [],
    "regex": "^Username must be 3–40 characters\\.$"
  },
  {
    "key": "e45",
    "placeholders": [],
    "regex": "^Enter a valid cancellation date\\.$"
  },
  {
    "key": "e93",
    "placeholders": [],
    "regex": "^This audit is already finalized\\.$"
  },
  {
    "key": "e30",
    "placeholders": [],
    "regex": "^An override reason is required\\.$"
  },
  {
    "key": "e47",
    "placeholders": [],
    "regex": "^Enter a valid transaction date\\.$"
  },
  {
    "key": "e87",
    "placeholders": [],
    "regex": "^The new passwords do not match\\.$"
  },
  {
    "key": "e42",
    "placeholders": [],
    "regex": "^Current password is incorrect\\.$"
  },
  {
    "key": "e48",
    "placeholders": [],
    "regex": "^Enter a voucher serial number\\.$"
  },
  {
    "key": "e46",
    "placeholders": [],
    "regex": "^Enter a valid reversal date\\.$"
  },
  {
    "key": "e53",
    "placeholders": [],
    "regex": "^Invalid username or password$"
  },
  {
    "key": "e27",
    "placeholders": [],
    "regex": "^Add at least one line item\\.$"
  },
  {
    "key": "e73",
    "placeholders": [],
    "regex": "^Select a valid backup file\\.$"
  },
  {
    "key": "e108",
    "placeholders": [],
    "regex": "^Username is already in use\\.$"
  },
  {
    "key": "e76",
    "placeholders": [],
    "regex": "^Select an image to upload\\.$"
  },
  {
    "key": "e81",
    "placeholders": [],
    "regex": "^Some settings are invalid\\.$"
  },
  {
    "key": "e104",
    "placeholders": [],
    "regex": "^Unknown slip document type$"
  },
  {
    "key": "e78",
    "placeholders": [],
    "regex": "^Select at least one item\\.$"
  },
  {
    "key": "e58",
    "placeholders": [],
    "regex": "^No counts were supplied\\.$"
  },
  {
    "key": "e56",
    "placeholders": [],
    "regex": "^Malformed request body\\.$"
  },
  {
    "key": "e72",
    "placeholders": [],
    "regex": "^Select a valid account\\.$"
  },
  {
    "key": "e79",
    "placeholders": [],
    "regex": "^Select debit or credit\\.$"
  },
  {
    "key": "e141",
    "placeholders": [],
    "regex": "^Authentication required$"
  },
  {
    "key": "e52",
    "placeholders": [],
    "regex": "^Full name is required\\.$"
  },
  {
    "key": "e55",
    "placeholders": [],
    "regex": "^Ledger entry not found$"
  },
  {
    "key": "e102",
    "placeholders": [],
    "regex": "^Unknown reference list$"
  },
  {
    "key": "e34",
    "placeholders": [],
    "regex": "^Audit event not found$"
  },
  {
    "key": "e35",
    "placeholders": [],
    "regex": "^Backup file not found$"
  },
  {
    "key": "e82",
    "placeholders": [],
    "regex": "^Stock audit not found$"
  },
  {
    "key": "e101",
    "placeholders": [],
    "regex": "^Unknown document type$"
  },
  {
    "key": "e24",
    "placeholders": [],
    "regex": "^A value is required\\.$"
  },
  {
    "key": "e75",
    "placeholders": [],
    "regex": "^Select a valid role\\.$"
  },
  {
    "key": "e43",
    "placeholders": [],
    "regex": "^Endpoint not found$"
  },
  {
    "key": "e110",
    "placeholders": [],
    "regex": "^Value is too long\\.$"
  },
  {
    "key": "e26",
    "placeholders": [],
    "regex": "^Account not found$"
  },
  {
    "key": "e111",
    "placeholders": [],
    "regex": "^Voucher not found$"
  },
  {
    "key": "e103",
    "placeholders": [],
    "regex": "^Unknown resource$"
  },
  {
    "key": "e37",
    "placeholders": [],
    "regex": "^Backup verified$"
  },
  {
    "key": "e51",
    "placeholders": [],
    "regex": "^File not found$"
  },
  {
    "key": "e54",
    "placeholders": [],
    "regex": "^Item not found$"
  },
  {
    "key": "e106",
    "placeholders": [],
    "regex": "^User not found$"
  },
  {
    "key": "e6",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) line\\(s\\) still need a physical count\\. Confirm using system quantities for uncounted items or enter the counts\\.$"
  },
  {
    "key": "e126",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to perform this action \\((.+?)\\)\\.$"
  },
  {
    "key": "e3",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) does not match the configured mobile-number format\\.$"
  },
  {
    "key": "e2",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) does not match the configured CNIC format\\.$"
  },
  {
    "key": "e4",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) does not match the configured NTN format\\.$"
  },
  {
    "key": "e113",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to (.+?) backups\\.$"
  },
  {
    "key": "e115",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to cancel (.+?)s\\.$"
  },
  {
    "key": "e117",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to create (.+?)s\\.$"
  },
  {
    "key": "e14",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) must be one of the configured values\\.$"
  },
  {
    "key": "e116",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to change (.+?)\\.$"
  },
  {
    "key": "e131",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to view (.+?)s\\.$"
  },
  {
    "key": "e1",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) contains an invalid file reference\\.$"
  },
  {
    "key": "e130",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to view (.+?)\\.$"
  },
  {
    "key": "e128",
    "placeholders": [
      "p1"
    ],
    "regex": "^You do not have permission to set (.+?)\\.$"
  },
  {
    "key": "e15",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) must reference an existing value\\.$"
  },
  {
    "key": "e9",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) must be a valid email address\\.$"
  },
  {
    "key": "e10",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) must be a valid number\\.$"
  },
  {
    "key": "e11",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) must be a whole number\\.$"
  },
  {
    "key": "e8",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) must be a valid date\\.$"
  },
  {
    "key": "e71",
    "placeholders": [
      "p1"
    ],
    "regex": "^Select a valid (.+?)\\.$"
  },
  {
    "key": "e5",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) is required\\.$"
  },
  {
    "key": "e16",
    "placeholders": [
      "p1"
    ],
    "regex": "^(.+?) not found$"
  },
  {
    "key": "e7",
    "placeholders": [
      "p1",
      "p2"
    ],
    "regex": "^(.+?) must be (.+?) characters or fewer\\.$"
  },
  {
    "key": "e0",
    "placeholders": [
      "p1",
      "p2"
    ],
    "regex": "^(.+?) (.+?) is already cancelled\\.$"
  },
  {
    "key": "e12",
    "placeholders": [
      "p1",
      "p2"
    ],
    "regex": "^(.+?) must be at least (.+?)\\.$"
  },
  {
    "key": "e13",
    "placeholders": [
      "p1",
      "p2"
    ],
    "regex": "^(.+?) must be at most (.+?)\\.$"
  }
].map((item) => ({
  ...item,
  pattern: new RegExp(item.regex, 's'),
}));

export function translateServerMessage(message, t, mt = (text) => translateMeta(t, text)) {
  if (!message || typeof message !== 'string') return message;
  // Already translated Urdu (or custom) message: leave untouched.
  const exactKey = '__exact__' + message;
  for (const matcher of MATCHERS) {
    const match = matcher.pattern.exec(message);
    if (!match) continue;
    const values = {};
    matcher.placeholders.forEach((name, index) => {
      const raw = match[index + 1];
      if (Number.isFinite(Number(raw)) && /^[0-9.-]+$/.test(raw)) {
        values[name] = raw;
        return;
      }
      const direct = mt(raw);
      if (direct !== raw) {
        values[name] = direct;
        return;
      }
      values[name] = mt(raw.charAt(0).toUpperCase() + raw.slice(1));
    });
    return t('serverErrors.' + matcher.key, values);
  }
  return message;
}

export function translateServerFields(fields, t, mt) {
  if (!fields || typeof fields !== 'object') return fields;
  const next = {};
  for (const [name, message] of Object.entries(fields)) {
    next[name] = translateServerMessage(message, t, mt);
  }
  return next;
}
