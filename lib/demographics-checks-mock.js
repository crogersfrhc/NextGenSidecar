// Demographic verification outcomes — PROTOTYPE MOCK ONLY, served only in the
// SALES DEMO (DEMOGRAPHICS_CHECK_DEMO=1; server.js). Otherwise the button runs
// the live check (lib/demographics-check-live.js).
// (Handoff "Demographic verification", 2026-12-06, step 3.) Every value here
// is SYNTHETIC and served with dataSource 'mock'. Nothing in this file calls
// athena, Orion or the FrontRunner platform, and nothing here is a real
// patient's data.
//
// What the next Demographic Verification run returns, by outcome, shaped
// after the platform (frhc-platform origin/development 0cd5e295e):
//   · verified   the vendor's returned identity — the six fields the website
//                compares (website/client/src/shared/lib/
//                demographics-check-response.ts: First Name, Last Name, Date
//                of Birth, Gender, Address, Phone; SSN deliberately left
//                out). The client derives "fields checked" and the
//                differences against the record on file, as the website
//                does — the platform returns neither.
//   · failed     a platform failure code (applications/services/
//                external-demographic-service/app/failure_contract.py) and a
//                support reference (the platform's correlation_id, which it
//                returns on failures only).
//
// Scenarios — launch the prototype with ?patientId=<id>. Any other id gets
// the default. Each scenario is the default patient with a different outcome:
//
//   (default)         verified, two differences (address and phone)
//   demo-match        verified, every returned field matches the record
//   demo-not-set-up   data-source access isn't set up for this client
//                     (credentials_not_configured) — every run
//   demo-unavailable  the first run in a session can't be completed
//                     (upstream_unavailable, Try again); later runs verify
//                     with two differences
//   demo-no-record    the data source has no matching record
//                     (no_record_found) — every run
//   demo-not-permitted   the user lacks the Real-Time Demographics role
//                        (insufficient_role) — every run
//   demo-module-off      the Demographics module is off for the client
//                        (module_inactive) — every run
//   demo-limit-reached   the freemium monthly allowance is used up
//                        (freemium_transaction_exhausted) — every run
// The last three are the platform's refusals in front of the vendor call
// (Craig 2026-12-06, gap 1): final, in the platform's words, no Try again.
//   demo-recalled        the platform answered from the stored check (the
//                        reverification recall): verified, two differences,
//                        recalled from the patient's seeded 2025-09-02 check;
//                        Run fresh check (forceRecheck) gets a fresh answer
//                        (Craig 2026-12-06, gap 2: copy V2)

// Support references: synthetic, in the 00000000-test-… range used by the
// eligibility mock, so they can never be mistaken for a real correlation id.
const REF_NOT_SET_UP = '00000000-test-4000-8000-0000000d1001';
const REF_UNAVAILABLE = '00000000-test-4000-8000-0000000d1002';
const REF_NO_RECORD = '00000000-test-4000-8000-0000000d1003';
const REF_NOT_PERMITTED = '00000000-test-4000-8000-0000000d1004';
// billing_gate.py's sentence, with a synthetic allowance.
// The recalled check's own time: the default patient's seeded Demographics
// check (RTV_SEED_HISTORY in public/js/app.js, 2025-09-02), so the stamp and
// history already agree with it. Synthetic.
const RECALLED_AT = '2025-09-02T14:30:00.000Z';
const LIMIT_MESSAGE = 'Your free monthly allowance of 25 Demographics Verification transactions is used up. Upgrade to continue.';

function onFileAddress(a) {
  if (!a) return '';
  return [a.line1, a.line2, a.city, a.state, a.postalCode].filter(Boolean).join(', ');
}

// The six fields as the record on file holds them (what a matching vendor
// answer would return).
function onFileIdentity(patient) {
  const name = (patient && patient.name) || {};
  const contact = (patient && patient.contact) || {};
  return {
    firstName: name.first || '',
    lastName: name.last || '',
    dateOfBirth: (patient && patient.dateOfBirth) || '',
    gender: (patient && patient.sex) || '',
    address: onFileAddress(patient && patient.address),
    phone: contact.mobilePhone || contact.homePhone || '',
  };
}

// Synthetic edits that make the default answer differ on address and phone.
function withDifferences(identity) {
  return {
    ...identity,
    address: identity.address ? identity.address.replace(/Lane/, 'Ln').replace(/Apt 3B/, 'Apt 3C') : '',
    phone: identity.phone ? identity.phone.replace(/\d{4}$/, '0198') : '',
  };
}

const SCENARIOS = {
  'demo-match': { outcome: 'match', times: null },
  'demo-not-set-up': { outcome: 'notSetUp', times: null },
  'demo-unavailable': { outcome: 'unavailable', times: 1, then: 'differences' },
  'demo-no-record': { outcome: 'noRecord', times: null },
  'demo-not-permitted': { outcome: 'notPermitted', times: null },
  'demo-module-off': { outcome: 'moduleOff', times: null },
  'demo-limit-reached': { outcome: 'limitReached', times: null },
  'demo-recalled': { outcome: 'recalled', times: null, fresh: 'differences' },
};

export const DEMOGRAPHICS_SCENARIO_IDS = Object.freeze(Object.keys(SCENARIOS));

// The demographicsCheck block for GET /api/patient/:patientId (mock).
// `run` is what a Demographic Verification run returns for each outcome;
// `runOutcome` is which one, { outcome, times, then, fresh } (times: how many
// runs `outcome` applies to, null = every run; then: the outcome after that;
// fresh: the outcome of a Run fresh check, which bypasses the recall).
export function buildDemographicsCheckMock(patientId, patient) {
  const identity = onFileIdentity(patient);
  const scenario = Object.prototype.hasOwnProperty.call(SCENARIOS, patientId) ? patientId : null;
  return {
    dataSource: 'mock',
    scenario,
    runOutcome: scenario ? { ...SCENARIOS[scenario] } : { outcome: 'differences', times: null },
    run: {
      differences: { result: 'verified', returned: withDifferences(identity) },
      match: { result: 'verified', returned: { ...identity } },
      recalled: { result: 'verified', returned: withDifferences(identity), recalled: true, checkedAt: RECALLED_AT },
      notSetUp: { result: 'failed', failureCode: 'credentials_not_configured', supportReference: REF_NOT_SET_UP },
      unavailable: { result: 'failed', failureCode: 'upstream_unavailable', supportReference: REF_UNAVAILABLE },
      noRecord: { result: 'failed', failureCode: 'no_record_found', supportReference: REF_NO_RECORD },
      notPermitted: { result: 'failed', failureCode: 'insufficient_role', supportReference: REF_NOT_PERMITTED },
      moduleOff: { result: 'failed', failureCode: 'module_inactive', supportReference: null },
      limitReached: { result: 'failed', failureCode: 'freemium_transaction_exhausted', supportReference: null, platformMessage: LIMIT_MESSAGE },
    },
  };
}
