import template from './costs.json' with { type: 'json' };

export function validReference(date, ref) {
  return typeof ref === 'string' && /^[\w.-]{1,64}$/.test(ref) &&
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
}

function checkFields(row, keys) {
  if (!row || !keys.every(key => Object.hasOwn(row, key)) || Object.keys(row).length !== keys.length) {
    throw Error('Cost entry needs exactly ' + keys.join(', '));
  }
}

export function costSummary(input) {
  checkFields(input, Object.keys(template));
  if (!['synthetic', 'cost-record'].includes(input.source)) throw Error('Invalid cost source');
  const lines = ['## NFR-16 · One prototype (PHP)', '',
    'Table 2.11 supplies the component list. Each row covers the full quantity for one installation. Monthly charges stay outside the hardware score.',
    '', '| Item | Amount (PHP) | Basis | Date | Reference |', '|---|---:|---|---|---|'];
  const totals = {};
  for (const section of ['unit', 'monthly']) {
    const keys = Object.keys(template[section]);
    const items = input[section];
    checkFields(items, keys);
    let cents = 0;
    let missing = 0;
    let quotes = 0;
    for (const key of keys) {
      const item = items[key];
      const label = key.replaceAll('_', ' ');
      if (item === null) {
        missing++;
        lines.push(`| ${label} | — | Open | — | — |`);
        continue;
      }
      checkFields(item, ['php', 'basis', 'date', 'ref']);
      const { php, basis, date, ref } = item;
      const amount = Math.round(php * 100);
      if (typeof php !== 'number' || php < 0 || !Number.isSafeInteger(amount) || amount / 100 !== php ||
          !['receipt', 'quote'].includes(basis) || !validReference(date, ref)) throw Error('Invalid cost for ' + key);
      cents += amount;
      if (!Number.isSafeInteger(cents)) throw Error('Cost total exceeds supported precision');
      if (basis === 'quote') quotes++;
      lines.push(`| ${label} | ${php.toFixed(2)} | ${basis} | ${date} | ${ref} |`);
    }
    const total = missing ? null : cents / 100;
    const label = section === 'unit' ? 'Complete unit' : 'Monthly services';
    const status = missing ? `Open · ${missing} missing` : quotes ? 'Includes quotes' : 'Receipts';
    lines.push(`| **${label}** | **${total === null ? '—' : total.toFixed(2)}** | ${status} | — | — |`);
    totals[section] = total;
  }
  lines.push('', 'Review monthly affordability with the client. Zero-cost items need a dated reference for the bundled or waived charge.', '');
  return { ...totals, lines };
}
