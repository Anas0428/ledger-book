import path from 'node:path';
import express from 'express';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { upload, safeUploadName } from '../middleware/upload.js';
import { UPLOAD_DIR } from '../config.js';
import { notFound } from '../core/errors.js';

const router = express.Router();

router.post('/upload', requirePermission('masters.write'), upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Select an image to upload.' });
    return;
  }
  res.status(201).json({ path: req.file.filename, size: req.file.size });
});

router.get('/uploads/:file', requireAuth, (req, res, next) => {
  try {
    const name = safeUploadName(req.params.file);
    if (!name) throw notFound('File not found');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(path.join(UPLOAD_DIR, name), { dotfiles: 'deny' }, (err) => {
      if (err) next(notFound('File not found'));
    });
  } catch (error) {
    next(error);
  }
});

export default router;
