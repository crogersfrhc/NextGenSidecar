// Insurance Discovery results — PROTOTYPE MOCK ONLY.
// (Handoff "Insurance Discovery results in the athena sidecar prototype",
// 2026-12-04, step 1; decisions Craig 2026-12-06, items 1–12, A and B.)
// Every value here is SYNTHETIC and served with dataSource 'mock'. Nothing in
// this file calls athena, Orion, discovery-service or the FrontRunner
// platform, and nothing here is a real patient's data.
//
// The result uses the PLATFORM's field names — the SPA's mapped
// InsuranceDiscoveryResponse (frhc-platform website
// shared/types/eligibility.ts at origin/staging ef00fdba0) — so the sidecar
// reads the same shape the portal's DiscoveryRunSummary does. `summary` and
// `conclusive` are derived here with ports of the platform's own
// discoverySummaryText / discoveryIsConclusive
// (features/patient-management/api/index.ts, same SHA), never hand-written.
//
// What the block holds, per mock patient:
//   · run    what the NEXT Run Discovery returns. `outcome` is the platform
//            route's answer (POST /api/StaffDiscovery/run-by-patient, FR-829:
//            result | failed | not_sent | not_permitted), or 'transport_error'
//            for a call that never got an answer (the portal's
//            describeServiceFailure toast; no result exists).
//              result               the mapped run summary
//              error                transport_error only: the catalogue's
//                                   title, message and reference
//              recorded             whether the platform keeps a record of
//                                   the run (decision B: a History row only
//                                   when it does)
//              frontRunnerAfterRun  FrontRunner's coverage after discovery
//                                   records what it found, per rank; null
//                                   when it changes nothing. The client
//                                   applies it on the post-run refresh
//                                   (step 3), the same FrontRunner-side
//                                   stand-in pattern as the ?ins= demo modes.
//   · runs   past discovery runs FrontRunner has on file, newest first. They
//            line up with the History seed (app.js RTV_SEED_HISTORY:
//            discovery ran 2025-12-10 and 2025-09-02). Not shown anywhere
//            yet — the Checks tab waits on spec question 3.
//
// Scenarios — launch the prototype with ?patientId=<id>. Any other id gets
// the default (found, matches athena):
//
//   disc-found-matches     found; athena matches FrontRunner on every row
//   disc-found-differs     found; FrontRunner's primary then differs from athena
//   disc-incomplete-found  found, but the search stopped early (item 10)
//   disc-none              every carrier answered "no" (conclusive)
//   disc-inconclusive      no coverage, one carrier errored; one result
//                          withheld as questionable, one carrier uncounted
//   disc-incomplete        rate-limited before every carrier answered
//   disc-no-carriers       discovery found no carrier to query
//   disc-no-answer         the route answered `failed` (recorded, reference)
//   disc-not-sent          the route answered `not_sent` (no record)
//   disc-not-permitted     the route answered `not_permitted` (no record)
//   disc-failed            the call itself failed (Temporarily unavailable)
//   disc-no-active         no active FrontRunner policy on file (no guard);
//                          the run itself is the default

const REF_PREFIX = '00000000-test-4000-8000-0000000d';
const ref = (n) => REF_PREFIX + String(n).padStart(4, '0');

// ---- Ports of the platform's derivations (do not reword) ------------------

// discoveryIsConclusive (api/index.ts at ef00fdba0).
export function discoveryIsConclusive(run) {
  return (
    !run.partialResult &&
    !run.rateLimited &&
    run.payersChecked !== 0 &&
    !(run.coveragesFound === 0 && (run.payersError ?? 0) > 0)
  );
}

// discoverySummaryText (api/index.ts at ef00fdba0), word for word.
export function discoverySummaryText(run) {
  const checked = run.payersChecked;
  const errored = run.payersError ?? 0;
  const carriers =
    checked == null
      ? ''
      : ` across ${checked} carrier${checked === 1 ? '' : 's'} searched`;
  if (run.partialResult || run.rateLimited) {
    const why = run.rateLimited ? 'rate-limited' : 'cut short by the time budget';
    return `Search incomplete (${why}) — ${run.coveragesFound} coverage option(s) confirmed so far${carriers}. Re-run before treating this as "no coverage".`;
  }
  if (run.hasActiveCoverage || run.coveragesFound > 0) {
    return `Found ${run.coveragesFound} active coverage option(s)${carriers}.`;
  }
  if (checked === 0) {
    return "No carriers were searched — discovery found no carrier to query for this patient. Check the patient's address, date of birth, and the client's discovery configuration.";
  }
  if (errored > 0) {
    if (checked != null && errored >= checked) {
      return `No carrier returned a usable answer — all ${checked} carrier${checked === 1 ? '' : 's'} errored. This says nothing about the patient's coverage; re-run.`;
    }
    return `No coverage confirmed${carriers}, but ${errored} did not respond (error) — not a conclusive "no coverage". Re-run to cover the gap.`;
  }
  return `No active coverage found${carriers}.`;
}

