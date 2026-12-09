import { NextRequest } from 'next/server';
import { isAdmin, unauthorized } from '@/lib/admin/auth';
import { toCsv } from '@/lib/admin/insights';
import { load } from '@/lib/admin/load';
import { dbConfigured } from '@/lib/db';

/** GET /api/admin/export?table=feedback|plans|events: the raw rows as CSV, for a spreadsheet. Admin only. */
export async function GET(req: NextRequest) {
  if (!isAdmin(req.headers.get('authorization'))) return unauthorized(); // the proxy checks too; never rely on it alone
  const table = req.nextUrl.searchParams.get('table');
  if (table !== 'feedback' && table !== 'plans' && table !== 'events') return Response.json({ error: 'table must be feedback, plans or events' }, { status: 400 });
  if (!dbConfigured()) return Response.json({ error: 'database not configured' }, { status: 503 });

  const r = await load();
  const csv =
    table === 'feedback'
      ? toCsv(r.feedback.map((f) => ({ ...f, email: f.contactOk ? f.email : null })),
        ['id', 'createdAt', 'planId', 'confidence', 'times', 'stepsOff', 'followedPlan', 'pmf', 'improve', 'contactOk', 'email', 'context'])
      : table === 'plans'
        ? toCsv(r.plans, ['id', 'createdAt', 'mode', 'verdict', 'itemIds', 'rankerVersion', 'inputs'])
        : toCsv(r.events.map((e) => ({ ...e, itemName: e.itemId ? r.names[e.itemId] ?? null : null })), ['createdAt', 'planId', 'type', 'itemId', 'itemName', 'payload']);
  const day = new Date().toISOString().slice(0, 10);
  return new Response('﻿' + csv, { // the BOM makes Excel read the file as UTF-8
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="gateaway-${table}-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
