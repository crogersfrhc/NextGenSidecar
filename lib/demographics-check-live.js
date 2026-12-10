// Demographic verification — the LIVE lane (handoff 2026-12-06, step 3;
// Craig 2026-12-06: copy V2). Runs the check exactly as the platform's V2
// athena embed does today (frhc-platform origin/development 0cd5e295e,
// website/client/src/features/athena-embed/context/EmbedChecksContext.tsx
// case "demographics", lib/demographics-check-payload.ts):
//
//   1. the athena patient's MRN from the Orion summary
//      (orionPatientData, include ["summary"] — the only read that carries
//      it; ehr-embed/api/orion-patient-api.ts)
//   2. FRHC's Patient.PatientID for (clientId, MRN) — resolveFrhcPatient
//      (ehr-embed/api/frhc-patient-api.ts), via GetPatientRegistry
//   3. the canonical demographics — getDemographics (GetPatientDemographics,
//      the same read the portal's Demographics tab uses): cell phone, else
//      home; the address joined "line 1, line 2, city, state, zip"
//   4. Person / Address built as buildDemographicsCheckPersonAddress does
//      (shared/lib/demographics-check-person-address.ts): NO SSN key; the
//      MRN as trace and account number; RegMasterID 0
//   5. checkDemographicsExternal with patient_id (the reverification recall)
//      and one idempotency key per submit
//
// The sales demo never comes here: with DEMOGRAPHICS_CHECK_DEMO=1 the server
// serves lib/demographics-checks-mock.js instead (V2's demo mode,
// athena-embed/lib/demo-mode.ts: canned results, no vendor called, nothing
// stored).
//
// NOT YET RUN AGAINST THE REAL PLATFORM (2026-12-06): verified only against
// a fake Hasura (tests/server/athena-demographics-check-live.test.mjs). A
// real run needs a Hasura token and DEMOGRAPHICS_CHECK_CLIENT_ID, sends the
// pinned demo patient to the vendor, may be billed, and records a check.
// The patient and client pins are prototype-only scaffolding: never move
// them to V2, which takes both from the launch (gap 4, Craig 2026-12-06).
// The recall (Craig 2026-12-06, gap 2: copy V2): a verified outcome carries
// `recalled` and the recalled check's own time; "Run fresh check" re-runs
// with forceRecheck true (V2's RecalledCheckNote / EmbedChecksContext).
//
// PHI: the patient's identity goes only to the platform and back to the
// caller. Nothing here logs a value, an error message (a GraphQL error can
// echo the variables) or a response body — only codes and request ids.

import { randomUUID } from 'node:crypto';

