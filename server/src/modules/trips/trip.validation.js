import { z } from 'zod';

// Mirrors the frontend's existing trip shape (src/utils/domain.js's
// newTrip()/newDay(), see docs/PHASE_6_AUDIT.md §1/§6) field-for-field —
// this is a migration, not a redesign, so the validation follows what the
// UI already produces rather than inventing a new contract.

// Exported (only) so the concierge module's itinerary schema can be
// tested for compatibility against the planner's own real input shape
// (see tests/concierge.itinerarySchema.test.js) — not used anywhere
// outside this file otherwise.
export const stopInputSchema = z.object({
  id: z.string().min(1).max(100),
  destinationSlug: z.string().min(1).max(200),
  note: z.string().max(160).optional().default(''),
}).strict();

export const dayInputSchema = z.object({
  id: z.string().min(1).max(100),
  notes: z.string().max(2000).optional().default(''),
  stops: z.array(stopInputSchema).max(20).optional().default([]),
}).strict();

const costsInputSchema = z.object({
  roomRate: z.coerce.number().min(0).optional(),
  rooms: z.coerce.number().min(0).optional(),
  foodPerPersonPerDay: z.coerce.number().min(0).optional(),
  transport: z.coerce.number().min(0).optional(),
  activities: z.coerce.number().min(0).optional(),
  other: z.coerce.number().min(0).optional(),
  contingencyPct: z.coerce.number().min(0).max(100).optional(),
}).strict();

const packageLineInputSchema = z.object({
  packageId: z.string().min(1).max(200),
  quantity: z.coerce.number().min(0),
}).strict();

const isBlankOrIsoDate = (v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v);

// Shared by create and update — every field is optional here; create()
// supplies the model's own defaults (title, groupSize, etc.) for anything
// omitted, update() only changes what's actually sent (see
// trip.controller.js — never `$set: req.body`, an explicit allowlist
// either way).
const tripFields = {
  title: z.string().trim().min(1, 'Trip title cannot be empty.').max(80).optional(),
  startCity: z.string().trim().max(100).optional(),
  startDate: z.string().refine(isBlankOrIsoDate, { message: 'startDate must be YYYY-MM-DD or empty.' }).optional(),
  season: z.string().trim().max(50).optional(),
  groupSize: z.coerce.number().int().min(1).max(50).optional(),
  budgetTarget: z.coerce.number().min(0).optional(),
  style: z.string().trim().max(50).optional(),
  interests: z.array(z.string().max(50)).max(30).optional(),
  notes: z.string().max(2000).optional(),
  days: z.array(dayInputSchema).max(60).optional(),
  costs: costsInputSchema.optional(),
  packages: z.array(packageLineInputSchema).max(50).optional(),
};

export const createTripSchema = z.object(tripFields).strict();
export const updateTripSchema = z.object(tripFields).strict();

export const listTripsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

const objectIdPattern = /^[0-9a-fA-F]{24}$/;
export const tripIdParamSchema = z.object({
  id: z.string().regex(objectIdPattern, 'Invalid trip id'),
});

// Guest-data import (milestone G) — a local trip is close to the create
// shape but always carries the client-generated id it needs to dedupe on,
// and has no server concept of createdAt yet.
const localTripInputSchema = z.object({
  ...tripFields,
  id: z.string().min(1).max(100),
}).strict();

export const importTripsSchema = z.object({
  trips: z.array(localTripInputSchema).max(200), // generous cap; a guest realistically has a handful
}).strict();
