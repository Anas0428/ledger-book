import express from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { upload, safeUploadName, storeUpload, readUpload } from '../middleware/upload.js';
import { notFound } from '../core/errors.js';

const router = express.Router();

router.post('/upload', requirePermission('masters.write'), upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'Select an image to upload.' });
      return;
    }
    const name = await storeUpload(req.file);
    res.status(201).json({ path: name, size: req.file.size });
  } catch (error) {
    next(error);
  }
});

router.get('/uploads/:file', requireAuth, async (req, res, next) => {
  try {
    const name = safeUploadName(req.params.file);
    if (!name) throw notFound('File not found');
    const file = await readUpload(name);
    if (!file) throw notFound('File not found');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.type(file.content_type);
    res.send(file.data);
  } catch (error) {
    next(error);
  }
});

export default router;
