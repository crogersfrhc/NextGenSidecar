// Eligibility checks and stored eligibility responses — PROTOTYPE MOCK ONLY.
// (Handoff "Eligibility results and the Stored Eligibility Response panel",
// 2026-12-04, step 1.) Every value here is SYNTHETIC and served with
// dataSource 'mock'. Nothing in this file calls athena, Orion or the
// FrontRunner platform, and nothing here is a real patient's data.
//
// What it holds, per mock patient:
//   · checks     the eligibility checks FrontRunner has on file, newest first.
//                Each carries what the portal's "Prior checks" table shows
//                (checked, result, reason, support reference) and the stored
//                response behind "View response".
//   · run        what the NEXT Check Eligibility run stores, by outcome. The
//                run itself stays the prototype's existing mock run; these
//                are the responses it will keep once the panel is wired.
//   · runOutcome a scenario's forced outcome for runs, or null for the
//                prototype's existing rule (fails until discovery, then
//                passes).
//
// Two seeded checks line up with the Real-Time Verification card's History
// seed (app.js RTV_SEED_HISTORY: eligibility ran 2026-03-01 and 2025-09-02),
// and the newest one matches the seeded eligibility check state (failed,
// "Subscriber not found in current plan year"), so the surfaces agree.
//
// Scenarios — launch the prototype with ?patientId=<id>. Any other id gets
// the default set. Each scenario is the default patient with different checks:
//
//   (default)         newest check failed (subscriber not found), older Active
//   elig-inactive     newest check Inactive (coverage terminated)
//   elig-unavailable  newest check couldn't be completed; the first run in a
//                     session can't be completed either (Try again)
//   elig-incomplete   coverage record is incomplete — a record problem, so
//                     every run fails and there is no Try again
//   elig-history      twelve checks on file, for paging

