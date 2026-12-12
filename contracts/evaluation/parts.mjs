import plan from '../../docs/hardware/plan.json' with { type: 'json' };

// Public planning inputs stay separate from the quote and receipt report.
export function estimate({ unit, monthly, phpPerUsd, monthlyMB, packMB, ceilingPhp }) {
  function cents(row) {
    const rate = row.currency === 'USD' ? phpPerUsd : 1;
    const fraction = row.group === 'mobile_data' ? monthlyMB / packMB : 1;
    return Math.round(row.price * row.qty * rate * fraction * 100);
  }
  const sum = rows => rows.reduce((total, row) => total + cents(row), 0);
  return {
    unit: sum(unit),
    allowance: sum(unit.filter(row => row.basis === 'allowance')),
    monthly: sum(monthly),
    excess: sum(unit) - Math.round(ceilingPhp * 100)
  };
}

if (import.meta.main) {
  const result = estimate(plan);
  console.log(`${plan.status} · ${plan.asOf} · PHP · excludes delivery and additional taxes`);
  for (const [name, cents] of Object.entries(result)) {
    console.log(name, (cents / 100).toFixed(2));
  }
}
