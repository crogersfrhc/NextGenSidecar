// Eligibility — the LIVE lane (Craig 2026-12-07, eligibility contract gap 1:
// "Build a live lane, copy V2"). Runs the check as the platform's V2 athena
// embed does today (frhc-platform origin/development 0cd5e295e,
// website/client/src/features/athena-embed/context/EmbedChecksContext.tsx
// case "eligibility" → patient-management/api/index.ts checkEligibility):
//
//   1. the athena patient's MRN from the Orion summary (as the demographics
//      lane — lib/demographics-check-live.js)
//   2. FRHC's Patient.PatientID for (clientId, MRN) — resolveFrhcPatient
//   3. the patient's FrontRunner policies — fetchFrhcInsurance, the
//      allow-listed GetPatientInsurance (not terminated before today) — and
//      the policy V2's embed pins by default: buildEligibilityCoverageOptions'
//      isPrimary (Priority ascending, then the newest PatientInsuranceID; the
//      first in effect TODAY, else the first). Spec issue 1, Craig
//      2026-12-07: "Pin the primary, like V2" (no dropdown — the prototype
//      checks the primary only). A failed read or no policy pins nothing, as
//      in V2 (the Action then applies its own rule, FR-1340).
//   4. eligibilityCheckByPatient with client_id, patient_id, date_of_service,
//      service_type_codes ["30"], patient_insurance_id when pinned, and the
//      forceRecheck KEY only when true (Run fresh check)
//
// DIFFERENCES FROM V2's EMBED, ruled by Craig 2026-12-07:
//   · date_of_service is the prototype's date-of-service picker's date; V2's
//     embed sends today (todayLocalDateString).
//   · the 30-day re-run confirm stays in front of a live check (client side);
//     V2's embed has none.
//
// The answer is read with V2's normalizeEligibilityCheckResult defaults
// (shared/domains/patient-verification-domain/eligibility-result.ts) and its
// didNotVerify rule. Only the headline fields go back to the caller:
// technicalDetail (PHI-tainted, never rendered or logged in V2),
// eligibilityRequestId (the raw 270/271 key — staff only) and the 271 detail
// tree (subscriber identity) are dropped here.
//
// The sales demo never comes here: with the demo switch on the server serves
// lib/eligibility-checks-mock.js (V2's demo mode — canned, nothing sent).
//
// NOT YET RUN AGAINST THE REAL PLATFORM (2026-12-07): verified only against a
// fake Hasura (tests/server/athena-eligibility-check-live.test.mjs). A real
// run calls the payer, may be billed, and records a check. The patient and
// client pins are the demographics lane's — PROTOTYPE-ONLY scaffolding, never
// to be moved to V2 (gap 4, Craig 2026-12-06).
//
// PHI: nothing here logs a value, an error message or a response body — only
// codes and request ids.

import { LIVE_TEXTS as DEMO_TEXTS, gql } from './demographics-check-live.js';

// Copied VERBATIM from frhc-platform applications/hasura/metadata/
// query_collections.yaml (origin/development 0cd5e295e).
export const ELIGIBILITY_TEXTS = {
  OrionPatientData: DEMO_TEXTS.OrionPatientData,
  GetPatientRegistry: DEMO_TEXTS.GetPatientRegistry,
  GetPatientInsurance: `query GetPatientInsurance ($patientId: bigint!, $clientId: Int!, $filter: PatientInsurance_bool_exp!, $limit: Int!, $offset: Int!) {
  PatientInsurance(where: {PatientID:{_eq:$patientId},ClientID:{_eq:$clientId},SoftDelete:{_eq:false},_and:[$filter]}, order_by: [{Priority:asc},{PatientInsuranceID:asc}], limit: $limit, offset: $offset) {
    ... PatientInsuranceCore
    InsurancePlanID
    LastVerifiedAt
  }
  total: PatientInsurance_aggregate(where: {PatientID:{_eq:$patientId},ClientID:{_eq:$clientId},SoftDelete:{_eq:false},_and:[$filter]}) {
    aggregate {
      count
    }
  }
}
fragment PatientInsuranceCore on PatientInsurance {
  PatientInsuranceID
  CertificateNumber
  EffectiveDate
  TerminationDate
  Priority
  StatusID
  insurance_plan {
    Name
    PlanCode
    Mnemonic
    PayerNumber
    TradingPartnerID
  }
  PatientInsuranceDetails(order_by: {PatientInsuranceDetailID:desc}, limit: 1) {
    GroupNumber
    PlanName
    RelationshipToSubscriberID
  }
  PatientInsurancePersons(order_by: {PatientInsurancePersonID:desc}, limit: 1) {
    FirstName
    LastName
    State
  }
}
`,
  EligibilityCheckByPatient: `mutation EligibilityCheckByPatient ($input: EligibilityCheckByPatientInput!) {
  eligibilityCheckByPatient(input: $input) {
    success
    data
    error
  }
}
`,
};