// discoveryOutcomeText (api/discovery-lane.ts at ef00fdba0): the summary for
// a route answer that carries no search result.
export const DISCOVERY_OUTCOME_TEXT = Object.freeze({
  failed: 'Discovery failed. No coverage answer was returned.',
  not_sent: 'Discovery was not sent. No coverage answer was returned.',
  not_permitted: 'Discovery not permitted.',
});

// describeServiceFailure's general bucket for action "insurance discovery"
// (shared/lib/service-status.ts at ef00fdba0) — decision 9.
const TRANSPORT_TITLE = 'Temporarily unavailable';
const TRANSPORT_MESSAGE =
  "We couldn't complete insurance discovery just now, and the problem has been logged for us to look at. Try again shortly.";

// ---- Synthetic carriers ---------------------------------------------------
// Test carrier names. Reasons are the ones observed in the portal on
// 2026-12-04 (spec section 1) — labels only, no patient values.
const NO_MATCH = [
  { payerName: 'Test Medicaid Plan A', reason: 'Subscriber record absent', source: 'state_coverage', responseTimeMs: 840 },
  { payerName: 'Test Commercial Carrier B', reason: 'Subscriber identifier missing/invalid', source: 'historical_coverage', responseTimeMs: 1210 },
  { payerName: 'Test Medicare Advantage C', reason: 'Provider identifier missing/invalid', source: 'state_coverage', responseTimeMs: 960 },
  { payerName: 'Test Regional Carrier D', reason: 'Provider cannot submit inquiries', source: 'state_coverage', responseTimeMs: 700 },
  { payerName: 'Test National Carrier E', reason: 'Subscriber record absent', source: 'historical_coverage', responseTimeMs: 1530 },
].map((c) => ({ ...c, status: 'not_found' }));
const ERRORED = {
  payerName: 'Test Exchange Carrier F', status: 'error',
  reason: 'EES returned invalid response body (HTTP 200)', source: 'state_coverage', responseTimeMs: 4020,
};

// The confirmed coverage for a found run: the patient's own policy of that
// rank (so the default run matches what FrontRunner and athena already hold),
// with `override` for a scenario whose found values differ. Found via, state
// and confidence are synthetic (Craig 2026-12-06, S3): the primary is found
// via state coverage at 94%, the secondary via historical coverage at 81%, so
// both "Found via" values seen in the portal appear.
function foundCoverage(patient, override, rank = 'primary') {
  const pol = (patient && patient.insurance && patient.insurance[rank]) || {};
  const secondary = rank === 'secondary';
  return {
    // No primary on file (the self-pay patient): a synthetic test policy.
    payerName: pol.payer || 'Test Commercial Carrier H',
    planName: pol.planName || 'Test PPO Plan',
    memberId: pol.memberId || 'TST00012345',
    coverageType: pol.insuranceType || 'PPO',
    status: 'active',
    source: secondary ? 'historical_coverage' : 'state_coverage',
    tier: rank,
    state: 'TX',
    confidenceScore: secondary ? 0.81 : 0.94,
    cobOrder: secondary ? 2 : 1,
    ...(override || {}),
  };
}

