import { describe, it, expect } from 'vitest';
import { calculateTripBudget } from '../src/modules/concierge/tools/budgetTool.js';

describe('calculate_trip_budget tool', () => {
  it('computes correct deterministic arithmetic from real figures', async () => {
    const result = await calculateTripBudget({
      travellers: 2, days: 4, nights: 3, rooms: 1,
      roomRate: 10000, foodPerPersonPerDay: 1500, transport: 20000, activities: 5000,
      packagesTotal: 0, other: 0, contingencyPct: 10,
    });
    // accommodation = 10000 * 3 nights * 1 room = 30000
    // food = 1500 * 2 travellers * 4 days = 12000
    // subtotal = 20000 (transport) + 30000 + 12000 + 5000 (activities) = 67000
    // contingency = round(67000 * 0.10) = 6700
    // total = 73700; perPerson = round(73700 / 2) = 36850
    expect(result.reliable).toBe(true);
    expect(result.subtotal).toBe(67000);
    expect(result.contingency).toBe(6700);
    expect(result.total).toBe(73700);
    expect(result.perPerson).toBe(36850);
    expect(result.travellers).toBe(2);
  });

  it('parity check against src/utils/domain.js\'s calculateBudget arithmetic for the same inputs', async () => {
    // domain.js's calculateBudget({roomRate, nights, rooms, foodPerPersonPerDay,
    // travellers, days, transport, activities, packages, other, contingencyPct}):
    //   accommodation = roomRate * nights * rooms
    //   food = foodPerPersonPerDay * travellers * days
    //   subtotal = transport + accommodation + food + activities + packages + other
    //   contingency = round(subtotal * contingencyPct / 100)
    //   total = subtotal + contingency; perPerson = round(total / travellers)
    // This backend tool is a deliberate re-implementation (not an import —
    // see budgetTool.js's comment on why), so parity is proven here by
    // independently computing the frontend formula's expected result for
    // the same inputs and asserting an exact match, rather than by
    // importing domain.js (which pulls in lucide-react and is not
    // resolvable in this backend test environment).
    const input = {
      travellers: 3, days: 5, nights: 4, rooms: 2,
      roomRate: 8000, foodPerPersonPerDay: 1200, transport: 15000, activities: 3000,
      packagesTotal: 50000, other: 2000, contingencyPct: 15,
    };
    const accommodation = input.roomRate * input.nights * input.rooms;
    const food = input.foodPerPersonPerDay * input.travellers * input.days;
    const subtotal = input.transport + accommodation + food + input.activities + input.packagesTotal + input.other;
    const contingency = Math.round(subtotal * (input.contingencyPct / 100));
    const total = subtotal + contingency;
    const perPerson = Math.round(total / input.travellers);

    const result = await calculateTripBudget(input);
    expect(result.subtotal).toBe(subtotal);
    expect(result.contingency).toBe(contingency);
    expect(result.total).toBe(total);
    expect(result.perPerson).toBe(perPerson);
  });

  it('preserves the line-item breakdown by category', async () => {
    const result = await calculateTripBudget({ travellers: 2, days: 3, transport: 10000 });
    const byId = Object.fromEntries(result.lines.map((l) => [l.id, l.amount]));
    expect(byId.transport).toBe(10000);
    expect(byId.accommodation).toBe(0);
  });

  it('marks unestimated categories explicitly rather than presenting every total as fully estimated', async () => {
    const result = await calculateTripBudget({ travellers: 2, days: 3, transport: 10000 });
    expect(result.unestimatedCategories).toContain('roomRate');
    expect(result.unestimatedCategories).toContain('foodPerPersonPerDay');
    expect(result.unestimatedCategories).not.toContain('transport');
  });

  it('does not fabricate transport/lodging/meal costs when none were provided', async () => {
    const result = await calculateTripBudget({ travellers: 2, days: 3 });
    expect(result.reliable).toBe(false);
    expect(result.total).toBeUndefined();
    expect(result.message).toMatch(/not enough cost information/i);
  });

  it('never outputs a false precise total from an all-zero input', async () => {
    const result = await calculateTripBudget({
      travellers: 1, days: 1, roomRate: 0, foodPerPersonPerDay: 0, transport: 0, activities: 0, packagesTotal: 0, other: 0,
    });
    expect(result.reliable).toBe(false);
  });

  it('includes a real package price when supplied and labels it as a sourced rate, not a confirmed price', async () => {
    const result = await calculateTripBudget({ travellers: 2, days: 3, packagesTotal: 75000 });
    expect(result.reliable).toBe(true);
    expect(result.lines.find((l) => l.id === 'packages').amount).toBe(75000);
    expect(result.note).toMatch(/not a live quote/i);
  });

  it('defaults contingency to 10% when not specified', async () => {
    const result = await calculateTripBudget({ travellers: 2, days: 1, transport: 1000 });
    expect(result.contingency).toBe(100);
  });
});