// The policy the check ran against: ALWAYS the patient's PRIMARY policy (spec
// decision 3, issue 1 — the portal opened the wrong policy in testing). Set
// from the mock patient's insurance.primary by buildEligibilityMock, so the
// stored response names the same carrier, plan and member ID the Primary
// Insurance tab shows; never the secondary. Synthetic values either way.
let P = null;
function primaryPolicyContext(patient) {
  const pol = patient && patient.insurance && patient.insurance.primary;
  if (!pol || !pol.payer) return null;
  const holder = pol.policyholder || {};
  const addr = holder.address || {};
  const first = holder.firstName || (patient.name && patient.name.first) || '';
  const last = holder.lastName || (patient.name && patient.name.last) || '';
  return {
    carrier: pol.payer,
    memberId: pol.memberId || null,
    planName: pol.planName || null,
    planType: pol.insuranceType || null,
    relationship: pol.relationship || null,
    effectiveDate: pol.effectiveDate || null,
    first, last,
    name: [first, last].filter(Boolean).join(' '),
    dateOfBirth: holder.dateOfBirth || null,
    gender: holder.sex || null,
    street: [addr.line1, addr.line2].filter(Boolean).join(', '),
    cityLine: [addr.city, [addr.state, addr.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', '),
    addr,
  };
}
const x12 = (v) => String(v || '').toUpperCase();
const ymd = (d) => String(d || '').replace(/-/g, '');

// The portal's own failure wording (frhc-platform website
// shared/lib/service-status.ts at c9fe96f04).
const REASON_UNAVAILABLE =
  'Eligibility check couldn’t be completed. Something went wrong and the problem has been logged for us to look at. Try again shortly, or contact support with the reference below.';
const REASON_INCOMPLETE =
  'Coverage record is incomplete. The coverage record is missing details the payer needs — usually the member ID or the payer link. Complete it, then run the check again.';
const REASON_NOT_FOUND =
  "Payer could not find this member. The payer has no record matching the details we sent. Check the member ID, name and date of birth on the patient's insurance record against their card, then run the check again.";
// The platform's failure code for each reason (service-status.ts at
// origin/staging fd94ceff2d; Craig 2026-12-05, R5 Q3: match the platform).
// The client shows the catalogue's title and message for the code and offers
// Try again exactly when the catalogue's canRetry is true.
const FAILURE_CODE = {
  [REASON_UNAVAILABLE]: 'ELIGIBILITY_FAILED',
  [REASON_INCOMPLETE]: 'PATIENT_INSURANCE_INCOMPLETE',
  [REASON_NOT_FOUND]: 'SUBSCRIBER_NOT_FOUND',
};
// The portal's own TITLE for each forced outcome (service-status.ts), used in
// the modal's message line ("Eligibility not verified \u2014 <title>.") and
// the check-state detail (Craig, 2026-12-05).
const SUMMARY_UNAVAILABLE = 'Temporarily unavailable';
const SUMMARY_INCOMPLETE = 'Coverage record is incomplete';

// Synthetic X12. Test identifiers only (the 900 SSN area is never issued and
// no SSN is carried at all; NPI 1234567893 is the standard test NPI).
function raw270(dateYmd) {
  return [
    'ISA*00*          *00*          *ZZ*FRHCTEST       *ZZ*BCBSTXTEST     *' + dateYmd.slice(2) + '*0915*^*00501*000000101*0*T*:~',
    'GS*HS*FRHCTEST*BCBSTXTEST*' + dateYmd + '*0915*101*X*005010X279A1~',
    'ST*270*0001*005010X279A1~',
    'BHT*0022*13*TESTREF0001*' + dateYmd + '*0915~',
    'HL*1**20*1~',
    'NM1*PR*2*' + x12(P.carrier) + '*****PI*TEST84980~',
    'HL*2*1*21*1~',
    'NM1*1P*2*TEST CLINIC*****XX*1234567893~',
    'HL*3*2*22*0~',
    'NM1*IL*1*' + x12(P.last) + '*' + x12(P.first) + '****MI*' + (P.memberId || '') + '~',
    'DMG*D8*' + ymd(P.dateOfBirth) + '~',
    'DTP*291*D8*' + dateYmd + '~',
    'EQ*30~',
    'SE*12*0001~',
    'GE*1*101~',
    'IEA*1*000000101~',
  ].join('\n');
}
function raw271(dateYmd, active) {
  return [
    'ISA*00*          *00*          *ZZ*BCBSTXTEST     *ZZ*FRHCTEST       *' + dateYmd.slice(2) + '*0915*^*00501*000000102*0*T*:~',
    'GS*HB*BCBSTXTEST*FRHCTEST*' + dateYmd + '*0915*102*X*005010X279A1~',
    'ST*271*0001*005010X279A1~',
    'BHT*0022*11*TESTREF0001*' + dateYmd + '*0915~',
    'HL*1**20*1~',
    'NM1*PR*2*' + x12(P.carrier) + '*****PI*TEST84980~',
    'HL*2*1*21*1~',
    'NM1*1P*2*TEST CLINIC*****XX*1234567893~',
    'HL*3*2*22*0~',
    'NM1*IL*1*' + x12(P.last) + '*' + x12(P.first) + '****MI*' + (P.memberId || '') + '~',
    'N3*' + [P.addr.line1, P.addr.line2].filter(Boolean).map(x12).join('*') + '~',
    'N4*' + [P.addr.city, P.addr.state, P.addr.postalCode].map(x12).join('*') + '~',
    'DMG*D8*' + ymd(P.dateOfBirth) + '*' + x12(P.gender).slice(0, 1) + '~',
    'DTP*346*D8*20260101~',
    'EB*' + (active ? '1' : '6') + '*FAM*30*PR*' + x12(P.planName) + '~',
    'EB*C*IND*30***23*1500*****Y~',
    'EB*C*IND*30***29*300*****Y~',
    'EB*G*IND*30***23*6500*****Y~',
    'EB*G*IND*30***29*4150*****Y~',
    'EB*B*IND*98***27*20*****Y~',
    'EB*A*IND*98****.2****N~',
    'SE*20*0001~',
    'GE*1*102~',
    'IEA*1*000000102~',
  ].join('\n');
}

const payer = () => ({
  respondingPayer: P.carrier,
  payerId: 'TEST84980',
  phone: '1-800-521-2227',
  contact: 'Provider Services',
});
const member = () => ({
  name: P.name,
  memberId: P.memberId,
  dateOfBirth: P.dateOfBirth,
  gender: P.gender,
  relationship: P.relationship,
  address: [P.street, P.cityLine].filter(Boolean).join(', '),
});

// One accumulator bar: kind, network, level, period start, met / total.
function accum(kind, network, level, met, total) {
  return { kind, network, level, from: '2026-01-01', met, total, remaining: total - met };
}
// One benefit entry inside a service-type section.
// network: 'in' | 'out' | 'na' (W). priorAuth: 'required' | 'not_required' | null.
function entry(benefit, network, priorAuth, placeOfService, value) {
  return { benefit, network, priorAuth, placeOfService, value };
}
// One amount in the "View all copays…" table. `period` is the platform's own
// EB06 label ("Calendar Year", "Remaining", "Visit", "Admission"; null when
// the payer sent none); `dates` is the line's date range as the portal prints
// it ("Jan 1, 2026 – Dec 31, 2026"), null when the payer sent no dates.
function amount(value, period, network, level, dates = null) {
  return { value, period, network, level, dates };
}

// Benefits by service type — service types by NAME (spec decision 4), with
// the X12 code kept beside it for the code → name contract gap.
function benefitSections(active) {
  const status = active ? 'Active' : 'Inactive';
  return [
    {
      serviceTypeCode: '30',
      serviceType: 'Health Benefit Plan Coverage',
      status,
      planCoverage: {
        benefit: active ? 'Active Coverage' : 'Inactive',
        planName: P.planName,
        networkNote: 'Applies in and out of network',
        planType: P.planType,
        coverageDates: { from: '2026-01-01', to: active ? null : '2026-02-28' },
        coverageBasis: 'Family',
      },
      // Deductible in-network individual matches the Insurance card's
      // verified accumulators ($1,200 of $1,500; out-of-pocket $2,350 of $6,500).
      accumulators: [
        accum('Deductible', 'in', 'Individual', 1200, 1500),
        accum('Deductible', 'in', 'Family', 1800, 3000),
        accum('Deductible', 'out', 'Individual', 400, 3000),
        accum('Deductible', 'out', 'Family', 400, 6000),
        accum('Out of Pocket (Stop Loss)', 'in', 'Individual', 2350, 6500),
        accum('Out of Pocket (Stop Loss)', 'in', 'Family', 3100, 13000),
        accum('Out of Pocket (Stop Loss)', 'out', 'Individual', 400, 13000),
        accum('Out of Pocket (Stop Loss)', 'out', 'Family', 400, 26000),
      ],
      entries: [
        entry('Co-Insurance', 'in', null, null, '20%'),
        entry('Co-Insurance', 'out', null, null, '40%'),
      ],
    },
    {
      serviceTypeCode: '98',
      serviceType: 'Professional (Physician) Visit - Office',
      status,
      entries: [
        entry('Active Coverage', 'na', null, null, null),
        entry('Co-Payment', 'in', 'not_required', 'Office', '$20 / Visit'),
        entry('Co-Insurance', 'in', 'not_required', 'Office', '0% / Visit'),
        entry('Co-Insurance', 'out', 'not_required', 'Office', '40% / Visit'),
      ],
    },
    {
      serviceTypeCode: 'A0',
      serviceType: 'Specialist Visit',
      status,
      entries: [
        entry('Co-Payment', 'in', 'not_required', 'Office', '$30 / Visit'),
        entry('Co-Insurance', 'out', 'not_required', 'Office', '40% / Visit'),
      ],
    },
    {
      serviceTypeCode: '86',
      serviceType: 'Emergency Services',
      status,
      entries: [
        entry('Co-Payment', 'na', 'not_required', 'Emergency Room - Hospital', '$250 / Visit'),
        entry('Co-Insurance', 'na', 'not_required', 'Emergency Room - Hospital', '20% / Visit'),
      ],
    },
    {
      serviceTypeCode: '48',
      serviceType: 'Hospital - Inpatient',
      status,
      entries: [
        entry('Co-Insurance', 'in', 'required', 'Inpatient Hospital', '20% / Admission'),
        entry('Co-Insurance', 'out', 'required', 'Inpatient Hospital', '40% / Admission'),
      ],
    },
    {
      serviceTypeCode: '88',
      serviceType: 'Pharmacy',
      status,
      entries: [
        entry('Co-Payment', 'in', null, null, '$10 / Prescription'),
      ],
    },
  ];
}

// "View all copays, deductibles, coinsurance & out-of-pocket": one row per
// service type; an empty list renders as "—" (nothing came back).
function costShareRows(dateYmd) {
  // The plan year the dated lines name: the check's own year (a run template
  // carries the placeholder date, so it takes the year the request is made).
  const year = dateYmd === RUN_DATE_PLACEHOLDER ? String(new Date().getFullYear()) : String(dateYmd).slice(0, 4);
  const planYear = `Jan 1, ${year} \u2013 Dec 31, ${year}`;
  return [
    {
      serviceType: 'Health Benefit Plan Coverage',
      copay: [],
      deductible: [
        amount('$1,500.00', 'Calendar Year', 'in', 'Individual', planYear),
        amount('$300.00', 'Remaining', 'in', 'Individual'),
        amount('$3,000.00', 'Calendar Year', 'in', 'Family'),
        amount('$1,200.00', 'Remaining', 'in', 'Family'),
        amount('$3,000.00', 'Calendar Year', 'out', 'Individual'),
      ],
      coinsurance: [
        amount('20%', 'Calendar Year', 'in', 'Individual'),
        amount('40%', 'Calendar Year', 'out', 'Individual'),
      ],
      outOfPocket: [
        amount('$6,500.00', 'Calendar Year', 'in', 'Individual', planYear),
        amount('$4,150.00', 'Remaining', 'in', 'Individual'),
        amount('$13,000.00', 'Calendar Year', 'in', 'Family'),
        amount('$9,900.00', 'Remaining', 'in', 'Family'),
      ],
    },
    {
      serviceType: 'Professional (Physician) Visit - Office',
      copay: [amount('$20.00', 'Visit', 'in', 'Individual')],
      deductible: [],
      coinsurance: [
        amount('0%', 'Visit', 'in', 'Individual'),
        amount('40%', 'Visit', 'out', 'Individual'),
      ],
      outOfPocket: [],
    },
    {
      serviceType: 'Specialist Visit',
      copay: [amount('$30.00', 'Visit', 'in', 'Individual')],
      deductible: [],
      coinsurance: [amount('40%', 'Visit', 'out', 'Individual')],
      outOfPocket: [],
    },
    {
      serviceType: 'Emergency Services',
      copay: [amount('$250.00', 'Visit', 'na', 'Individual')],
      deductible: [],
      coinsurance: [amount('20%', 'Visit', 'na', 'Individual')],
      outOfPocket: [],
    },
    {
      serviceType: 'Hospital - Inpatient',
      copay: [],
      deductible: [],
      coinsurance: [
        amount('20%', 'Admission', 'in', 'Individual'),
        amount('40%', 'Admission', 'out', 'Individual'),
      ],
      outOfPocket: [],
    },
    {
      serviceType: 'Pharmacy',
      copay: [amount('$10.00', null, 'in', 'Individual')],
      deductible: [],
      coinsurance: [],
      outOfPocket: [],
    },
  ];
}

// A stored response for a check the payer answered (Active or Inactive).
function payerResponse(dateYmd, active) {
  return {
    kind: 'result',
    analysis: {
      carrier: P.carrier,
      memberId: P.memberId,
      planType: P.planType,
      policyRank: 'primary',
      copay: '$20.00',
      deductibleRemaining: '$300.00',
      oopRemaining: '$4,150.00',
      // Raw, as the platform returns it; the sidecar prints it in words
      // ("In network", spec issue 5).
      networkStatus: 'in_network',
      verification: 'verified',
    },
    coverageAlerts: active
      ? []
      : ['Coverage terminated 02/28/2026, before the date of service.'],
    coverageStatus: active ? 'Active' : 'Inactive',
    coveragePeriod: { effectiveDate: '2026-01-01', terminationDate: active ? null : '2026-02-28' },
    frhcStatus: active ? 'Active' : 'Inactive',
    payer: payer(),
    member: member(),
    benefits: benefitSections(active),
    costShare: costShareRows(dateYmd),
    rawEdi: { request270: raw270(dateYmd), response271: raw271(dateYmd, active) },
  };
}

// A stored response for a check with no payer result to lay out.
function failedResponse(dateYmd, reason, supportReference) {
  return {
    kind: 'failed',
    notice: 'Temporarily unavailable',
    reason,
    supportReference,
    // "271 response: stored message is unavailable for this check."
    response271: null,
    request270: raw270(dateYmd),
  };
}

// result: 'active' | 'inactive' | 'failed' (the panel and Checks tab chip).
// retryable: the check couldn't be completed (Try again); false for a payer
// answer or a record problem.
function check(id, checkedAt, result, opts = {}) {
  const dateYmd = checkedAt.slice(0, 10).replace(/-/g, '');
  const failed = result === 'failed';
  return {
    id,
    checkedAt,
    kind: 'eligibility',
    policyRank: 'primary',
    label: 'Eligibility · Primary',
    // The date the check was for. A stored check records it (ST-D6 R8); the
    // sample checks were each run for the day they ran.
    dateOfService: checkedAt.slice(0, 10),
    result,
    reason: opts.reason || null,
    failureCode: failed ? (FAILURE_CODE[opts.reason] || null) : null,
    supportReference: opts.supportReference || null,
    retryable: !!opts.retryable,
    response: failed
      ? failedResponse(dateYmd, opts.reason || null, opts.supportReference || null)
      : payerResponse(dateYmd, result === 'active'),
  };
}

// Synthetic support references (the portal shows a UUID).
const REF_NOT_FOUND = '00000000-test-4000-8000-0000000e1101';
const REF_UNAVAILABLE = '00000000-test-4000-8000-0000000e1102';
const REF_INCOMPLETE = '00000000-test-4000-8000-0000000e1103';

const OLDER_ACTIVE = () => check('elig-chk-1001', '2025-09-02T10:42:00', 'active');

function notFoundCheck() {
  return check('elig-chk-1002', '2026-03-01T09:15:00', 'failed', {
    reason: REASON_NOT_FOUND, supportReference: REF_NOT_FOUND,
  });
}

export const RUN_DATE_PLACEHOLDER = '99990101';

const SCENARIOS = {
  'elig-inactive': () => ({
    checks: [check('elig-chk-1002', '2026-03-01T09:15:00', 'inactive', {
      reason: 'Coverage terminated 02/28/2026',
    }), OLDER_ACTIVE()],
    runOutcome: null,
  }),
  'elig-unavailable': () => ({
    checks: [check('elig-chk-1002', '2026-03-01T09:15:00', 'failed', {
      reason: REASON_UNAVAILABLE, supportReference: REF_UNAVAILABLE, retryable: true,
    }), OLDER_ACTIVE()],
    // The first run in a session can't be completed; Try again (and every
    // later run) then gets an Active answer from the payer.
    runOutcome: { outcome: 'unavailable', times: 1, then: 'active' },
  }),
  'elig-incomplete': () => ({
    checks: [check('elig-chk-1002', '2026-03-01T09:15:00', 'failed', {
      reason: REASON_INCOMPLETE, supportReference: REF_INCOMPLETE,
    }), OLDER_ACTIVE()],
    // A record problem: every run fails the same way until the record is fixed.
    runOutcome: { outcome: 'incomplete', times: null },
  }),
  'elig-history': () => {
    const older = [
      ['2026-02-02T14:05:00', 'active'], ['2026-01-05T08:31:00', 'active'],
      ['2025-12-01T11:20:00', 'active'], ['2025-11-03T16:48:00', 'failed'],
      ['2025-10-06T09:02:00', 'active'], ['2025-09-02T10:42:00', 'active'],
      ['2025-08-04T13:27:00', 'inactive'], ['2025-07-07T10:10:00', 'active'],
      ['2025-06-02T15:39:00', 'active'], ['2025-05-05T08:55:00', 'failed'],
      ['2025-04-07T12:14:00', 'active'],
    ].map(([when, result], i) => check('elig-chk-' + (2011 - i), when, result,
      result === 'failed'
        ? { reason: REASON_UNAVAILABLE, supportReference: '00000000-test-4000-8000-0000000e2' + (100 + i), retryable: true }
        : result === 'inactive' ? { reason: 'Coverage terminated' } : {}));
    return { checks: [notFoundCheck(), ...older], runOutcome: null, visitVerifications: MANY_VISIT_VERIFICATIONS() };
  },
};

// Visit coverage verifications — the per-visit outcomes the eligibility
// pipeline records (the portal's Coverage Detail › Visit Coverage
// Verifications, CoverageDetailPage.tsx). PROTOTYPE MOCK: FrontRunner does not
// give these to the sidecar yet. Newest first; every value is made up.
function visitVerification(id, recordedAt, visitDate, account, status, clientSupplied = false) {
  return { id, recordedAt, visitDate, policyRank: 'primary', account, verificationStatus: status, isClientSupplied: clientSupplied };
}
// The secondary policy's carrier for the sample rows: the patient's own
// secondary when there is one, else a made-up name.
let SECONDARY_CARRIER = 'Sample Secondary Plan';
// Marks a sample visit verification as made under the secondary policy
// (ST-D7 R2). Sample CHECKS stay on the primary: every stored response here
// is the primary's, and a secondary check needs its own response.
function onSecondary(row) {
  row.policyRank = 'secondary';
  row.carrier = SECONDARY_CARRIER;
  return row;
}
const VISIT_VERIFICATIONS = () => [
  visitVerification('elig-vv-3004', '2026-03-01T09:16:00', '2026-03-01', 'SAMPLE-0004', 'Not Verified'),
  visitVerification('elig-vv-3006', '2026-02-09T11:30:00', '2026-02-09', 'SAMPLE-0006', 'Inactive'),
  visitVerification('elig-vv-3003', '2026-01-12T08:05:00', '2026-01-12', 'SAMPLE-0003', 'Verified'),
  // A status outside the portal's lists shows grey, as it is written.
  visitVerification('elig-vv-3005', '2025-11-17T15:10:00', '2025-11-17', 'SAMPLE-0005', 'Existing'),
  visitVerification('elig-vv-3002', '2025-09-02T10:43:00', '2025-09-02', 'SAMPLE-0002', 'Verified', true),
  visitVerification('elig-vv-3001', '2025-06-16T14:20:00', '2025-06-16', 'SAMPLE-0001', null),
];
// Thirteen, for the list's own pager (ST-D7 R9): the six above, then seven
// older ones, one of them under the secondary policy.
const MANY_VISIT_VERIFICATIONS = () => [
  ...VISIT_VERIFICATIONS(),
  onSecondary(visitVerification('elig-vv-2907', '2025-05-05T08:56:00', '2025-05-05', 'SAMPLE-0007', 'Verified')),
  visitVerification('elig-vv-2906', '2025-04-07T12:15:00', '2025-04-07', 'SAMPLE-0008', 'Verified'),
  visitVerification('elig-vv-2905', '2025-03-03T09:40:00', '2025-03-03', 'SAMPLE-0009', 'Pending'),
  visitVerification('elig-vv-2904', '2025-02-03T13:05:00', '2025-02-03', 'SAMPLE-0010', 'Verified'),
  visitVerification('elig-vv-2903', '2025-01-06T10:22:00', '2025-01-06', 'SAMPLE-0011', 'Verified'),
  visitVerification('elig-vv-2902', '2024-12-02T15:48:00', '2024-12-02', 'SAMPLE-0012', 'Inactive'),
  visitVerification('elig-vv-2901', '2024-11-04T08:12:00', '2024-11-04', 'SAMPLE-0013', 'Verified'),
];
// Scenarios with none on file, so the empty state can be seen.
const NO_VISIT_VERIFICATIONS = new Set(['elig-incomplete']);

export const ELIGIBILITY_SCENARIO_IDS = Object.freeze(Object.keys(SCENARIOS));

// The eligibility block for GET /api/patient/:patientId (mock). `run` is what
// a Check Eligibility run stores for each outcome; the client stamps the id
// and the check time when the run happens.
export function buildEligibilityMock(patientId, patient) {
  // No primary policy on file (the self-pay patient): there is nothing to
  // check, so no checks and no stored responses — never the secondary's.
  P = primaryPolicyContext(patient);
  if (!P) {
    return { dataSource: 'mock', scenario: null, policyRank: 'primary', policy: null, checks: [], visitVerifications: [], visitVerificationsSource: 'mock-awaiting-frontrunner', runOutcome: null, run: null };
  }
  const secondary = patient && patient.insurance && patient.insurance.secondary;
  SECONDARY_CARRIER = (secondary && secondary.payer) || 'Sample Secondary Plan';
  const scenario = Object.prototype.hasOwnProperty.call(SCENARIOS, patientId)
    ? SCENARIOS[patientId]()
    : { checks: [notFoundCheck(), OLDER_ACTIVE()], runOutcome: null };
  // Placeholder date in the synthetic EDI (99990101 / 990101); the client
  // restamps it with the run's date.
  const today = RUN_DATE_PLACEHOLDER;
  return {
    dataSource: 'mock',
    // The policy every check here ran against.
    policyRank: 'primary',
    policy: { payer: P.carrier, memberId: P.memberId, planName: P.planName },
    scenario: Object.prototype.hasOwnProperty.call(SCENARIOS, patientId) ? patientId : null,
    checks: scenario.checks,
    visitVerifications: NO_VISIT_VERIFICATIONS.has(patientId) ? [] : (scenario.visitVerifications || VISIT_VERIFICATIONS()),
    // Mock until FrontRunner provides a read for the patient (spec contract gap 3).
    visitVerificationsSource: 'mock-awaiting-frontrunner',
    runOutcome: scenario.runOutcome,
    run: {
      active: { result: 'active', reason: null, supportReference: null, retryable: false, response: payerResponse(today, true) },
      notFound: {
        result: 'failed', reason: REASON_NOT_FOUND, failureCode: 'SUBSCRIBER_NOT_FOUND', supportReference: REF_NOT_FOUND, retryable: false,
        response: failedResponse(today, REASON_NOT_FOUND, REF_NOT_FOUND),
      },
      unavailable: {
        result: 'failed', reason: REASON_UNAVAILABLE, failureCode: 'ELIGIBILITY_FAILED', summary: SUMMARY_UNAVAILABLE,
        supportReference: REF_UNAVAILABLE, retryable: true,
        response: failedResponse(today, REASON_UNAVAILABLE, REF_UNAVAILABLE),
      },
      incomplete: {
        result: 'failed', reason: REASON_INCOMPLETE, failureCode: 'PATIENT_INSURANCE_INCOMPLETE', summary: SUMMARY_INCOMPLETE,
        supportReference: REF_INCOMPLETE, retryable: false,
        response: failedResponse(today, REASON_INCOMPLETE, REF_INCOMPLETE),
      },
    },
  };
}
