// Starting points, not rules: each one is copied into the record and can then be changed.
// s: shown in summaries   lead: when a date starts to need attention   cost: the payment a date renews
const f = (key, label, type = 'text', extra = {}) => ({ key, label, type, ...extra });
const s = { s: true };
const yearly = { every: 1, unit: 'year' };
const t = (id, name, category, icon, fields, extra = {}) => ({ id, name, category, icon, fields, ...extra });

export const TEMPLATES = [
  t('mortgage', 'Mortgage', 'Home', 'home', [
    f('pay', 'Monthly repayment', 'payment', s), f('rate', 'Interest rate', 'percent', s), f('provider', 'Provider'),
    f('kind', 'Mortgage type', 'select', { options: ['Fixed rate', 'Tracker', 'Variable', 'Offset', 'Interest only'] }),
    f('start', 'Fixed rate starts', 'date'), f('end', 'Fixed rate ends', 'date', { ...s, lead: [6, 'month'] }),
    f('balance', 'Outstanding balance', 'currency'), f('loan', 'Original loan', 'currency'),
    f('final', 'Mortgage ends', 'date'), f('over', 'Overpayment allowance'),
  ], { term: ['start', 'end'], popular: true }),
  t('property', 'Property', 'Home', 'home', [
    f('address', 'Address'), f('tax', 'Council tax', 'payment', s), f('band', 'Council tax band', 'text', s), f('bought', 'Purchase date', 'date'),
    f('price', 'Purchase price', 'currency'), f('value', 'Estimated value', 'currency'), f('boiler', 'Boiler model'),
    f('service', 'Boiler service due', 'date', { ...s, lead: [1, 'month'] }), f('serviced', 'Boiler last serviced', 'date'),
  ]),
  t('energy', 'Home energy', 'Energy', 'bolt', [
    f('pay', 'Monthly direct debit', 'payment', s), f('elec', 'Electricity rate', 'number', { ...s, unit: 'p/kWh', dp: 2 }),
    f('end', 'Tariff ends', 'date', { ...s, lead: [30, 'day'] }), f('provider', 'Supplier'), f('tariff', 'Tariff name'),
    f('kind', 'Tariff type', 'select', { options: ['Fixed', 'Variable', 'Tracker', 'Time of use'] }),
    f('elecday', 'Electricity standing charge', 'number', { unit: 'p/day', dp: 2 }), f('off', 'Off-peak electricity rate', 'number', { unit: 'p/kWh', dp: 2 }),
    f('gas', 'Gas rate', 'number', { unit: 'p/kWh', dp: 2 }), f('gasday', 'Gas standing charge', 'number', { unit: 'p/day', dp: 2 }),
    f('start', 'Contract started', 'date'),
  ], { term: ['start', 'end'], popular: true }),
  t('vehicle', 'Vehicle', 'Vehicles', 'car', [
    f('model', 'Make and model', 'text', s), f('reg', 'Registration', 'ref', s), f('mot', 'MOT due', 'date', { ...s, lead: [1, 'month'] }),
    f('service', 'Service due', 'date', { lead: [1, 'month'] }), f('vtax', 'Vehicle tax', 'payment', yearly),
    f('taxdue', 'Vehicle tax renewal', 'date', { lead: [2, 'week'], cost: 'vtax' }), f('finance', 'Finance payment', 'payment'),
    f('tyres', 'Tyre pressures'), f('breakdown', 'Breakdown cover'), f('bought', 'Purchase date', 'date'), f('price', 'Purchase price', 'currency'),
    f('warranty', 'Warranty ends', 'date', { lead: [1, 'month'] }),
  ], { popular: true }),
  t('insurance', 'Insurance', 'Insurance', 'umbrella', [
    f('pay', 'Premium', 'payment', { ...s, ...yearly }), f('excess', 'Excess', 'currency', s),
    f('end', 'Renewal date', 'date', { ...s, lead: [28, 'day'], cost: 'pay', event: 'Insurance renewal' }), f('provider', 'Provider'),
    f('kind', 'Insurance type', 'select', { options: ['Car', 'Home', 'Life', 'Travel', 'Pet', 'Health', 'Other'] }),
    f('policy', 'Policy reference', 'ref'), f('cover', 'Cover details', 'long'), f('start', 'Cover started', 'date'),
  ], { term: ['start', 'end'], popular: true }),
  t('savings', 'Savings or investment', 'Savings and pension', 'coins', [
    f('balance', 'Recorded balance', 'currency', s), f('rate', 'Interest rate', 'percent', s), f('provider', 'Provider'), f('kind', 'Account type'),
    f('in', 'Monthly contribution', 'currency'), f('end', 'Matures', 'date', { ...s, lead: [1, 'month'] }),
  ]),
  t('pension', 'Pension', 'Savings and pension', 'chart', [
    f('value', 'Recorded value', 'currency', s), f('provider', 'Provider', 'text', s), f('kind', 'Pension type'), f('mine', 'Employee contribution', 'percent'),
    f('theirs', 'Employer contribution', 'percent'), f('in', 'Monthly contribution', 'currency'), f('age', 'Target retirement age', 'number', s),
  ]),
  t('job', 'Employment', 'Work', 'case', [
    f('role', 'Job title', 'text', s), f('employer', 'Employer', 'text', s), f('salary', 'Salary', 'currency', s), f('start', 'Started', 'date'),
    f('review', 'Pay review', 'date', { lead: [1, 'month'] }), f('leave', 'Annual leave', 'number', { unit: 'days' }), f('benefits', 'Benefits', 'long'),
  ]),
  t('broadband', 'Broadband or mobile', 'Broadband and mobile', 'wifi', [
    f('pay', 'Monthly cost', 'payment', s), f('package', 'Package', 'text', s), f('end', 'Contract ends', 'date', { ...s, lead: [45, 'day'] }),
    f('provider', 'Provider'), f('start', 'Contract started', 'date'), f('notice', 'Notice period'), f('details', 'Service details', 'long'),
  ], { term: ['start', 'end'], popular: true }),
  t('subscription', 'Subscription or membership', 'Subscriptions', 'repeat', [
    f('pay', 'Cost', 'payment', s), f('end', 'Renewal date', 'date', { ...s, lead: [1, 'week'], cost: 'pay', event: 'Membership renewal' }), f('notice', 'Cancellation notice'),
  ], { popular: true }),
  t('person', 'Birthday or person', 'Family', 'gift', [
    f('date', 'Birthday', 'date', { ...s, lead: [1, 'week'], annual: true }), f('sizes', 'Clothing and shoe sizes', 'text', s), f('gifts', 'Gift ideas', 'long'), f('likes', 'Preferences', 'long'),
  ], { popular: true }),
  t('passport', 'Passport or visa', 'Travel', 'globe', [
    f('end', 'Expires', 'date', { ...s, lead: [9, 'month'], event: 'Passport expiry' }), f('who', 'Holder', 'text', s), f('number', 'Document number', 'ref'), f('start', 'Issued', 'date'),
  ], { term: ['start', 'end'], popular: true }),
  t('trip', 'Trip', 'Travel', 'plane', [
    f('go', 'Departs', 'date', { ...s, lead: [2, 'week'], event: 'Trip departs' }), f('back', 'Returns', 'date', s), f('ref', 'Booking reference', 'ref'), f('cost', 'Total cost', 'currency'), f('details', 'Details', 'long'),
  ]),
  t('appliance', 'Appliance or warranty', 'Appliances', 'box', [
    f('model', 'Model number', 'ref', s), f('end', 'Warranty ends', 'date', { ...s, lead: [1, 'month'] }), f('maker', 'Manufacturer'), f('serial', 'Serial number', 'ref'),
    f('start', 'Purchase date', 'date'), f('price', 'Purchase price', 'currency'),
  ], { term: ['start', 'end'] }),
  t('tax', 'Tax or administration', 'Tax and admin', 'doc', [
    f('due', 'Deadline', 'date', { ...s, lead: [2, 'month'], event: 'Tax return due' }), f('status', 'Status', 'select', { ...s, options: ['Not started', 'In progress', 'Submitted', 'Paid'] }),
    f('amount', 'Amount due', 'currency'), f('ref', 'Reference', 'ref'),
  ]),
  t('info', 'Useful information', 'General', 'note', [f('a', 'Detail', 'text', s)]),
];

// The three quick starts at the top of Add.
export const QUICK = [
  t('date', 'Important date', 'General', 'calendar', [f('date', 'Date', 'date', { ...s, lead: [1, 'week'], annual: false })]),
  t('note', 'Quick note', 'General', 'note', []),
  t('custom', 'Custom record', 'General', 'plus', []),
];
export const CATEGORIES = [...new Set(TEMPLATES.map(x => x.category))];
export const templateById = id => [...TEMPLATES, ...QUICK].find(x => x.id === id);
