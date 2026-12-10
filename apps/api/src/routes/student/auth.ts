import { Hono } from 'hono';
import type { AppContextEnv } from '../../types';
import { registerSessionRoutes } from './auth/sessionRoutes';
import { registerRegisterRoutes } from './auth/registerRoutes';
import { registerProfileRoutes } from './auth/profileRoutes';
import { registerPasswordResetRoutes } from './auth/passwordResetRoutes';

export const authRoutes = new Hono<AppContextEnv>();

registerSessionRoutes(authRoutes);
registerRegisterRoutes(authRoutes);
registerProfileRoutes(authRoutes);
registerPasswordResetRoutes(authRoutes);
