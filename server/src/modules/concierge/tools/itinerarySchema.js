import { z } from 'zod';

// The canonical, strictly-validated itinerary object (brief §8). Its
// `days[].stops[]` shape is deliberately identical to the real Trip API's
// own create/update input shape
// (server/src/modules/trips/trip.validation.js's dayInputSchema/
// stopInputSchema) — not an invented "activities" format. The real `Trip`
// model has no concept of a typed "activity"; a day is only ever `{id,
// notes, stops: [{id, destinationSlug, note}]}`. Matching that shape
// exactly (option 1 of brief §5, not a translation adapter) means a
// future "save as trip" feature can send this object's `days` straight to
// `POST /trips` unchanged — nothing here invents a format the planner
// doesn't already understand.
//
// `id` fields are always generated server-side by the tool (see
// itineraryTool.js) — the model never supplies one, so there is no
// arbitrary model-generated application identifier anywhere in this
// object (brief §8's explicit requirement).

const stopResultSchema = z.object({
  id: z.string(),
  destinationSlug: z.string(),
  note: z.string().max(160),
}).strict();

const dayResultSchema = z.object({
  id: z.string(),
  dayNumber: z.number().int().min(1),
  notes: z.string().max(2000),
  stops: z.array(stopResultSchema).max(20),
}).strict();

const budgetResultSchema = z.object({
  amount: z.number().finite().min(0).nullable(),
  currency: z.literal('PKR'),
  isEstimate: z.boolean(),
  assumptions: z.array(z.string().max(200)).max(20),
}).strict();

export const itineraryResultSchema = z.object({
  title: z.string().min(1).max(80),
  origin: z.string().max(100),
  durationDays: z.number().int().min(1).max(21),
  travelerCount: z.number().int().min(1).max(50),
  destinationSlugs: z.array(z.string()).min(1).max(5),
  days: z.array(dayResultSchema).min(1).max(21),
  budget: budgetResultSchema.nullable(),
  travelNotice: z.string().max(500).nullable(),
}).strict()
  .refine((v) => v.days.length === v.durationDays, { message: 'days.length must equal durationDays.' })
  .refine((v) => {
    const numbers = v.days.map((d) => d.dayNumber);
    return new Set(numbers).size === numbers.length;
  }, { message: 'dayNumber values must be unique.' })
  .refine((v) => {
    const sorted = [...v.days].sort((a, b) => a.dayNumber - b.dayNumber);
    return sorted.every((d, i) => d.dayNumber === i + 1);
  }, { message: 'dayNumber values must be a contiguous 1..N sequence.' })
  .refine((v) => v.days.every((d) => d.stops.every((s) => v.destinationSlugs.includes(s.destinationSlug))), {
    message: 'Every stop must reference one of the itinerary\'s own resolved destinationSlugs.',
  });

// Defence-in-depth: validates a constructed itinerary object before it is
// ever allowed to leave the tool, the orchestrator, or the API response —
// never trusting that the construction code above got every invariant
// right by inspection alone. Throws (caught by the tool's own handler,
// which never lets an invalid object escape as a fabricated success) if
// anything is wrong, including NaN/Infinity (rejected by `.finite()`) or
// an unknown property (rejected by `.strict()`).
export function validateItineraryResult(candidate) {
  return itineraryResultSchema.parse(candidate);
}