// V2's eligibility failure catalogue keys (shared/lib/service-status.ts
// ELIGIBILITY_FAILURES, mirroring action-handler common/eligibility_failures.py).
// Any other code is not in the catalogue: V2 shows its generic bucket.
export const ELIGIBILITY_FAILURE_CODES = new Set([
  'SUBSCRIBER_NOT_FOUND', 'SUBSCRIBER_INFO_MISMATCH', 'PROVIDER_NOT_ELIGIBLE', 'DATE_OF_SERVICE_INVALID',
  'REQUIRED_DATA_MISSING', 'AUTHORIZATION_REQUIRED', 'PAYER_REJECTED', 'PAYER_TIMEOUT', 'PAYER_UNAVAILABLE',
  'UNKNOWN_PLUGIN_NAME', 'PAYER_NOT_CONFIGURED', 'PAYER_INACTIVE', 'REQUEST_INVALID', 'staff_trail_unavailable',
  'RATE_LIMITED', 'COVERAGE_NOT_ACTIVE', 'COVERAGE_NOT_CONFIRMED', 'ELIGIBILITY_FAILED', 'PATIENT_NO_INSURANCE',
  'PATIENT_INSURANCE_INCOMPLETE', 'PATIENT_DEMOGRAPHICS_INCOMPLETE', 'function_access_denied',
  'CLIENT_PROVIDER_NPI_MISSING', 'REQUESTER_UNIDENTIFIED', 'SEARCH_ONLY_NOT_OFFERED',
  'SEARCH_ONLY_BIRTH_DATE_MISMATCH',
]);
// Not in V2's catalogue: the client shows the generic "Temporarily
// unavailable" bucket for it.
export const UNLISTED_FAILURE = 'unlisted';
const NO_KEPT_MESSAGES = new Set();

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// The Action's input, as checkEligibility builds it.
export function eligibilityInput({ clientId, frhcPatientId, dateOfService, patientInsuranceId = null, forceRecheck = false }) {
  return {
    client_id: clientId,
    patient_id: String(frhcPatientId),
    date_of_service: dateOfService,
    service_type_codes: ['30'],
    ...(patientInsuranceId ? { patient_insurance_id: String(patientInsuranceId) } : {}),
    ...(forceRecheck === true ? { forceRecheck: true } : {}),
  };
}