// Assemble one mapped result the way mapDiscoveryPayload does: counts in,
// status / conclusive / summary derived.
function result(n, parts) {
  const discoveredPayers = parts.discoveredPayers || [];
  const searchedPayers = parts.searchedPayers || [];
  const base = {
    runReference: ref(n),
    laneOutcome: 'result',
    transactionId: 'test-txn-' + n,
    traceId: 'test-trace-' + n,
    coveragesFound: discoveredPayers.length,
    discoveredPayers,
    searchedPayers,
    payersChecked: parts.payersChecked,
    payersVerified: discoveredPayers.length,
    payersNegative: parts.payersNegative ?? null,
    payersError: parts.payersError ?? 0,
    durationMs: parts.durationMs ?? 4800,
    rulesTriggered: parts.rulesTriggered || [],
    partialResult: !!parts.partialResult,
    rateLimited: !!parts.rateLimited,
    cancelledCandidateCount: parts.cancelledCandidateCount || 0,
    questionableFiltered: parts.questionableFiltered || 0,
    hasActiveCoverage: discoveredPayers.length > 0,
  };
  base.conclusive = discoveryIsConclusive(base);
  base.status = base.coveragesFound > 0 || base.conclusive ? 'success' : 'partial';
  base.summary = discoverySummaryText(base);
  return base;
}

// A route answer with no search result (FR-829 lane): the platform keeps
// the mapped empty payload plus these fields.
function laneAnswer(outcome, runReference) {
  return {
    runReference,
    laneOutcome: outcome,
    status: 'failure',
    conclusive: false,
    summary: DISCOVERY_OUTCOME_TEXT[outcome],
    coveragesFound: 0,
    discoveredPayers: [],
    searchedPayers: [],
    payersChecked: null,
    payersVerified: null,
    payersNegative: null,
    payersError: null,
    durationMs: null,
    rulesTriggered: [],
    partialResult: false,
    rateLimited: false,
    cancelledCandidateCount: 0,
    questionableFiltered: 0,
  };
}

function resultRun(res, frontRunnerAfterRun) {
  return { outcome: 'result', result: res, error: null, recorded: true, frontRunnerAfterRun: frontRunnerAfterRun || null };
}

// Found, matches athena: every active policy the patient has — primary and
// secondary (Craig 2026-12-06, S1) — plus 5 clean no-matches (7 carriers for
// the default patient). A patient with no secondary gets the primary only.
function defaultRun(patient) {
  const found = [foundCoverage(patient)];
  if (patient && patient.insurance && patient.insurance.secondary) found.push(foundCoverage(patient, null, 'secondary'));
  return resultRun(result(1001, {
    discoveredPayers: found,
    searchedPayers: NO_MATCH,
    payersChecked: found.length + NO_MATCH.length,
    payersNegative: NO_MATCH.length,
  }));
}

// Synthetic replacement values for disc-found-differs (test IDs only).
const DIFFERS_MEMBER_ID = 'XJT884599001';
const DIFFERS_GROUP = 'GRP-44990';

const SCENARIOS = {
  // The default run, for a patient whose simulated athena values match
  // FrontRunner's on every row (see `athenaSimulated` below).
  'disc-found-matches': (patient) => defaultRun(patient),
  'disc-found-differs': (patient) => resultRun(
    result(1002, {
      discoveredPayers: [foundCoverage(patient, { memberId: DIFFERS_MEMBER_ID })],
      searchedPayers: NO_MATCH,
      payersChecked: 6,
      payersNegative: 5,
    }),
    // Discovery records the found policy in FrontRunner, so FrontRunner's
    // primary now holds the new member ID and group — athena does not.
    { primary: { memberId: DIFFERS_MEMBER_ID, groupNumber: DIFFERS_GROUP } },
  ),
  // Stopped by the time budget after one carrier confirmed coverage: 6
  // counted, 1 found, 3 itemized no-matches, 2 cancelled in flight (the
  // uncounted-carriers note shows 2).
  'disc-incomplete-found': (patient) => resultRun(result(1003, {
    discoveredPayers: [foundCoverage(patient)],
    searchedPayers: NO_MATCH.slice(0, 3),
    payersChecked: 6,
    payersNegative: 3,
    partialResult: true,
    cancelledCandidateCount: 2,
    durationMs: 20000,
  })),
  'disc-none': () => resultRun(result(1004, {
    searchedPayers: NO_MATCH.concat([{ ...NO_MATCH[0], payerName: 'Test Workers Comp Carrier G' }]),
    payersChecked: 6,
    payersNegative: 6,
  })),
  // 6 counted: 4 no-matches + 1 errored itemized, 1 counted but not itemized;
  // one result withheld as questionable (decision 8, A and B).
  'disc-inconclusive': () => resultRun(result(1005, {
    searchedPayers: NO_MATCH.slice(0, 4).concat([ERRORED]),
    payersChecked: 6,
    payersNegative: 5,
    payersError: 1,
    questionableFiltered: 1,
    rulesTriggered: ['test-rule-state-medicaid-first'],
  })),
  'disc-incomplete': () => resultRun(result(1006, {
    searchedPayers: NO_MATCH.slice(0, 3),
    payersChecked: 6,
    payersNegative: 3,
    rateLimited: true,
    cancelledCandidateCount: 3,
  })),
  'disc-no-carriers': () => resultRun(result(1007, {
    payersChecked: 0,
    payersNegative: 0,
    durationMs: 310,
  })),
  // The route recorded the submission, then got no answer: `failed`, with
  // the run reference (decision A). Recorded, so a History row (decision B).
  'disc-no-answer': () => ({ outcome: 'failed', result: laneAnswer('failed', ref(1008)), error: null, recorded: true, frontRunnerAfterRun: null }),
  // Not sent (S2): refused before anything reached a carrier (the record did
  // not save in time, or the viewer address was unreadable). Carries a
  // reference here; no record, so no History row (decision B).
  'disc-not-sent': () => ({ outcome: 'not_sent', result: laneAnswer('not_sent', ref(1009)), error: null, recorded: false, frontRunnerAfterRun: null }),
  // Refused before anything happens: no record, no reference.
  'disc-not-permitted': () => ({ outcome: 'not_permitted', result: laneAnswer('not_permitted', null), error: null, recorded: false, frontRunnerAfterRun: null }),
  // The call never got an answer: no result exists; whether a record exists
  // is unknown, so no History row (decision B).
  'disc-failed': () => ({
    outcome: 'transport_error',
    result: null,
    error: { title: TRANSPORT_TITLE, message: TRANSPORT_MESSAGE, reference: ref(1010), canRetry: true },
    recorded: false,
    frontRunnerAfterRun: null,
  }),
  'disc-no-active': (patient) => defaultRun(patient),
};

