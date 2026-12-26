// A backend-native re-implementation of the pure arithmetic in src/utils/domain.js's calculateBudget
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

  // Never a confident, precise-looking total built entirely from zeros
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

  // Every zero-valued line the caller didn't actually supply a number for is named explicitly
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