// V2's embed (athena-embed/lib/eligibility-coverages.ts and
// coverage-diff.ts frhcPlanName), for the one policy it pins by default.
const trimOrNull = (v) => {
  const t = v == null ? '' : String(v).trim();
  return t || null;
};
function rankLabel(priority) {
  if (priority === 1) return 'Primary';
  if (priority === 2) return 'Secondary';
  if (priority === 3) return 'Tertiary';
  if (typeof priority === 'number') return `Priority ${priority}`;
  return 'Coverage';
}
function planName(row) {
  const d = (row.PatientInsuranceDetails || [])[0];
  return trimOrNull(d && d.PlanName) || trimOrNull(row.insurance_plan && row.insurance_plan.Name);
}
function compareIdDesc(a, b) {
  if (a.length !== b.length) return b.length - a.length;
  return a < b ? 1 : a > b ? -1 : 0;
}
export function localDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// Returns { patientInsuranceId, label } or null. Only ids, priority, dates
// and the plan name are read; the rest of the allow-listed document (the
// subscriber's name, member id) is never kept.
// `today` is the local date (todayLocalDateString); the terminated-before-
// today filter uses the UTC date, as fetchFrhcInsurance's isPastDate does.
export function defaultCoverage(rows, today, utcToday = today) {
  const pinnable = (rows || [])
    .map((r) => ({
      id: r.PatientInsuranceID == null ? null : String(r.PatientInsuranceID),
      priority: typeof r.Priority === 'number' ? r.Priority : null,
      effective: r.EffectiveDate == null ? null : String(r.EffectiveDate),
      termination: r.TerminationDate == null ? null : String(r.TerminationDate),
      plan: planName(r),
    }))
    .filter((r) => r.id && !(r.termination && r.termination < utcToday));
  if (!pinnable.length) return null;
  pinnable.sort((a, b) => {
    const pa = a.priority == null ? Infinity : a.priority;
    const pb = b.priority == null ? Infinity : b.priority;
    if (pa !== pb) return pa < pb ? -1 : 1;
    return compareIdDesc(a.id, b.id);
  });
  const inEffect = (r) => (r.effective === null || r.effective <= today) && (r.termination === null || r.termination >= today);
  const primary = pinnable.find(inEffect) || pinnable[0];
  const labelOf = (r) => `${rankLabel(r.priority)} \u2014 ${r.plan || 'Unknown plan'}`;
  const same = pinnable.filter((r) => labelOf(r) === labelOf(primary)).length;
  const label = same > 1
    ? `${labelOf(primary)} (${primary.effective ? `effective ${primary.effective}` : 'no effective date'})`
    : labelOf(primary);
  return { patientInsuranceId: primary.id, label };
}

// readRecalledBlock (shared/lib/recalled-check.ts).
function readRecalled(data) {
  if (!data || typeof data !== 'object') return null;
  let raw = data.recalled;
  if (raw == null && data.data && typeof data.data === 'object') raw = data.data.recalled;
  if (!raw || typeof raw !== 'object') return null;
  return { recalled: raw.recalled === true, checkedAt: typeof raw.checkedAt === 'string' ? raw.checkedAt : null };
}

function money(v) {
  return v === undefined ? null : v;
}

// normalizeEligibilityCheckResult's defaults, headline fields only.
export function headline(raw) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const payerName = d.detail && d.detail.payer && typeof d.detail.payer.name === 'string' ? d.detail.payer.name : null;
  return {
    status: d.status ?? 'failure',
    coverageStatus: d.coverageStatus ?? 'Unknown',
    planType: d.planType ?? '',
    networkStatus: d.networkStatus ?? '',
    effectiveDate: d.effectiveDate ?? '',
    terminationDate: d.terminationDate ?? null,
    copay: money(d.copay),
    deductibleRemaining: money(d.deductibleRemaining),
    outOfPocketRemaining: money(d.outOfPocketRemaining),
    summary: d.summary ?? '',
    supportReference: d.supportReference ?? null,
    payerName,
  };
}

// didNotVerify (check-verification): a status other than success, or a
// coverage status that is empty, "unverified" or "unknown".
export function didNotVerify(h) {
  if (h.status !== 'success') return true;
  const c = String(h.coverageStatus || '').trim().toLowerCase();
  return !c || c === 'unverified' || c === 'unknown';
}

function failed(code, reference) {
  return { result: 'failed', failureCode: code, supportReference: reference || null };
}
function fromCallError(r) {
  const code = ELIGIBILITY_FAILURE_CODES.has(r.error.code) ? r.error.code : UNLISTED_FAILURE;
  return failed(code, r.error.correlationId || r.requestId);
}

/**
 * Run one live eligibility check. Returns one outcome:
 *   { result: 'verified', ...headline, coverageLabel, checkedAt, recalled }
 *   { result: 'not_verified', ...headline, coverageLabel, checkedAt, recalled }
 *   { result: 'failed', failureCode, supportReference, coverageLabel? }
 * coverageLabel is the pinned policy ("Primary — <plan>"), or null when
 * nothing was pinned (the platform chose).
 *   { result: 'not_connected', reason }   (setup missing; nothing was sent)
 *   { result: 'not_matched', reason }     (no MRN / no FRHC patient; no payer call)
 */
