// A backend-native re-implementation of the pure arithmetic in
// src/utils/domain.js's calculateBudget() — not an import of that module.
// domain.js (and everything it imports: src/data/taxonomy.js,
// src/utils/format.js) pulls in `lucide-react` at module scope purely for
// each budget line's decorative UI icon; that is a frontend/React package
// with no backend use, and the module's `DESTINATIONS`/`TOUR_PACKAGES`
// imports are the static seed arrays, never the right source of truth for
// a backend tool that must read the live database instead. This function
// deliberately omits the `icon` field (meaningless to an LLM) and is
// otherwise arithmetically identical — see
// server/tests/concierge.tools.budget.test.js's parity assertions against
// known inputs/outputs.
function calculateTripBudgetPure(input) {
  const travellers = Math.max(1, input.travellers);
  const days = Math.max(0, input.days);
  const nights = Math.max(0, input.nights ?? Math.max(0, days - 1));
  const accommodation = input.roomRate * nights * Math.max(0, input.rooms ?? 1);
  const food = input.foodPerPersonPerDay * travellers * days;

  const lines = [
    { id: 'transport', label: 'Transport', amount: input.transport },
    { id: 'accommodation', label: 'Accommodation', amount: accommodation },
    { id: 'food', label: 'Food', amount: food },
    { id: 'activities', label: 'Activities & entry', amount: input.activities },
    { id: 'packages', label: 'Package fees (sourced rates)', amount: input.packagesTotal },
    { id: 'other', label: 'Other', amount: input.other },
  ];
  const subtotal = lines.reduce((s, l) => s + l.amount, 0);
  const contingency = Math.round(subtotal * (Math.max(0, input.contingencyPct) / 100));
  const total = subtotal + contingency;

  return { lines, subtotal, contingency, total, perPerson: Math.round(total / travellers), travellers };
}

export async function calculateTripBudget(args) {
  const providedKeys = ['roomRate', 'foodPerPersonPerDay', 'transport', 'activities', 'packagesTotal', 'other']
    .filter((k) => args[k] !== undefined && args[k] > 0);

  // Never a confident, precise-looking total built entirely from zeros —
  // the brief's explicit "do not output a false precise total" when there
  // is not enough source data to calculate a reliable estimate.
  if (providedKeys.length === 0) {
    return {
      reliable: false,
      message: 'Not enough cost information was provided (room rate, food, transport, activities, package total, or other costs) to calculate a reliable budget estimate.',
    };
  }

  const result = calculateTripBudgetPure({
    travellers: args.travellers,
    days: args.days,
    nights: args.nights,
    rooms: args.rooms ?? 1,
    roomRate: args.roomRate ?? 0,
    foodPerPersonPerDay: args.foodPerPersonPerDay ?? 0,
    transport: args.transport ?? 0,
    activities: args.activities ?? 0,
    packagesTotal: args.packagesTotal ?? 0,
    other: args.other ?? 0,
    contingencyPct: args.contingencyPct ?? 10,
  });

  // Every zero-valued line the caller didn't actually supply a number for
  // is named explicitly, so the model can tell the user which real-world
  // costs it is *not* accounting for, rather than presenting the total as
  // though every category were genuinely estimated.
  const allKeys = ['roomRate', 'foodPerPersonPerDay', 'transport', 'activities', 'packagesTotal', 'other'];
  const unestimated = allKeys.filter((k) => !providedKeys.includes(k));

  return {
    reliable: true,
    currency: 'PKR',
    ...result,
    unestimatedCategories: unestimated,
    note: 'This is an arithmetic estimate from the figures provided, not a live quote. Package amounts, if included, are sourced starting rates — see each package\'s own price basis and qualifier.',
  };
}
