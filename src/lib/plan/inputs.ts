import { z } from 'zod';

const INTERESTS = ['museum', 'food', 'cafe', 'shopping', 'sports', 'nature'] as const;

/** What the client sends to create a plan. Times are minutes from midnight of the landing day, Amsterdam time
    (boarding past 1440 = next day), usually prefilled from the flight API. */
export const PlanRequest = z.object({
  mode: z.enum(['stay', 'explore']),
  travelDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  arrivalFlight: z.string().max(10).optional(),
  departureFlight: z.string().max(10).optional(),
  landing: z.number().int().min(0).max(1439),
  boarding: z.number().int().min(1).max(2 * 1440),
  buffer: z.number().int().min(0).max(180).default(45),
  transport: z.enum(['train', 'bus', 'taxi']).default('train'),
  access: z.boolean().default(false),
  bagsCheckedThrough: z.boolean().default(true),
  carry: z.enum(['none', 'small', 'medium', 'large']).default('small'),
  arrivingNonSchengen: z.boolean().default(false),
  visaBlocked: z.boolean().default(false),
  gateWalk: z.number().int().min(0).max(40).optional(),
  interests: z.array(z.enum(INTERESTS)).max(6).default([]),
  stayChips: z.array(z.string().max(20)).max(10).default([]),
  budget: z.enum(['budget', 'mid', 'premium']).default('mid'),
  swaps: z.record(z.string(), z.string()).default({}),
  adj: z.record(z.string(), z.number().int().min(-120).max(240)).default({}),
});
export type PlanRequest = z.infer<typeof PlanRequest>;

export const EventRequest = z.object({
  type: z.enum(['extend', 'skip', 'swap', 'missed_ride', 'booking_click', 'flight_change', 'arrived_gate']),
  itemId: z.string().max(40).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});

export const FeedbackRequest = z.object({
  planId: z.string().regex(/^GA-[A-Z0-9]{6}$/).optional(),
  confidence: z.string().max(20).optional(),
  times: z.string().max(20).optional(),
  stepsOff: z.array(z.string().max(20)).max(12).default([]),
  followedPlan: z.string().max(20).optional(),
  pmf: z.string().max(20).optional(),
  improve: z.string().max(2000).optional(),
  contactOk: z.boolean().default(false),
  email: z.string().email().max(200).optional(),
  context: z.record(z.string(), z.unknown()).optional(),
});

export const newPlanId = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return 'GA-' + Array.from(bytes, (b) => chars[b % chars.length]).join('');
};
