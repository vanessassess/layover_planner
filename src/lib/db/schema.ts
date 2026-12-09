import { boolean, index, integer, jsonb, pgTable, real, serial, text, timestamp } from 'drizzle-orm/pg-core';

/** Editable catalog: activities in town plus airside workspaces and food. `data` holds the display fields. */
export const catalogItems = pgTable('catalog_items', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['activity', 'space', 'food'] }).notNull(),
  hub: text('hub').notNull().default('AMS'),
  data: jsonb('data').notNull(),
  /** sentence embedding of name + kind + about + tags, from scripts/embed.ts */
  embedding: real('embedding').array(),
  embeddingModel: text('embedding_model'),
  active: boolean('active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One generated plan. Anonymous: the plan id (GA-XXXXXX) is the only handle, also used as affiliate sub_id. */
export const plans = pgTable(
  'plans',
  {
    id: text('id').primaryKey(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    hub: text('hub').notNull().default('AMS'),
    mode: text('mode', { enum: ['stay', 'explore'] }).notNull(),
    arrivalFlight: text('arrival_flight'),
    departureFlight: text('departure_flight'),
    travelDate: text('travel_date'),
    /** everything the user entered (no names, passport country only as needed-visa flag) */
    inputs: jsonb('inputs').notNull(),
    verdict: text('verdict'),
    cityMinutes: integer('city_minutes'),
    itemIds: text('item_ids').array(),
    /** which ranker produced the order, so feedback can be compared per version */
    rankerVersion: text('ranker_version'),
  },
  (t) => [index('plans_created_idx').on(t.createdAt)],
);

/** What happened during the layover: extended a stop, skipped one, missed a train, clicked a booking link ... */
export const planEvents = pgTable(
  'plan_events',
  {
    id: serial('id').primaryKey(),
    planId: text('plan_id').notNull().references(() => plans.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    type: text('type', { enum: ['extend', 'skip', 'swap', 'missed_ride', 'booking_click', 'flight_change', 'arrived_gate', 'pass_redeemed'] }).notNull(),
    itemId: text('item_id'),
    payload: jsonb('payload'),
  },
  (t) => [index('plan_events_plan_idx').on(t.planId)],
);

/** The post-layover form, same fields as the prototype's CSV export. */
export const feedback = pgTable('feedback', {
  id: serial('id').primaryKey(),
  planId: text('plan_id').references(() => plans.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  confidence: text('confidence'),
  times: text('times'),
  stepsOff: text('steps_off').array(),
  followedPlan: text('followed_plan'),
  pmf: text('pmf'),
  improve: text('improve'),
  contactOk: boolean('contact_ok').notNull().default(false),
  /** only stored with explicit consent; deleted after the retention period (see scripts/retention.ts) */
  email: text('email'),
  context: jsonb('context'),
});

/** Learned per-item adjustments, recomputed from events + feedback by /api/cron/learn. */
export const itemStats = pgTable('item_stats', {
  itemId: text('item_id').primaryKey(),
  shown: integer('shown').notNull().default(0),
  skipped: integer('skipped').notNull().default(0),
  extended: integer('extended').notNull().default(0),
  booked: integer('booked').notNull().default(0),
  /** ranking bonus in [-1, 1] */
  bonus: real('bonus').notNull().default(0),
  /** median observed minutes minus planned minutes, to correct the time estimate */
  needDelta: real('need_delta').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