// Copied VERBATIM from frhc-platform applications/hasura/metadata/
// query_collections.yaml (origin/development 0cd5e295e). Allow-list matching
// is on query TEXT, so any drift is rejected as "query is not allowed".
export const LIVE_TEXTS = {
  OrionPatientData: `mutation OrionPatientData ($patient_id: String!, $include: [String!]!, $window_start: String, $window_end: String) {
  orionPatientData(patient_id: $patient_id, include: $include, window_start: $window_start, window_end: $window_end) {
    success
    data
    error
  }
}
`,
  GetPatientRegistry: `query GetPatientRegistry ($where: Patient_bool_exp!, $limit: Int!, $offset: Int!, $orderBy: [Patient_order_by!], $currentCoverageWhere: PatientInsurance_bool_exp! = {}, $historicalCoverageWhere: PatientInsurance_bool_exp! = {}, $includeCoverageSummary: Boolean! = false, $includeInactiveCoverage: Boolean! = false, $includeReverification: Boolean! = true) {
  Patient(where: $where, limit: $limit, offset: $offset, order_by: $orderBy) {
    PatientID
    MedicalRecordNumber
    ClientID
    CurrentCoverage: PatientInsurances(where: $currentCoverageWhere, order_by: [{Priority:asc},{PatientInsuranceID:desc}], limit: 1) @include(if: $includeCoverageSummary) {
      PatientInsuranceID
      EffectiveDate
      TerminationDate
      insurance_plan {
        Name
      }
    }
    StoredCoverage: PatientInsurances(where: {SoftDelete:{_eq:false}}, order_by: [{Priority:asc},{PatientInsuranceID:desc}], limit: 1) @include(if: $includeCoverageSummary) {
      PatientInsuranceID
      EffectiveDate
      TerminationDate
      insurance_plan {
        Name
      }
    }
    HistoricalCoverage: PatientInsurances(where: $historicalCoverageWhere, order_by: [{TerminationDate:desc},{PatientInsuranceID:desc}], limit: 1) @include(if: $includeInactiveCoverage) {
      insurance_plan {
        Name
      }
    }
    person {
      FirstName
      LastName
      DateOfBirth
      Gender
      PersonAddresses(limit: 1, order_by: {PersonAddressID:desc}) {
        CellPhone
        HomePhone
        Email
      }
      PersonDemographicChecks(where: {_or:[{Successful:{_eq:true}},{Successful:{_is_null:true}}]}, limit: 1, order_by: {CreateDate:desc}) {
        CreateDate
      }
    }
    PatientInsurances(where: {SoftDelete:{_eq:false}}, order_by: {Priority:asc}) @include(if: $includeReverification) {
      PatientInsuranceID
      Priority
      TerminationDate
      LastVerifiedAt
      insurance_plan {
        Name
        TradingPartnerID
      }
    }
    Visits(where: {DeletedDate:{_is_null:true}}, limit: 1, order_by: [{AdmitDate:desc},{VisitID:desc}]) {
      AdmitDate
    }
  }
  Patient_aggregate(where: $where) {
    aggregate {
      count
    }
  }
}
`,
  GetPatientDemographics: `query GetPatientDemographics ($patientId: bigint!) {
  Patient_by_pk(PatientID: $patientId) {
    PatientID
    MedicalRecordNumber
    ClientID
    person {
      FirstName
      MiddleName
      LastName
      DateOfBirth
      Gender
      PersonAddresses(limit: 1, order_by: {PersonAddressID:desc}) {
        AddressLine1
        AddressLine2
        City
        State
        Zip
        CellPhone
        HomePhone
        Email
      }
    }
    Visits(where: {DeletedDate:{_is_null:true}}, limit: 1, order_by: [{AdmitDate:desc},{VisitID:desc}]) {
      AdmitDate
    }
  }
}
`,
  CheckDemographicsExternal: `mutation CheckDemographicsExternal ($Person: PersonInput!, $Address: AddressInput!, $CustomerTraceNumber: String, $AccountNumber: String, $DateOfService: timestamptz, $RegMasterID: Int, $patient_id: bigint, $forceRecheck: Boolean, $idempotencyKey: String) {
  checkDemographicsExternal(Person: $Person, Address: $Address, CustomerTraceNumber: $CustomerTraceNumber, AccountNumber: $AccountNumber, DateOfService: $DateOfService, RegMasterID: $RegMasterID, patient_id: $patient_id, forceRecheck: $forceRecheck, idempotencyKey: $idempotencyKey) {
    Status
    ErrorMessage
    data
  }
}
`,
};

// The platform's failure vocabulary the message line knows
// (external-demographic-service/app/failure_contract.py, carried in
// extensions.code by action-handler's demographic_service/_deps.py).
const KNOWN_FAILURE_CODES = new Set([
  'trace_number_too_long', 'upstream_timeout', 'upstream_fault', 'upstream_unavailable',
  'credentials_not_configured', 'credentials_rejected', 'client_setup_incomplete',
  'no_record_found', 'address_unresolved', 'incomplete_name', 'patient_under_18',
  'invalid_client', 'invalid_username', 'demographics_internal_error',
  'client_configuration_unavailable',
  // The refusals in front of the vendor call (Craig 2026-12-06, gap 1: final,
  // in the platform's words): the receiver's role gate (insufficient_role,
  // demographic_client.py ROLE_REFUSAL_CODES; enforced in stg and prod), the
  // module gate (module_gate.py) and the freemium allowance (billing_gate.py).
  'insufficient_role', 'module_inactive', 'freemium_transaction_exhausted',
]);

// The only refusal whose message the lane keeps: billing_gate.py builds it
// from configuration alone ("Your free monthly allowance of N <service>
// transactions is used up. Upgrade to continue."), so it carries no request
// value. Every other error message is dropped (it can echo the variables).
const KEEP_MESSAGE_CODES = new Set(['freemium_transaction_exhausted']);

