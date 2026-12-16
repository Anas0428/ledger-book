import express from 'express';
import { login, logout, serializeUser, changeOwnPassword } from '../services/authService.js';
import { buildMeta } from '../services/metaService.js';
import { SESSION_COOKIE, SESSION_ABSOLUTE_DAYS } from '../config.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body || {};
    const result = await login(username, password, req);
    res.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
      path: '/',
      maxAge: SESSION_ABSOLUTE_DAYS * 24 * 60 * 60 * 1000,
    });
    res.json({ user: result.user, meta: await buildMeta(result.user) });
  } catch (error) {
    next(error);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    await logout(req.cookies?.[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = serializeUser(req.user);
    res.json({ user, meta: await buildMeta(req.user) });
  } catch (error) {
    next(error);
  }
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { current_password, new_password, confirm_password } = req.body || {};
    const result = await changeOwnPassword(req.user, current_password, new_password, confirm_password);
    res.json(result);
  } catch (error) {
    next(error);
  }
});

export default router;
