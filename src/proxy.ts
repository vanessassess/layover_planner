import type { NextRequest } from 'next/server';
import { adminEnabled, isAdmin, unauthorized } from '@/lib/admin/auth';

/** asks for the admin password before /admin and /api/admin. The page and the export route check it again. */
export function proxy(req: NextRequest) {
  if (!adminEnabled()) return new Response('Not found', { status: 404 });
  if (!isAdmin(req.headers.get('authorization'))) return unauthorized();
}

export const config = { matcher: ['/admin/:path*', '/api/admin/:path*'] };