export async function runLiveEligibilityCheck({ env, tokenProvider, fetchImpl = fetch, now = () => new Date(), dateOfService, forceRecheck = false }) {
  if (!tokenProvider || !tokenProvider.enabled()) return { result: 'not_connected', reason: 'no_token' };
  const clientId = Number(env.clientId);
  if (!env.clientId || !Number.isInteger(clientId)) return { result: 'not_connected', reason: 'no_client_id' };
  if (!ISO_DATE.test(String(dateOfService || ''))) return failed('DATE_OF_SERVICE_INVALID', null);
  const token = await tokenProvider.getIdToken();
  if (!token.ok) return failed(UNLISTED_FAILURE, null);
  const base = { hasuraOrigin: env.hasuraOrigin, idToken: token.idToken, fetchImpl, texts: ELIGIBILITY_TEXTS, keepMessageCodes: NO_KEPT_MESSAGES };

  // 1. The MRN, from the Orion summary.
  const summary = await gql({ ...base, operationName: 'OrionPatientData', variables: { patient_id: String(env.athenaPatientId), include: ['summary'] } });
  if (!summary.ok) return fromCallError(summary);
  const sumData = summary.data.orionPatientData;
  if (!sumData || sumData.success === false || !sumData.data || !sumData.data.summary) return failed(UNLISTED_FAILURE, summary.requestId);
  const mrn = String(sumData.data.summary.mrn || '').trim();
  if (!mrn) return { result: 'not_matched', reason: 'no_mrn' };

  // 2. FRHC's PatientID for (clientId, MRN).
  const reg = await gql({
    ...base,
    operationName: 'GetPatientRegistry',
    variables: { where: { ClientID: { _eq: clientId }, MedicalRecordNumber: { _eq: mrn } }, limit: 1, offset: 0, orderBy: [{ PatientID: 'asc' }] },
  });
  if (!reg.ok) return fromCallError(reg);
  const row = (reg.data.Patient || [])[0];
  if (!row) return { result: 'not_matched', reason: 'no_match' };

  // 3. The policy V2's embed pins (spec issue 1). A failed or incomplete
  // read pins nothing, as V2's picker does.
  const today = localDate(now());
  const cov = await gql({
    ...base,
    operationName: 'GetPatientInsurance',
    variables: {
      patientId: row.PatientID,
      clientId,
      filter: { _or: [{ TerminationDate: { _is_null: true } }, { TerminationDate: { _gte: now().toISOString().slice(0, 10) } }] },
      limit: 500,
      offset: 0,
    },
  });
  const total = cov.ok && cov.data.total && cov.data.total.aggregate ? cov.data.total.aggregate.count : null;
  const pin = cov.ok && total != null && total <= 500 ? defaultCoverage(cov.data.PatientInsurance, today, now().toISOString().slice(0, 10)) : null;

  // 4. The check.
  const chk = await gql({
    ...base,
    operationName: 'EligibilityCheckByPatient',
    variables: {
      input: eligibilityInput({ clientId, frhcPatientId: row.PatientID, dateOfService, patientInsuranceId: pin && pin.patientInsuranceId, forceRecheck }),
    },
  });
  if (!chk.ok) return { ...fromCallError(chk), coverageLabel: pin ? pin.label : null };
  const out = chk.data.eligibilityCheckByPatient;
  // checkEligibility: success false is ELIGIBILITY_FAILED (its error text is
  // never shown).
  if (!out || !out.success) return failed('ELIGIBILITY_FAILED', chk.requestId);
  const h = headline(out.data);
  const rec = readRecalled(out.data);
  const recalled = !!(rec && rec.recalled);
  return {
    result: didNotVerify(h) ? 'not_verified' : 'verified',
    ...h,
    coverageLabel: pin ? pin.label : null,
    checkedAt: recalled && rec.checkedAt ? rec.checkedAt : now().toISOString(),
    recalled,
  };
}
