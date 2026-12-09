import { Router } from 'express';
import { asyncHandler } from '../utils/errors.js';
import {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/notificationService.js';
import { invalidateDashboardStatsCache } from './dashboard.js';

const router = Router();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const notifications = await listNotifications(50);
    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    await markNotificationRead(req.params.id);
    invalidateDashboardStatsCache();
    res.json({ ok: true });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (_req, res) => {
    const updated = await markAllNotificationsRead();
    invalidateDashboardStatsCache();
    res.json({ ok: true, updated });
  })
);

export default router;