export const DISCOVERY_SCENARIO_IDS = Object.freeze(Object.keys(SCENARIOS));

// disc-no-active: FrontRunner's policies all ended before today, so nothing
// active is on file (decision 5: termination date before today). Returns a
// copy; never mutates the shared mock patient.
export function discoveryScenarioPatient(patientId, patient) {
  if (patientId !== 'disc-no-active' || !patient) return patient;
  const copy = JSON.parse(JSON.stringify(patient));
  const ended = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  ['primary', 'secondary'].forEach((rank) => {
    if (copy.insurance && copy.insurance[rank]) copy.insurance[rank].terminationDate = ended;
  });
  return copy;
}

// Past runs on file (newest first), matching the History seed's discovery
// dates. Both found NO coverage (Craig 2026-12-06, S4): the patient's
// policies start 2026-01-01, after both runs. Summary text derived like any
// other run.
function pastRuns() {
  return [
    { id: 'disc-run-1210', ranAt: '2025-12-10T10:42:00', payersChecked: 5, payersNegative: 5 },
    { id: 'disc-run-0902', ranAt: '2025-09-02T09:15:00', payersChecked: 4, payersNegative: 4 },
  ].map((r, i) => {
    const res = result(900 + i, {
      searchedPayers: NO_MATCH.slice(0, r.payersNegative),
      payersChecked: r.payersChecked,
      payersNegative: r.payersNegative,
    });
    return { id: r.id, ranAt: r.ranAt, outcome: 'result', result: res };
  });
}

// Simulated athena stand-ins per scenario (mock mode only): athena's value
// for a field, by rank. The default mock keeps a deliberate primary
// group-number mismatch (app.js buildInsuranceDefs), so "matches athena" is
// reached only here, where athena holds FrontRunner's own group number.
function athenaSimulatedFor(patientId, patient) {
  if (patientId !== 'disc-found-matches') return null;
  const pol = patient && patient.insurance && patient.insurance.primary;
  return pol ? { primary: { groupNumber: pol.groupNumber } } : null;
}

// The discovery block for GET /api/patient/:patientId (mock).
export function buildDiscoveryMock(patientId, patient) {
  const isScenario = Object.prototype.hasOwnProperty.call(SCENARIOS, patientId);
  const run = isScenario ? SCENARIOS[patientId](patient) : defaultRun(patient);
  return {
    dataSource: 'mock',
    scenario: isScenario ? patientId : null,
    run,
    runs: pastRuns(),
    athenaSimulated: athenaSimulatedFor(patientId, patient),
  };
}
