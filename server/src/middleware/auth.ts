import { NextFunction, Request, Response } from 'express';
import { getSupabaseAdmin, getSupabaseAuthClient } from '../lib/supabaseAdmin.js';

// Standardized 5-tier RBAC roles across database, Express API, and React UI
export type AppRole =
  | 'Super Admin'
  | 'Executive'
  | 'Department Admin'
  | 'Project Manager'
  | 'Project Owner';

// Hydrated caller identity attached to req.user after authentication
export interface AuthenticatedUser {
  id: string;
  email: string;
  role: AppRole;
  fullName: string;
  departmentId: string | null;
  campus: string;
}

// Extend Express Request type globally so route handlers can read req.user safely
declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

// Verifies the Supabase Bearer JWT and resolves the caller's role & department from public.profiles
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Reject requests missing a standard Bearer authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing or invalid Authorization header.' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({ error: 'Empty bearer token.' });
      return;
    }

    // Validate JWT signature and expiry directly against Supabase Auth
    const supabaseAuth = getSupabaseAuthClient();
    const { data: userData, error: userError } = await supabaseAuth.auth.getUser(token);

    if (userError || !userData.user) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }

    // Load authoritative role and department assignment from PostgreSQL profiles table
    const supabaseAdmin = getSupabaseAdmin();
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id, email, full_name, role, department_id, campus')
      .eq('id', userData.user.id)
      .single();

    if (profileError || !profile) {
      res.status(403).json({ error: 'User profile not provisioned.' });
      return;
    }

    // Attach verified identity to req.user for downstream route authorization
    req.user = {
      id: profile.id,
      email: profile.email,
      role: profile.role as AppRole,
      fullName: profile.full_name,
      departmentId: profile.department_id ?? null,
      campus: profile.campus,
    };

    next();
  } catch (err) {
    next(err);
  }
}

// Express middleware factory enforcing that req.user.role belongs to allowedRoles
export function requireRole(allowedRoles: AppRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Forbidden: requires role [${allowedRoles.join(', ')}], current role is '${req.user.role}'.`,
      });
      return;
    }

    next();
  };
}
