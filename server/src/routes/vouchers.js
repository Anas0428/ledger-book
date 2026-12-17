import express from 'express';
import {
  listVouchers,
  getVoucher,
  createVoucher,
  updateVoucher,
  nextVoucherNo,
} from '../services/voucherService.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    res.json(await listVouchers(req.query, req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/next-number', async (req, res, next) => {
  try {
    res.json({ voucher_no: await nextVoucherNo() });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    res.status(201).json(await createVoucher(req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    res.json(await getVoucher(req.params.id, req.user));
  } catch (error) {
    next(error);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    res.json(await updateVoucher(req.params.id, req.body || {}, req.user));
  } catch (error) {
    next(error);
  }
});

export default router;
