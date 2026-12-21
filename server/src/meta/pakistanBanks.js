/**
 * Banks operating in Pakistan, grouped as published by the State Bank of
 * Pakistan (SBP Regulated Institutions directory).
 *
 * Commercial banks cover public-sector, specialized, local private and foreign
 * banks. Islamic banks are listed separately, followed by SBP-licensed
 * microfinance banks and the three licensed digital retail banks.
 *
 * "Meezan Bank" is kept without the "Limited" suffix to match the seeded bank
 * master and the bank's common brand name.
 */
export const PAKISTAN_BANK_GROUPS = [
  {
    label: 'Commercial Banks',
    options: [
      'Allied Bank Limited',
      'Askari Bank Limited',
      'Bank Al-Falah Limited',
      'Bank Al-Habib Limited',
      'Bank Makramah Limited',
      'Bank of China Limited',
      'Citibank N.A.',
      'Deutsche Bank AG',
      'First Women Bank Limited',
      'Habib Bank Limited',
      'Habib Metropolitan Bank Limited',
      'Industrial & Commercial Bank of China',
      'JS Bank Limited',
      'MCB Bank Limited',
      'National Bank of Pakistan',
      'Punjab Kisan Bank Limited',
      'Samba Bank Limited',
      'Sindh Bank Limited',
      'Soneri Bank Limited',
      'Standard Chartered Bank (Pakistan) Limited',
      'The Bank of Khyber',
      'The Bank of Punjab',
      'United Bank Limited',
      'Zarai Taraqiati Bank Limited',
    ],
  },
  {
    label: 'Islamic Banks',
    options: [
      'Al-Baraka Bank (Pakistan) Limited',
      'Bank Islami Pakistan Limited',
      'Dubai Islamic Bank Pakistan Limited',
      'Faysal Bank Limited',
      'MCB Islamic Bank Limited',
      'Meezan Bank',
    ],
  },
  {
    label: 'Microfinance Banks',
    options: [
      'ABHI Microfinance Bank Limited',
      'APNA Microfinance Bank Limited',
      'ASA Microfinance Bank (Pakistan) Limited',
      'Halan Microfinance Bank Limited',
      'HBL Microfinance Bank Limited',
      'Khushhali Microfinance Bank Limited',
      'LOLC Microfinance Bank Limited',
      'Mobilink Microfinance Bank Limited',
      'NRSP Microfinance Bank Limited',
      'Sindh Microfinance Bank Limited',
      'U Microfinance Bank Limited',
    ],
  },
  {
    label: 'Digital Banks',
    options: [
      'Easypaisa Bank Limited',
      'Mashreq Bank Pakistan Limited',
      'Raqami Islamic Digital Bank Limited',
    ],
  },
];

export const PAKISTAN_BANKS = PAKISTAN_BANK_GROUPS.flatMap((group) => group.options);
