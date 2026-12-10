import { Hono } from 'hono';
import type { AppContextEnv } from '../../types';
import { requireManager } from '../../lib/auth';
import { registerManagerListingsRoutes } from './managerListingsRoutes';
import { registerManagerReportsRoutes } from './managerReportsRoutes';
import { registerManagerStudentsRoutes } from './managerStudentsRoutes';

export const managerRoutes = new Hono<AppContextEnv>();

managerRoutes.use('*', requireManager);

registerManagerListingsRoutes(managerRoutes);
registerManagerReportsRoutes(managerRoutes);
registerManagerStudentsRoutes(managerRoutes);
