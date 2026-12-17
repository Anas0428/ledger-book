import express from 'express';
import {
  listLedger,
  ledgerAccounts,
  exportLedger,
  reverseLedgerEntry,
  listLedgerCustomers,
  exportCustomerLedgers,
} from '../services/ledgerService.js';
import { unprocessable } from '../core/errors.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json(await listLedger(req.query, req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/accounts', async (req, res, next) => {
  try {
    res.json({ rows: await ledgerAccounts(req.user) });
  } catch (error) {
    next(error);
  }
});

router.get('/customers', async (req, res, next) => {
  try {
    res.json(await listLedgerCustomers(req.query, req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/customers/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'pdf').toLowerCase();
    if (!['csv', 'pdf'].includes(format)) throw unprocessable('Export format must be csv or pdf.');
    const { buffer, filename, contentType, count } = await exportCustomerLedgers(req.query, req.user, format);
    res.setHeader('X-Export-Count', String(count));
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.type(contentType);
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

router.get('/export', async (req, res, next) => {
  try {
    const format = String(req.query.format || 'csv').toLowerCase();
    if (!['csv', 'pdf'].includes(format)) throw unprocessable('Export format must be csv or pdf.');
    const { buffer, filename, contentType, count } = await exportLedger(req.query, req.user, format);
    res.setHeader('X-Export-Count', String(count));
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.type(contentType);
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

router.post('/entries/:id/reverse', async (req, res, next) => {
  try {
    res.status(201).json(await reverseLedgerEntry(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
