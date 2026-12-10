import { Hono } from 'hono';
import type { AppContextEnv } from '../../types';
import { requireAdmin, requireStaff } from '../../lib/auth';
import { registerOverviewRoutes } from './overviewRoutes';
import { registerConfigRoutes } from './configRoutes';
import { registerManagersRoutes } from './managersRoutes';

export const adminRoutes = new Hono<AppContextEnv>();

// Các route chỉ dành riêng cho Admin
adminRoutes.use('/overview', requireAdmin);
adminRoutes.use('/managers', requireAdmin);
adminRoutes.use('/managers/*', requireAdmin);
adminRoutes.use('/support-contact', requireAdmin);

// Các route cấu hình bài đăng dùng chung cho Admin và Manager
adminRoutes.use('/listing-types', requireStaff);
adminRoutes.use('/listing-types/*', requireStaff);
adminRoutes.use('/categories', requireStaff);
adminRoutes.use('/categories/*', requireStaff);
adminRoutes.use('/item-conditions', requireStaff);
adminRoutes.use('/item-conditions/*', requireStaff);
adminRoutes.use('/pickup-areas', requireStaff);
adminRoutes.use('/pickup-areas/*', requireStaff);

registerOverviewRoutes(adminRoutes);
registerConfigRoutes(adminRoutes);
registerManagersRoutes(adminRoutes);