// One Hasura call. Returns { ok, data, requestId } or
// { ok: false, requestId, error: { code, correlationId, message? } } — the
// error's message only for KEEP_MESSAGE_CODES (others can carry the request
// variables).
// Shared with the eligibility lane (lib/eligibility-check-live.js), which
// passes its own allow-listed texts and kept-message codes.
export async function gql({ hasuraOrigin, idToken, operationName, variables, fetchImpl, texts = LIVE_TEXTS, keepMessageCodes = KEEP_MESSAGE_CODES }) {
  const requestId = randomUUID();
  const endpoint = `${String(hasuraOrigin || '').replace(/\/+$/, '')}/v1/graphql`;
  let res;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}`, 'x-request-id': requestId },
      body: JSON.stringify({ operationName, variables, query: texts[operationName] }),
    });
  } catch {
    return { ok: false, requestId, error: { code: 'transport_error', correlationId: null } };
  }
  let body = null;
  try { body = await res.json(); } catch {
    return { ok: false, requestId, error: { code: 'invalid_response', correlationId: null } };
  }
  if (Array.isArray(body?.errors) && body.errors.length) {
    const ext = body.errors[0]?.extensions || {};
    const details = ext.details || ext.internal?.response?.body?.extensions?.details || {};
    const code = typeof ext.code === 'string' ? ext.code : 'unexpected';
    const msg = body.errors[0]?.message;
    return {
      ok: false,
      requestId,
      error: {
        code,
        correlationId: typeof details.correlation_id === 'string' ? details.correlation_id : null,
        ...(keepMessageCodes.has(code) && typeof msg === 'string' && msg.trim() ? { message: msg.trim().slice(0, 300) } : {}),
      },
    };
  }
  if (!body || typeof body.data !== 'object' || body.data === null) {
    return { ok: false, requestId, error: { code: 'invalid_response', correlationId: null } };
  }
  return { ok: true, requestId, data: body.data };
}

// genderToWord, then the helper's word → code (F / M).
function genderWord(g) {
  const s = String(g || '').trim();
  const u = s.toUpperCase();
  if (u === 'F' || u === 'FEMALE') return 'female';
  if (u === 'M' || u === 'MALE') return 'male';
  return s.toLowerCase();
}

// The six compared fields as the canonical record holds them (getDemographics).
export function canonicalIdentity(patientByPk) {
  const person = patientByPk?.person || {};
  const a = (person.PersonAddresses || [])[0] || {};
  return {
    mrn: patientByPk?.MedicalRecordNumber || '',
    firstName: person.FirstName || '',
    lastName: person.LastName || '',
    dateOfBirth: person.DateOfBirth != null ? String(person.DateOfBirth) : '',
    gender: genderWord(person.Gender),
    address: [a.AddressLine1, a.AddressLine2, a.City, a.State, a.Zip].filter((v) => v != null && v !== '').join(', '),
    phone: a.CellPhone || a.HomePhone || '',
    parts: { line1: a.AddressLine1 || '', line2: a.AddressLine2 || null, city: a.City || '', state: a.State || '', zip: a.Zip || '' },
  };
}

// buildDemographicsCheckPayload + the run's patientId / forceRecheck.
export function checkVariables(id, frhcPatientId, idempotencyKey, forceRecheck = false) {
  return {
    Person: {
      FirstName: id.firstName || '',
      LastName: id.lastName || '',
      MiddleName: null,
      ...(id.dateOfBirth ? { DateOfBirth: id.dateOfBirth } : {}),
      MedicalRecordNumber: id.mrn || '',
      Gender: id.gender === 'female' ? 'F' : id.gender === 'male' ? 'M' : id.gender || '',
      DeceasedDate: null,
    },
    Address: {
      Address1: id.parts.line1, Address2: id.parts.line2, City: id.parts.city, State: id.parts.state, Zip: id.parts.zip,
      Status: null, Source: null, DateReported: null,
    },
    CustomerTraceNumber: id.mrn || '',
    AccountNumber: id.mrn || '',
    DateOfService: null,
    RegMasterID: 0,
    patient_id: String(frhcPatientId),
    // V2 sends `forceRecheck || null`: true only for Run fresh check.
    forceRecheck: forceRecheck === true ? true : null,
    idempotencyKey,
  };
}

// extractReturnedDemographics (shared/lib/demographics-check-response.ts),
// without the SSN — the six compared fields only.
export function returnedIdentity(responseData) {
  const ext = (responseData && (responseData.data ?? responseData)) || {};
  const demo = ext.DemographicResponse;
  if (!demo) return null;
  const person = demo.Person || {};
  const address = demo.Address || {};
  const phones = demo.PhoneNumbers || [];
  return {
    firstName: person.FirstName || '',
    lastName: person.LastName || '',
    dateOfBirth: person.DateOfBirth || '',
    gender: genderWord(person.Gender),
    address: [address.Address1, address.Address2, address.City, address.State, address.Zip].filter(Boolean).join(', '),
    phone: (phones[0] && phones[0].PhoneNumber) || '',
  };
}

function failed(code, reference) {
  return { result: 'failed', failureCode: code, supportReference: reference || null };
}
// A failure of one call: a known platform code keeps its own copy; anything
// else (a transport fault, a masked 5xx) is "couldn't be completed", and the
// request id is the only handle the platform team can trace.
function fromCallError(r) {
  const code = KNOWN_FAILURE_CODES.has(r.error.code) ? r.error.code : 'demographics_internal_error';
  const out = failed(code, r.error.correlationId || r.requestId);
  if (r.error.message) out.platformMessage = r.error.message;
  return out;
}

/**
 * Run one live check. Returns one outcome:
 *   { result: 'verified', returned, onFile, checkedAt, recalled }
 *   { result: 'failed', failureCode, supportReference }
 *   { result: 'not_connected', reason }   (setup missing; nothing was sent)
 *   { result: 'not_matched', reason }     (no MRN / no FRHC patient; nothing sent to the vendor)
 */
export async function runLiveDemographicsCheck({ env, tokenProvider, fetchImpl = fetch, now = () => new Date(), forceRecheck = false }) {
  if (!tokenProvider || !tokenProvider.enabled()) return { result: 'not_connected', reason: 'no_token' };
  const clientId = Number(env.clientId);
  if (!env.clientId || !Number.isInteger(clientId)) return { result: 'not_connected', reason: 'no_client_id' };
  const token = await tokenProvider.getIdToken();
  if (!token.ok) return failed('demographics_internal_error', null);
  const base = { hasuraOrigin: env.hasuraOrigin, idToken: token.idToken, fetchImpl };

  // 1. The MRN, from the Orion summary.
  const summary = await gql({ ...base, operationName: 'OrionPatientData', variables: { patient_id: String(env.athenaPatientId), include: ['summary'] } });
  if (!summary.ok) return fromCallError(summary);
  const sumData = summary.data.orionPatientData;
  if (!sumData || sumData.success === false || !sumData.data || !sumData.data.summary) return failed('demographics_internal_error', summary.requestId);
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

  // 3. The canonical demographics.
  const dem = await gql({ ...base, operationName: 'GetPatientDemographics', variables: { patientId: row.PatientID } });
  if (!dem.ok) return fromCallError(dem);
  if (!dem.data.Patient_by_pk) return { result: 'not_matched', reason: 'no_match' };
  const onFile = canonicalIdentity(dem.data.Patient_by_pk);

  // 4–5. The check.
  const chk = await gql({ ...base, operationName: 'CheckDemographicsExternal', variables: checkVariables(onFile, row.PatientID, randomUUID(), forceRecheck) });
  if (!chk.ok) return fromCallError(chk);
  const out = chk.data.checkDemographicsExternal || {};
  // The portal's rule: any Status without "fail" / "error" is a success.
  const status = String(out.Status || '').toLowerCase();
  if (!status || status.includes('fail') || status.includes('error')) {
    // Craig 2026-12-06: match the portal, which surfaces the vendor's
    // ErrorMessage. It goes to the caller only — never logged. With none,
    // the check couldn't be completed, traceable by request id.
    const msg = typeof out.ErrorMessage === 'string' ? out.ErrorMessage.trim() : '';
    if (msg) return { result: 'failed', failureCode: 'vendor_message', vendorMessage: msg, supportReference: null };
    return failed('demographics_internal_error', chk.requestId);
  }
  const returned = returnedIdentity(out.data);
  if (!returned) return failed('demographics_internal_error', chk.requestId);
  const rec = out.data && (out.data.recalled || (out.data.data && out.data.data.recalled));
  const recalled = !!(rec && rec.recalled);
  const { parts: _parts, mrn: _mrn, ...onFileSix } = onFile;
  return {
    result: 'verified',
    returned,
    onFile: onFileSix,
    checkedAt: recalled && rec.checkedAt ? rec.checkedAt : now().toISOString(),
    recalled,
  };
}
