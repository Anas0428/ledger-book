import express from 'express';
import {
  listTrades,
  getTrade,
  createTrade,
  updateTrade,
  cancelTrade,
  previewTradePdf,
} from '../services/tradeService.js';
import {
  saveSlip,
  getSlipMetadata,
  getSlipPdf,
  previewSlipPdf,
  recordSlipShare,
} from '../services/slipService.js';
import { resolveLanguage } from '../i18n/index.js';

function setPdfHeaders(res, filename, disposition = 'attachment') {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
}

export function buildTradeRouter(docType) {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      res.json(await listTrades(docType, req.query, req.user));
    } catch (error) {
      next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      res.status(201).json(await createTrade(docType, req.body || {}, req.user, resolveLanguage(req)));
    } catch (error) {
      next(error);
    }
  });

  router.post('/preview', async (req, res, next) => {
    try {
      const { buffer, filename } = await previewTradePdf(docType, req.body || {}, req.user, resolveLanguage(req));
      setPdfHeaders(res, filename, 'inline');
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      res.json(await getTrade(docType, req.params.id, req.user));
    } catch (error) {
      next(error);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      res.json(await updateTrade(docType, req.params.id, req.body || {}, req.user, resolveLanguage(req)));
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/cancel', async (req, res, next) => {
    try {
      res.json(await cancelTrade(docType, req.params.id, req.body || {}, req.user));
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/slip', async (req, res, next) => {
    try {
      res.json(await getSlipMetadata(docType, req.params.id, req.user));
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/slip/regenerate', async (req, res, next) => {
    try {
      res.json(await saveSlip(docType, req.params.id, req.user, { regenerate: true, reason: req.body?.reason, lang: resolveLanguage(req) }));
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/slip/preview', async (req, res, next) => {
    try {
      const { buffer, filename } = await previewSlipPdf(docType, req.params.id, req.user, resolveLanguage(req));
      setPdfHeaders(res, filename, 'inline');
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/slip/download', async (req, res, next) => {
    try {
      const method = String(req.query.method || 'download').slice(0, 40);
      const { buffer, filename } = await getSlipPdf(docType, req.params.id, req.user, {
        recordExport: true,
        method,
        lang: resolveLanguage(req),
      });
      setPdfHeaders(res, filename, 'attachment');
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/slip/share', async (req, res, next) => {
    try {
      res.json(await recordSlipShare(docType, req.params.id, req.user, req.body || {}));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
