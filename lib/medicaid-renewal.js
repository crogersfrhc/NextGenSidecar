// Medicaid Renewal tab — per-patient read lane for the athena-embed prototype
// (handoff "sidecar-medicaid-renewal-tab-handoff.md", Craig 2026-10-21).
//
// WHAT THIS IS: one server-side read that assembles the Medicaid Renewal
// modal's data from the platform's EXISTING, already allow-listed Hasura
// documents, field by field, with an honest null + reason wherever the
// platform has no source. Nothing here is computed that the platform does not
// compute itself, and nothing is invented to fill a gap — the gaps are the
// contract (athena-embed/docs/CONTRACT-medicaid-renewal-sidecar-2026-10-21.md).
//
// Source (since 2026-12-05): ONE allow-listed read, MedicaidRenewalPatientSummary
// (Action medicaidRenewalPatientSummaryRead; text below MUST match
// applications/hasura/metadata/query_collections.yaml exactly — allow-list
// matching is on query TEXT, the same rule the Orion lanes follow). It returns
// the board row (renewal date, derived_state, case id, stage, staff-recorded
// disposition_category and program), the member id masked to its last four,
// and the case's sent-message log without recipients.
//
// Until 2026-10-29 this lane read four raw documents (frhc-platform
// `development` 6ccbdb3b): MedicaidPatientRenewal, MedicaidPatientWorkfile,
// MedicaidCaseOutcomes, MedicaidOutreachAttempts. The Replit-port merge
// bf32b88e5 took them off the allow-list, so every live read was refused.
// The tab shows the same fields as before; only the source changed. Since
// 2026-12-07 the lane also fills the summary's assignee, next appointment and
// case progress, as V2's tab shows them (Craig: "complete the prototype builds
// still owed"); screening stays in PLATFORM_GAPS. The
// platform's member-ID flag IS used (2026-12-05), as V2 uses it: the fix is
// V2's medicaidCaseMemberIdFix, which needs no full ID.
//
// IDENTITY (same posture as the Orion demographics/coverage lanes): there is
// NO athena → FrontRunner patient mapping, so the FrontRunner client id and
// canonical patient id are PINNED server-side (env) to a staging test patient.
// The client's :patientId is an athena id and is never forwarded through this
// server's staff token (IDOR guard). The envelope says so (`identity`).
//
// PLACEMENT is V2's (Craig 2026-12-07: copy V2, superseding the 2026-10-21
// staff-outcome-only column): the summary row's `bucket` is the column (any
// of the five, True Self Pay included; anything else → Unknown / Needs
// Screening), `placement_confirmed` picks Staff confirmed or Predicted, and
// `placement_reason` / `fpl_band` / `effective_fpl` fill Why this placement
// and the FPL tile. The server owns every rule; nothing is derived here.
//
// CASE PROGRESS is read from the product, never computed here (Craig,
// 2026-10-21; tracker addendum 2026-10-26): `case.caseProgress` is an
// OPTIONAL typed field (steps with status, done count, total steps, current
// position, optional percent, closed/denied — see normalizeCaseProgress). It
// is ABSENT for every live patient: the platform serves no step data. The
// Replit platform repo derives it in the browser (website/client/src/features/
// medicaid-renewal/lib/pane/step-progress.ts, components/pane/
// CaseProgressTracker.tsx at 78a15a5ed — do NOT port them), and this
// platform's stage_machine.py stores 8 stage statuses in 4 nodes with no
// 7-step or per-activity data — never map the 8 stages onto the 7 steps.
// Contract gap #11.

import { randomUUID } from 'node:crypto';

// ---------------------------------------------------------------------------
// Allow-listed documents (Hasura-export form, verbatim)
// ---------------------------------------------------------------------------

// The ONE read (frhc-platform origin/staging 1902137ed, 2026-12-05;
// query_collections.yaml entry MedicaidRenewalPatientSummary, verbatim). It
// replaced the four raw reads this lane used until the 2026-10-29 Replit-port
// merge (bf32b88e5) took them off the allow-list: MedicaidPatientRenewal,
// MedicaidPatientWorkfile, MedicaidCaseOutcomes, MedicaidOutreachAttempts.
// The Action never returns the patient's name, DOB, MRN, the raw member id
// (last four only) or an outreach recipient. V2's tab reads the same Action.
export const MEDICAID_RENEWAL_PATIENT_SUMMARY_QUERY = `query MedicaidRenewalPatientSummary ($clientId: Int!, $patientId: bigint!) {
  medicaidRenewalPatientSummaryRead(client_id: $clientId, patient_id: $patientId) {
    success
    available
    reason
    on_list
    payer_today
    matched_rows
    row {
      workfile_id
      case_id
      redetermination_date
      derived_state
      coverage_placement_reason
      live_bucket
      next_appointment_at
      next_appointment_provider
      next_appointment_department
      future_appointment_count
      case_status
      case_start_reason
      case_closed_at
      case_closed_by_name
      ineligibility_reason
      disposition_category
      program_code
      workflow_stage
      assignee_user_id
      assignee_name
      last_activity_at
      bucket
      fpl_band
      placement_reason
      effective_fpl
      placement_confirmed
      source_system
      source_patient_id
    }
    member_id {
      masked
      flagged
      message
    }
    progress {
      sections {
        id
        title
        status
      }
      done_count
      total_sections
      current_section
      percent_complete
      closed
    }
    screening {
      status
      run_at
      result_status
      rows {
        insurance_verification {
          status
          summary
        }
        insurance_discovery {
          status
          summary
        }
        credit_check {
          status
          summary
        }
        fpl_screening {
          status
          summary
        }
        qualifies_for {
          status
          summary
        }
      }
    }
    outreach {
      status
      attempts {
        id
        channel
        status
        subject
        attempted_at
      }
    }
  }
}
`;

// ---------------------------------------------------------------------------
// Product vocabulary, verbatim from the platform board (no new wording)
// ---------------------------------------------------------------------------

// lib/board-grouping.ts BUCKET_LABELS
export const COLUMN_LABELS = {
  true_self_pay: 'True Self Pay / Application',
  medicaid_eligible: 'Medicaid Eligible',
  aca_marketplace: 'ACA / Marketplace Eligible',
  no_longer_eligible: 'No Longer Eligible',
  unknown_screening: 'Unknown / Needs Screening',
};

// lib/board-dnd.ts BUCKET_TO_OUTCOME, reversed (the board derives it the
// same way; `pending_review` maps to no column).
const OUTCOME_TO_COLUMN = {
  still_eligible: 'medicaid_eligible',
  plan_change_needed: 'aca_marketplace',
  transitioned_out: 'no_longer_eligible',
};

// lib/board-dnd.ts OUTCOME_CATEGORIES
const OUTCOME_CATEGORIES = ['pending_review', 'still_eligible', 'plan_change_needed', 'transitioned_out'];

// lib/board-grouping.ts FPL_BAND_LABELS
export const INCOME_BAND_LABELS = {
  under_100: 'Under 100% FPL',
  fpl_100_138: '100–138% FPL',
  fpl_138_250: '138–250% FPL',
  fpl_250_400: '250–400% FPL',
  above_400: 'Above 400% FPL',
  unknown: 'Income unknown',
};

// V2's result lines for a live patient (shared/domains/medicaid-renewal/lib/
// vocab.ts PLACEMENT_REASON_LABELS at frhc-platform development 0cd5e295e;
// an unknown reason is humanized, as V2's placementReasonLabel does).
export const PLACEMENT_REASON_LABELS = {
  aged_out_medicare: 'Aged out (Medicare)',
  meets_income: 'Meets income',
  over_medicaid_income: 'Over Medicaid income',
  over_subsidy_limit: 'Over ACA subsidy limit',
  income_unknown: 'Income unknown',
  staff_confirmed: 'Staff confirmed',
  over_income: 'Over income',
  moved_out_of_state: 'Moved out of state',
  immigration_status_change: 'Immigration status change',
  household_change: 'Household change',
  failure_to_renew: 'Failure to renew',
  true_self_pay_coverage: 'True self-pay coverage',
};
// V2's humanize (vocab.ts): no value reads "—".
const v2Humanize = (v) => (v ? String(v).replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '—');
export function placementReasonLabel(reason) {
  return reason && Object.prototype.hasOwnProperty.call(PLACEMENT_REASON_LABELS, reason) ? PLACEMENT_REASON_LABELS[reason] : v2Humanize(reason);
}

// Sample data's result lines (the prototype's review wording; sample only).
export const RESULT_LABELS = {
  staff_confirmed: 'Staff-recorded outcome',
  meets_income: 'Meets income requirement',
  over_medicaid_income: 'Over Medicaid income limit',
  over_subsidy_limit: 'Over ACA subsidy limit',
  income_unknown: 'Income unknown',
};

// contracts/process_step_activities.json steps[].label (WORKFLOW_STAGES)
export const STAGE_LABELS = {
  not_started: 'Not Started',
  screening: 'Eligibility Screening',
  document_collection: 'Document Collection',
  application_prep: 'Application Prep',
  application_submitted: 'Application Submitted',
  under_review: 'Under Review',
  approved: 'Approved',
  denied: 'Denied',
};

// components/AhcccsStateChip.tsx: `renewal_passed` (destructive) and
// `urgent` ("Renewal is due within 30 days", warning) are the product's own
// overdue / due-soon states — taken from derived_state, never recomputed from
// the date.
const RENEWAL_FLAG_BY_STATE = { renewal_passed: 'overdue', urgent: 'due_soon' };

// The board's card reads `patientDisplayName` etc.; the sidecar has no
// first-name source on these documents (see contract), so names come from
// the sidecar's own profile client-side.

// ---------------------------------------------------------------------------
// Hasura transport
// ---------------------------------------------------------------------------

export async function hasuraQuery({
  hasuraOrigin,
  idToken,
  operationName,
  query,
  variables,
  fetchImpl = fetch,
  requestId = randomUUID(),
}) {
  const endpoint = `${String(hasuraOrigin || '').replace(/\/+$/, '')}/v1/graphql`;
  let res;
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'x-request-id': requestId,
      },
      body: JSON.stringify({ operationName, variables, query }),
    });
  } catch (err) {
    return { ok: false, requestId, error: { code: 'transport_error', message: `Could not reach Hasura: ${err && err.message ? err.message : err}` } };
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    return { ok: false, requestId, error: { code: 'invalid_response', message: `Hasura returned non-JSON (HTTP ${res.status}).` } };
  }
  if (Array.isArray(body?.errors) && body.errors.length > 0) {
    const first = body.errors[0];
    return {
      ok: false,
      requestId,
      error: { code: first?.extensions?.code || 'unexpected', message: first?.message || 'Hasura returned an error.' },
    };
  }
  if (!body || typeof body.data !== 'object' || body.data === null) {
    return { ok: false, requestId, error: { code: 'invalid_response', message: `Hasura response carried no data (HTTP ${res.status}).` } };
  }
  return { ok: true, requestId, data: body.data };
}

/**
 * Run the one summary read for the pinned patient. Returns
 * `{ ok: true, requestId, summary }` (summary = the Action's answer, with
 * success true and available true) or `{ ok: false, requestId, error }`.
 * Not active for the client (`available: false`) is an error with the
 * platform's reason as its code (e.g. `module_inactive`), never "not on list".
 */
export async function readPatientSummary({ query = hasuraQuery, hasuraOrigin, idToken, clientId, patientId }) {
  const res = await query({
    hasuraOrigin,
    idToken,
    operationName: 'MedicaidRenewalPatientSummary',
    query: MEDICAID_RENEWAL_PATIENT_SUMMARY_QUERY,
    variables: { clientId, patientId },
  });
  if (!res.ok) return res;
  const summary = res.data && res.data.medicaidRenewalPatientSummaryRead;
  if (!summary || summary.success !== true) {
    return { ok: false, requestId: res.requestId, error: { code: 'action_failed', message: 'medicaidRenewalPatientSummaryRead reported failure.' } };
  }
  if (summary.available === false) {
    const code = summary.reason || 'not_available';
    return { ok: false, requestId: res.requestId, error: { code, message: `Medicaid Renewal is not available for this client (${code}).` } };
  }
  return { ok: true, requestId: res.requestId, summary };
}

// ---------------------------------------------------------------------------
// The reads V2's tab makes beside the summary (2026-12-07, "go through all of
// the remaining gaps ... staying in line with the platform"). Texts are
// VERBATIM from frhc-platform applications/hasura/metadata/query_collections.yaml
// at development 0cd5e295e (allow-list matching is on query text; a server
// test byte-checks them when that checkout is present).
//   - RenewalCasesRead: the staff list for "Assign to" (V2's
//     fetchCaseAssignees: page 1, page size 1; only `assignees` is kept —
//     the one row it also returns is dropped unread).
//   - PatientCommunicationChannelAvailability / Consents / PatientSummary:
//     whether Email and SMS can be sent (V2's MedicaidRenewalSend blockerOf).
//     Only yes/no facts leave this file: no contact value, name or date of
//     birth is kept, returned or logged.
// ---------------------------------------------------------------------------
export const READ_TEXTS = {
  RenewalCasesRead: `query RenewalCasesRead ($clientId: Int!, $search: String, $caseStatus: String, $assigneeUserId: String, $renewalWindow: String, $stage: String, $sort: String, $sortDir: String, $page: Int, $pageSize: Int) {
  medicaidCasesRead(client_id: $clientId, search: $search, case_status: $caseStatus, assignee_user_id: $assigneeUserId, renewal_window: $renewalWindow, stage: $stage, sort: $sort, sort_dir: $sortDir, page: $page, page_size: $pageSize) {
    success
    total
    page
    page_size
    counts {
      not_started
      new
      in_progress
      waiting
      submitted
      closed
    }
    assignees {
      user_id
      name
    }
    rows {
      case_id
      workfile_id
      client_id
      source_system
      source_patient_id
      patient_id
      first_name
      last_name
      mrn
      medicaid_member_id
      redetermination_date
      derived_state
      live_bucket
      workflow_stage
      application_status
      started
      case_status
      case_start_reason
      assignee_user_id
      assignee_name
      closed_at
      closed_by
      close_reason
      last_activity_at
      updated_at
    }
  }
}
`,
  PatientCommunicationChannelAvailability: `query PatientCommunicationChannelAvailability ($input: PatientCommunicationChannelAvailabilityInput!) {
  patientCommunicationChannelAvailability(input: $input) {
    email
    sms
    attachments
    mms
  }
}
`,
  PatientCommunicationConsents: `query PatientCommunicationConsents ($clientId: Int!, $patientId: bigint!, $limit: Int!) {
  app_communications_channel_consent(where: {client_id:{_eq:$clientId},patient_id:{_eq:$patientId}}, order_by: [{recorded_at:desc},{id:desc}], limit: $limit) {
    id
    channel
    allowed
    source
    reason
    recorded_by_name
    recorded_at
  }
}
`,
  PatientCommunicationPatientSummary: `query PatientCommunicationPatientSummary ($clientId: Int!, $patientId: bigint!) {
  Patient(where: {PatientID:{_eq:$patientId},ClientID:{_eq:$clientId}}, limit: 1) {
    PatientID
    MedicalRecordNumber
    person {
      FirstName
      MiddleName
      LastName
      DateOfBirth
      Gender
      PersonAddresses(where: {ClientID:{_eq:$clientId}}, limit: 1, order_by: {PersonAddressID:desc}) {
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
  // The step panel's reads (V2's step-panel-api.ts, FR-4351 deliverable B),
  // verbatim at development 0cd5e295e. Only what a step shows is kept: the
  // activities' done / manual / auto flags, each plan's code, name, verdict
  // and selected flag (the qualification context — income, age, household —
  // and the marketplace and assistance rows are dropped unread), and each
  // checklist item's id, label, status and file count.
  RenewalPaneProcessActivityState: `query RenewalPaneProcessActivityState ($input: MedicaidProcessActivityStateReadInput!) {
  medicaidProcessActivityStateRead(input: $input) {
    success
    process_activity_state {
      workflow_stage
      application_status
      process_activities_version
      target_stage
      steps {
        step
        ordinal
        is_current
        complete
        activities {
          activity_id
          required
          completed
          manual
          auto
          source
          completed_by
          completed_at
          actor_type
        }
      }
      auto_activities {
        key
        step
        activity_id
        source
      }
      incomplete_steps {
        step
        activities
      }
      projected_auto_activities {
        approved {
          key
          step
          activity_id
          source
        }
        denied {
          key
          step
          activity_id
          source
        }
      }
    }
  }
}
`,
  RenewalPlanQualificationRead: `mutation RenewalPlanQualificationRead ($input: MedicaidPlanQualificationReadInput!) {
  medicaidPlanQualificationRead(input: $input) {
    success
    plan_qualification {
      plan_id
      plan_code
      program_name
      fpl_threshold
      is_categorical
      category_label
      min_age
      max_age
      status
      reasons
      selected
      patient_choice
      description
      special_requirements
      required_documents
      income_standard {
        household_size
        fpl_percentage
        annual_income_limit
        monthly_income_limit
      }
      program_url
    }
    qualification_context {
      fpl_percentage
      annual_income
      household_size
      patient_age
      state_code
    }
    portal_plans_url
    aca_plan_qualification {
      plan_id
      plan_name
      plan_tier
      issuer_name
      description
      monthly_premium_min
      monthly_premium_max
      aptc_eligible
      aptc_fpl_min
      aptc_fpl_max
      csr_eligible
      csr_fpl_min
      csr_fpl_max
      exchange_name
      exchange_url
      status
      reasons
    }
    assistance_program_qualification {
      program_id
      program_name
      program_type
      description
      fpl_threshold
      eligibility_criteria
      application_url
      website_url
      benefit_amount
      status
      reasons
      rule_results {
        rule
        label
        requirement
        patient_value
        outcome
      }
      application_process
      application_period
      documents_required
      phone
      contact_info
    }
  }
}
`,
  MedicaidRenewalChecklistItems: `query MedicaidRenewalChecklistItems ($clientId: Int!, $caseId: bigint!) {
  app_medicaid_checklist_item(where: {client_id:{_eq:$clientId},case_id:{_eq:$caseId}}, order_by: [{created_at:asc},{id:asc}]) {
    id
    label
    status
    documents_aggregate {
      aggregate {
        count
      }
    }
  }
}
`,
};

// V2's CONSENT_LIMIT (patient-communications-api.ts).
const CONSENT_LIMIT = 50;

/** The staff list, as V2's fetchCaseAssignees: `[{ id, name }]`, or null. */
export async function readAssigneeOptions({ query = hasuraQuery, hasuraOrigin, idToken, clientId }) {
  const res = await query({
    hasuraOrigin, idToken, operationName: 'RenewalCasesRead', query: READ_TEXTS.RenewalCasesRead,
    variables: { clientId, page: 1, pageSize: 1 },
  });
  const read = res.ok && res.data ? res.data.medicaidCasesRead : null;
  if (!read || read.success === false || !Array.isArray(read.assignees)) return null;
  return read.assignees
    .filter((a) => a && typeof a.user_id === 'string' && a.user_id)
    .map((a) => ({ id: a.user_id, name: (typeof a.name === 'string' && a.name.trim()) || a.user_id }));
}

// ---------------------------------------------------------------------------
// The step panel for a live case (V2's MedicaidRenewalStepPanel and
// step-panel-api.ts at frhc-platform development 0cd5e295e; FR-4351 B).
// Which step is done, current or later stays the summary's `progress`; these
// reads only fill the shown step. The browser computes no step rule.
// ---------------------------------------------------------------------------

// The section order the panel draws (V2's PROCESS_SECTIONS) and the platform
// catalog step(s) behind each (V2's PROCESS_SECTION_STEPS, verbatim).
export const STEP_SECTION_IDS = ['verify', 'programs', 'documents', 'workreq', 'prepare', 'submit', 'decision'];
export const PROCESS_SECTION_STEPS = {
  verify: ['screening'],
  programs: ['program_selection'],
  documents: ['document_collection'],
  workreq: ['work_requirements'],
  prepare: ['application_prep'],
  submit: ['application_submitted'],
  decision: ['under_review', 'approved'],
};

// V2's STEP_LABELS for the activities a step lists read-only (steps 5, 6).
export const STEP_ACTIVITY_LABELS = {
  generate_application_pdfs: 'Paper application PDFs generated',
  start_renewal_application: 'Renewal application started',
  complete_application_sections: 'Complete the application',
  submit_on_state_portal: 'Submitted on the state portal',
  record_submission_on_case: 'Submission recorded on the case',
};

// The ticks the panel saves, keyed the way the tab's drafts are
// (V2's VERIFY_TICKS, WORKREQ_TICKS, FOLLOW_UP_TICKS).
export const STEP_TICKS = {
  verify: { demographics: ['screening', 'approve_demographics'], insurance: ['screening', 'approve_insurance'], financial: ['screening', 'approve_financial'] },
  workreq: { reviewed: ['work_requirements', 'review_work_requirement_evidence'], confirmed: ['work_requirements', 'confirm_work_requirement_compliance'] },
  decision: { checkedStatus: ['under_review', 'monitor_case_status'], answeredRequests: ['under_review', 'respond_to_information_requests'], reviewedServices: ['approved', 'review_available_services'] },
};

/** V2's fetchProcessState: every step's activities, or null on failure.
 *  `{ applicationStatus, steps: [{ step, activities: [{ id, completed, manual, auto }] }] }`. */
export async function readProcessState({ query = hasuraQuery, hasuraOrigin, idToken, clientId, caseId }) {
  const res = await query({
    hasuraOrigin, idToken, operationName: 'RenewalPaneProcessActivityState', query: READ_TEXTS.RenewalPaneProcessActivityState,
    variables: { input: { case_id: String(caseId), client_id: clientId } },
  });
  const read = res.ok && res.data ? res.data.medicaidProcessActivityStateRead : null;
  if (!read || read.success === false) return null;
  const st = read.process_activity_state;
  if (!st) return { applicationStatus: null, steps: [] };
  if (!Array.isArray(st.steps)) return null;
  return {
    applicationStatus: st.application_status || null,
    steps: st.steps.map((x) => ({
      step: x.step,
      activities: (x.activities || []).map((a) => ({ id: a.activity_id, completed: !!a.completed, manual: !!a.manual, auto: !!a.auto })),
    })),
  };
}

/** V2's fetchProgramOptions: the plan rows only, in the server's order, or null. */
export async function readProgramOptions({ query = hasuraQuery, hasuraOrigin, idToken, clientId, caseId }) {
  const res = await query({
    hasuraOrigin, idToken, operationName: 'RenewalPlanQualificationRead', query: READ_TEXTS.RenewalPlanQualificationRead,
    variables: { input: { case_id: String(caseId), client_id: clientId } },
  });
  const read = res.ok && res.data ? res.data.medicaidPlanQualificationRead : null;
  if (!read || read.success === false) return null;
  return (read.plan_qualification || []).map((x) => ({
    code: String(x.plan_code),
    name: String(x.program_name),
    // The server's verdict: qualifies, needs_review, needs_more_info, does_not_qualify.
    group: String(x.status),
    selected: !!x.selected,
  }));
}

/** V2's fetchChecklistItems, or null. Received is the server's rule
 *  (process_evidence.py): a file on the item, or the status `attested`. */
export async function readChecklistItems({ query = hasuraQuery, hasuraOrigin, idToken, clientId, caseId }) {
  const res = await query({
    hasuraOrigin, idToken, operationName: 'MedicaidRenewalChecklistItems', query: READ_TEXTS.MedicaidRenewalChecklistItems,
    variables: { clientId, caseId: String(caseId) },
  });
  const rows = res.ok && res.data ? res.data.app_medicaid_checklist_item : null;
  if (!Array.isArray(rows)) return null;
  return rows.map((it) => {
    const files = (it.documents_aggregate && it.documents_aggregate.aggregate && it.documents_aggregate.aggregate.count) || 0;
    return { id: String(it.id), label: String(it.label), status: it.status || null, files, received: files > 0 || it.status === 'attested' };
  });
}

function activityOf(state, [step, id]) {
  const s = state && state.steps.find((x) => x.step === step);
  return (s && s.activities.find((a) => a.id === id)) || null;
}

/** One section's ticks: `{ values: { key: done }, locked: { key: true } }`.
 *  A tick the server satisfied from a record (auto, not ticked by staff) is
 *  locked, as V2 shows it ("verified automatically"). */
export function ticksOf(state, section) {
  const values = {};
  const locked = {};
  for (const [k, ref] of Object.entries(STEP_TICKS[section])) {
    const a = activityOf(state, ref);
    values[k] = !!(a && a.completed);
    if (a && a.auto && !a.manual) locked[k] = true;
  }
  return { values, locked };
}

function activityList(state, section) {
  const s = state && state.steps.find((x) => x.step === PROCESS_SECTION_STEPS[section][0]);
  return ((s && s.activities) || []).map((a) => ({ label: STEP_ACTIVITY_LABELS[a.id] || a.id, done: a.completed }));
}

/**
 * The live case's `stepDetail`, in the shape the tab's step panel draws
 * (the same keys as the samples, plus `live`). A failed process read gives
 * `{ live: true, error: true }` (V2: "Couldn't load this step from
 * FrontRunner." with Try again); a failed program or checklist read marks
 * only that step.
 */
export function buildStepDetail({ process, programs, checklist, row }) {
  if (!process) return { live: true, error: true };
  const verify = ticksOf(process, 'verify');
  const workreq = ticksOf(process, 'workreq');
  const decision = ticksOf(process, 'decision');
  const decided = process.applicationStatus === 'approved' || process.applicationStatus === 'denied' ? process.applicationStatus : null;
  return {
    live: true,
    verify: {
      facts: [
        { label: 'Renewal due', value: row && row.redetermination_date ? String(row.redetermination_date).slice(0, 10) : 'No renewal date' },
        { label: 'Program', value: (row && row.program_code) || 'None recorded' },
      ],
      approvals: verify.values,
      locked: verify.locked,
      // The step 1 checks run in the browser through the embed's own checks
      // (V2's CheckDialog uses EmbedChecksContext), so the case carries none.
    },
    programs: programs
      ? { items: programs.map(({ code, name, group }) => ({ code, name, group })), selected: programs.filter((x) => x.selected).map((x) => x.code), programCode: (row && row.program_code) || null }
      : { error: true, items: [], selected: [], programCode: null },
    documents: checklist ? { items: checklist.map(({ id, label, received, files }) => ({ id, label, received, files })) } : { error: true, items: [] },
    workreq: { determination: 'Recorded in FrontRunner', reviewed: workreq.values.reviewed, confirmed: workreq.values.confirmed, locked: workreq.locked },
    prepare: { activities: activityList(process, 'prepare') },
    submit: { activities: activityList(process, 'submit') },
    decision: { checks: decision.values, locked: decision.locked, decision: decided, decided: decided != null, note: '' },
  };
}

/** The three step reads for a live case, in parallel. */
export async function readStepDetail({ query = hasuraQuery, hasuraOrigin, idToken, clientId, caseId, row }) {
  const args = { query, hasuraOrigin, idToken, clientId, caseId };
  const [process, programs, checklist] = await Promise.all([readProcessState(args), readProgramOptions(args), readChecklistItems(args)]);
  return buildStepDetail({ process, programs, checklist, row });
}

const CONSENT_RECORD_NOTE = 'Staff record consent in FrontRunner\u2019s Patient Communications.';

function formatConsentDate(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/**
 * V2's channel readiness (MedicaidRenewalSend.tsx blockerOf / consentStatus,
 * with the Composer's channelBlocker and hasContactFor), computed from the
 * three reads' answers. Pure. `availability` / `consents` / `patient` are the
 * reads' data, or null when that read failed. Returns, per channel, the
 * blocker sentence (null = can send) and the consent line.
 */
export function channelReadiness({ availability, consents, patient }) {
  const failed = !availability || !consents || !patient;
  const latest = { email: null, sms: null, portal: null };
  for (const row of (consents && consents.rows) || []) {
    if (row && Object.prototype.hasOwnProperty.call(latest, row.channel) && latest[row.channel] === null) latest[row.channel] = row;
  }
  const consentLine = (c) => {
    if (c === 'portal') return 'Always allowed, no consent needed';
    if (!consents) return 'Couldn\u2019t check';
    const row = latest[c];
    if (!row) return 'No consent on file';
    const word = row.allowed ? 'Allowed' : 'Not allowed';
    const date = formatConsentDate(row.recorded_at);
    return date ? word + ' \u00b7 ' + date : word;
  };
  const blocker = (c) => {
    if (c === 'portal') return null;
    if (!consents || !patient) return 'Couldn\u2019t check the contact and consent for this channel.';
    // platformOf: a failed availability read counts as disabled.
    const enabled = !!(availability && availability[c]);
    if (!enabled) {
      return c === 'sms'
        ? 'Text messaging isn\u2019t set up for this platform yet. Contact FrontRunnerHC to enable it.'
        : 'Email sending isn\u2019t set up for this platform yet. Contact FrontRunnerHC to enable it.';
    }
    const hasContact = c === 'email' ? !!patient.hasEmail : !!patient.hasPhone;
    if (!hasContact) return c === 'email' ? 'No email address on the patient record.' : 'No phone number on the patient record.';
    if (!(latest[c] && latest[c].allowed === true)) {
      return latest[c]
        ? 'The patient has not allowed this channel. ' + CONSENT_RECORD_NOTE
        : 'No consent on file for this channel. ' + CONSENT_RECORD_NOTE;
    }
    return null;
  };
  const out = { status: failed ? 'partial' : 'ok', note: CONSENT_RECORD_NOTE };
  for (const c of ['email', 'sms', 'portal']) out[c] = { blocker: blocker(c), consent: consentLine(c) };
  return out;
}

/** Run the three readiness reads; reduce each answer to what the tab needs. */
export async function readChannelReadiness({ query = hasuraQuery, hasuraOrigin, idToken, clientId, patientId }) {
  const common = { hasuraOrigin, idToken };
  const [av, co, pt] = await Promise.all([
    query({ ...common, operationName: 'PatientCommunicationChannelAvailability', query: READ_TEXTS.PatientCommunicationChannelAvailability, variables: { input: { client_id: clientId } } }),
    query({ ...common, operationName: 'PatientCommunicationConsents', query: READ_TEXTS.PatientCommunicationConsents, variables: { clientId, patientId: Number(patientId), limit: CONSENT_LIMIT } }),
    query({ ...common, operationName: 'PatientCommunicationPatientSummary', query: READ_TEXTS.PatientCommunicationPatientSummary, variables: { clientId, patientId: Number(patientId) } }),
  ]);
  const a = av.ok && av.data && av.data.patientCommunicationChannelAvailability;
  const availability = a ? { email: a.email === true, sms: a.sms === true } : null;
  const rows = co.ok && co.data && Array.isArray(co.data.app_communications_channel_consent) ? co.data.app_communications_channel_consent : null;
  const consents = rows ? { rows: rows.map((r) => ({ channel: r.channel, allowed: r.allowed === true, recorded_at: r.recorded_at || null })) } : null;
  let patient = null;
  if (pt.ok && pt.data && Array.isArray(pt.data.Patient)) {
    const person = pt.data.Patient[0] && pt.data.Patient[0].person;
    const addr = person && Array.isArray(person.PersonAddresses) ? person.PersonAddresses[0] : null;
    const has = (v) => typeof v === 'string' && v.trim().length > 0;
    patient = { hasEmail: !!(addr && has(addr.Email)), hasPhone: !!(addr && (has(addr.CellPhone) || has(addr.HomePhone))) };
  }
  return channelReadiness({ availability, consents, patient });
}

// ---------------------------------------------------------------------------
// Screening results — V2's ScreeningResults (MedicaidRenewalTab.tsx):
// SCREENING_ROWS, engineStatus and screeningFact, verbatim in effect.
// ---------------------------------------------------------------------------
export const SCREENING_ROWS = [
  ['insurance_verification', 'Insurance verification'],
  ['insurance_discovery', 'Insurance discovery'],
  ['credit_check', 'Credit check'],
  ['fpl_screening', 'FPL screening'],
  ['qualifies_for', 'Qualifies for'],
];
const ENGINE_STATUS = {
  active: ['Coverage active', 'success'],
  inactive: ['No active coverage', 'warning'],
  no_coverage_on_file: ['No coverage on file', 'warning'],
  found: ['Found coverage', 'success'],
  not_found: ['Nothing found', 'neutral'],
  returned: ['Done', 'success'],
  no_hit: ['No record found', 'neutral'],
  compiled: ['Done', 'success'],
  needs_more_info: ['Needs more information', 'warning'],
  not_configured: ['Not set up', 'warning'],
  error: ['Failed', 'destructive'],
  pending: ['Not run', 'neutral'],
  skipped: ['Skipped', 'neutral'],
};
const humanize = (v) => {
  const t = String(v).replace(/_/g, ' ').trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
};
export function engineStatus(status) {
  if (status == null || status === '') return { label: 'Not run', variant: 'neutral' };
  const hit = ENGINE_STATUS[status];
  return hit ? { label: hit[0], variant: hit[1] } : { label: humanize(status), variant: 'neutral' };
}
const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
export function screeningFact(key, status, summary) {
  const s = summary && typeof summary === 'object' ? summary : {};
  if (key === 'insurance_verification') return s.plan_type ? 'Plan: ' + s.plan_type : null;
  if (key === 'insurance_discovery') {
    if (status === 'skipped') return 'Coverage was active, so discovery was not needed.';
    if (status === 'found' && s.payer_name) return String(s.payer_name);
    return typeof s.payers_checked === 'number' ? plural(s.payers_checked, 'payer') + ' checked' : null;
  }
  if (key === 'credit_check') return typeof s.estimated_household_size === 'number' ? 'Household of ' + s.estimated_household_size : null;
  if (key === 'fpl_screening') {
    if (typeof s.fpl_percentage === 'number') return Math.round(s.fpl_percentage) + '% FPL';
    if (Array.isArray(s.missing) && s.missing.length) return 'Missing: ' + s.missing.map((m) => humanize(m).toLowerCase()).join(', ');
    return null;
  }
  if (key === 'qualifies_for') {
    const plans = Array.isArray(s.plans) ? s.plans : null;
    if (!plans) return null;
    const ok = plans.filter((x) => x && x.status === 'qualifies').map((x) => x.label || x.code).filter(Boolean);
    return ok.length ? ok.join(', ') : 'None of ' + plural(plans.length, 'state plan') + ' qualify';
  }
  return null;
}

/** The summary's screening, in the tab's shape. Nothing derived. */
export function screeningFromSummary(screening) {
  if (!screening || screening.status === 'error') return { status: screening ? 'error' : 'none', ranAt: null, results: [] };
  if (screening.status !== 'ok' || !screening.rows) return { status: 'none', ranAt: null, results: [] };
  const rows = screening.rows;
  return {
    status: 'available',
    ranAt: screening.run_at || null,
    results: SCREENING_ROWS.map(([key, label]) => {
      const entry = rows[key] || null;
      const st = engineStatus(entry ? entry.status : null);
      const fact = entry ? screeningFact(key, entry.status, entry.summary) : null;
      return { key, label, status: st.label, variant: st.variant, fact, value: fact ? st.label + ' \u00b7 ' + fact : st.label };
    }),
  };
}

// ---------------------------------------------------------------------------
// Start case and Confirm placement — V2's canStartCase, placementTargets and
// the shared vocab's resolveDropIntent (shared/domains/medicaid-renewal/lib/
// vocab.ts), verbatim in effect.
// ---------------------------------------------------------------------------
export const CASE_START_REASONS = [
  { id: 'renewal_due', label: 'Renewal due' },
  { id: 'patient_outreach', label: 'Patient outreach' },
  { id: 'document_follow_up', label: 'Document follow-up' },
  { id: 'data_correction', label: 'Data correction' },
  { id: 'other', label: 'Other' },
];
export const BOARD_BUCKETS = ['unknown_screening', 'true_self_pay', 'medicaid_eligible', 'aca_marketplace', 'no_longer_eligible'];
const BUCKET_TO_OUTCOME = { medicaid_eligible: 'still_eligible', aca_marketplace: 'plan_change_needed', no_longer_eligible: 'transitioned_out' };
const ALLOWED_DRAG_TRANSITIONS = {
  unknown_screening: ['medicaid_eligible', 'aca_marketplace', 'no_longer_eligible'],
  true_self_pay: ['medicaid_eligible', 'aca_marketplace', 'no_longer_eligible'],
  medicaid_eligible: ['aca_marketplace', 'no_longer_eligible'],
  aca_marketplace: ['no_longer_eligible'],
  no_longer_eligible: [],
};
export const OUTCOME_LABELS = { still_eligible: 'Medicaid Eligible', plan_change_needed: 'ACA / Marketplace', transitioned_out: 'No Longer Eligible' };
export const INELIGIBILITY_REASON_OPTIONS = [
  { id: 'aged_out_medicare', label: 'Aged out (65+ / Medicare)' },
  { id: 'over_income', label: 'Over income' },
  { id: 'moved_out_of_state', label: 'Moved out of state / residency change' },
  { id: 'immigration_status_change', label: 'Immigration/citizenship status change' },
  { id: 'household_change', label: 'Household composition change' },
  { id: 'failure_to_renew', label: 'Failure to renew / paperwork lapse' },
];
export const PRIMARY_MEDICAID_PROGRAM = { programCode: 'STATE_MEDICAID_GENERAL', programType: 'state_medicaid' };
export const isOffMedicaidCategory = (c) => c === 'plan_change_needed' || c === 'transitioned_out';

function resolveDropIntent(source, target) {
  if (target === 'true_self_pay') return target === source.bucket ? { kind: 'noop' } : { kind: 'invalid' };
  if (!source.confirmed) {
    if (target === 'unknown_screening') return { kind: 'noop' };
    const category = BUCKET_TO_OUTCOME[target];
    if (!category) return { kind: 'invalid' };
    if (source.caseId == null) return { kind: 'needs-case' };
    return { kind: 'record-outcome', category };
  }
  if (target === source.bucket || target === 'unknown_screening') return target === source.bucket ? { kind: 'noop' } : { kind: 'invalid' };
  if (!(ALLOWED_DRAG_TRANSITIONS[source.bucket] || []).includes(target)) return { kind: 'invalid' };
  const category = BUCKET_TO_OUTCOME[target];
  if (!category) return { kind: 'invalid' };
  if (source.caseId == null) return { kind: 'needs-case' };
  return { kind: 'record-outcome', category };
}

/** V2's columnOf: the summary row's bucket, else Unknown / Needs Screening. */
export function columnOfRow(row) {
  return BOARD_BUCKETS.includes(row && row.bucket) ? row.bucket : 'unknown_screening';
}

/** V2's placementTargets: the columns this patient can be placed in from here. */
export function placementTargets(row) {
  const source = { caseId: row.case_id != null ? String(row.case_id) : null, bucket: columnOfRow(row), confirmed: !!row.placement_confirmed };
  const out = [];
  for (const bucket of BOARD_BUCKETS) {
    const intent = resolveDropIntent(source, bucket);
    if (intent.kind === 'record-outcome') out.push({ bucket, category: intent.category });
    else if (intent.kind === 'needs-case') {
      const withCase = resolveDropIntent({ ...source, caseId: 'pending' }, bucket);
      if (withCase.kind === 'record-outcome') out.push({ bucket, category: withCase.category });
    }
  }
  return out;
}

/** V2's canStartCase. */
export function canStartCase(row) {
  if (row.case_closed_at != null || row.case_status === 'closed') return false;
  if (row.case_id == null) return true;
  return !row.case_start_reason;
}

// ---------------------------------------------------------------------------
// Envelope assembly (pure — unit-tested without a network)
// ---------------------------------------------------------------------------

// Fields this lane leaves empty. Each is an honest null in the envelope and a
// named row in the contract doc. (The member-ID flag left this list on
// 2026-12-05; next appointment, case progress and assignee left it on
// 2026-12-07, filled from the summary read as V2's tab fills them; screening
// followed the same day, from the summary's engine results as V2 shows them.
// The predicted placement, FPL and income band left it later that day, when
// the header followed V2's `bucket`.)
export const PLATFORM_GAPS = [
  'discount',
];

// V2's decision D3 (frhc-platform `athena-embed/lib/medicaid-renewal-view.ts`
// STEP_STATUS): the hub's done / current / upcoming, in this card's status
// words.
const SUMMARY_STEP_STATUS = { done: 'done', current: 'in_progress', upcoming: 'not_started' };

// Each section's one-line description, keyed by the shared section id: V2's
// SECTION_DESCRIPTIONS (the hub's PROCESS_SECTIONS blurbs), verbatim.
export const SECTION_DESCRIPTIONS = {
  verify: 'Confirm the facts the renewal is based on.',
  programs: 'Choose the programs this renewal targets — the document checklist is built from them.',
  documents: 'Collect the proof each selected program needs and request anything outstanding from the patient.',
  workreq: 'Review evidence and confirm the patient meets the work requirement or is exempt.',
  prepare: 'Fill out the state application forms — electronically, through the patient portal, or on paper.',
  submit: 'Submit the application to the state and record the submission on the case.',
  decision: 'Keep the case moving while the state reviews it, then record the decision.',
};

/**
 * The summary's `progress`, in this card's shape. Nothing is derived: the
 * statuses, counts, current section and percent are the server's (V2 reads
 * them the same way, `usableProgress` / `currentPosition`). Anything the card
 * can't draw — a missing or mismatched count, an unknown status — gives null
 * and the card is not shown, never a repaired value.
 */
export function caseProgressFromSummary(progress) {
  if (!progress || !Array.isArray(progress.sections) || progress.sections.length === 0) return null;
  const steps = [];
  for (let i = 0; i < progress.sections.length; i += 1) {
    const sec = progress.sections[i] || {};
    const status = SUMMARY_STEP_STATUS[sec.status];
    if (!status) return null;
    steps.push({
      position: i + 1,
      title: sec.title,
      ...(SECTION_DESCRIPTIONS[sec.id] ? { description: SECTION_DESCRIPTIONS[sec.id] } : {}),
      status,
    });
  }
  const closed = progress.closed === 'closed' || progress.closed === 'denied' ? progress.closed : null;
  const idx = closed ? -1 : progress.sections.findIndex((x) => x && x.id === progress.current_section);
  return normalizeCaseProgress({
    steps,
    doneCount: progress.done_count,
    totalSteps: progress.total_sections,
    currentPosition: idx === -1 ? null : idx + 1,
    ...(typeof progress.percent_complete === 'number' ? { percentComplete: progress.percent_complete } : {}),
    closed,
  });
}

/**
 * The board's bucketForRow, applied to one patient: `caseId` is the
 * workfile id (null = no case started); `selections` are the client's current
 * program selections in id order (later rows win, as in
 * useMedicaidCaseOutcomes).
 */
export function columnForCase(caseId, selections) {
  if (caseId == null) return { column: 'unknown_screening', outcome: null, programCode: null };
  let outcome = null;
  let programCode = null;
  for (const s of selections || []) {
    if (String(s.case_id) !== String(caseId)) continue;
    if (OUTCOME_CATEGORIES.includes(s.disposition_category)) outcome = s.disposition_category;
    if (s.program_code) programCode = s.program_code;
  }
  const column = (outcome && OUTCOME_TO_COLUMN[outcome]) || 'unknown_screening';
  return { column, outcome, programCode };
}

/**
 * Build the modal's data from the summary read's answer
 * (`data.medicaidRenewalPatientSummaryRead`, already checked: success and
 * available). Returns the `renewal` block, or null when the patient is not
 * on the renewal list. Same block, field for field, as the four-read lane
 * produced before 2026-10-29.
 */
export function buildRenewalFromSummary(summary) {
  const row = summary && summary.on_list !== false ? summary.row : null;
  if (!row) return null;

  // The summary's case_id is the workfile id (the case), the id every case
  // write takes — the same value the old workfile read returned.
  const caseId = row.case_id != null ? String(row.case_id) : null;
  const selections = caseId
    ? [{ case_id: caseId, disposition_category: row.disposition_category, program_code: row.program_code }]
    : [];
  const { programCode } = columnForCase(caseId, selections);
  // V2's header (Craig 2026-12-07: copy V2, superseding the staff-outcome-
  // only column of 2026-10-21): the column is the summary's `bucket`
  // (columnOf), the chip is the server's `placement_confirmed` (Staff
  // confirmed, else Predicted), the Result is its `placement_reason` and the
  // Income band its `fpl_band` — the server owns every rule.
  const column = columnOfRow(row);
  const staffConfirmed = row.placement_confirmed === true;
  const band = typeof row.fpl_band === 'string' && row.fpl_band ? row.fpl_band : null;

  const sent = summary.outreach || null;
  let outreach;
  if (!caseId) {
    outreach = { status: 'no_case', attempts: [] };
  } else if (sent && sent.status !== 'error') {
    outreach = {
      status: 'ok',
      attempts: (sent.attempts || []).map((a) => ({
        id: String(a.id),
        channel: a.channel || null,
        status: a.status || null,
        subject: a.subject || null,
        attemptedAt: a.attempted_at || null,
      })),
    };
  } else {
    outreach = { status: 'error', attempts: [] };
  }

  const stage = caseId ? row.workflow_stage || null : null;
  const masked = summary.member_id ? summary.member_id.masked || null : null;
  return {
    column,
    columnLabel: COLUMN_LABELS[column],
    // V2's placementOf: every row is Staff confirmed or Predicted.
    placement: staffConfirmed ? 'staff_confirmed' : 'predicted',
    result: { key: row.placement_reason || null, label: placementReasonLabel(row.placement_reason) },
    incomeBand: { key: band || 'unknown', label: band ? (INCOME_BAND_LABELS[band] || v2Humanize(band)) : v2Humanize(null) },
    fplPercent: typeof row.effective_fpl === 'number' ? row.effective_fpl : null,
    renewalDate: row.redetermination_date ? String(row.redetermination_date).slice(0, 10) : null,
    renewalFlag: RENEWAL_FLAG_BY_STATE[row.derived_state] || null,
    // The summary's next appointment (V2's tile): a time, or none on file.
    nextAppointment: { available: true, at: row.next_appointment_at || null },
    program: programCode ? { code: programCode } : null,
    discount: null,
    memberId: {
      // Last four only — the summary never returns the raw id.
      value: masked,
      // The platform's own flag (on file and not the AHCCCS shape), shown as
      // V2 shows it. The fix is V2's medicaidCaseMemberIdFix, keyed by the
      // patient, so the masked value is all the tab needs.
      flagged: !!(summary.member_id && summary.member_id.flagged),
      message: (summary.member_id && summary.member_id.message) || null,
    },
    case: caseId
      ? {
          id: caseId,
          stage,
          statusLabel: STAGE_LABELS[stage] || null,
          // The summary's assignee name (V2's Assignee tile). The read is the
          // source now, so no name means unassigned: `{ name: null }` reads
          // "Unassigned", never "Not available".
          assignee: { name: (typeof row.assignee_name === 'string' && row.assignee_name.trim()) || null },
          assigneeUserId: row.assignee_user_id || null,
          closed: row.case_closed_at != null || row.case_status === 'closed',
          // The summary's progress, as served (FR-1695); absent when the card
          // can't draw it.
          ...(caseProgressFromSummary(summary.progress) ? { caseProgress: caseProgressFromSummary(summary.progress) } : {}),
        }
      : null,
    // The summary's engine results, as V2's Screening results section.
    screening: screeningFromSummary(summary.screening),
    outreach,
    // V2's case controls (FR-4351 W1, W3, W4), from the summary row.
    startCase: {
      allowed: canStartCase(row),
      // No case and no source key: V2 shows "This action isn't connected to
      // FrontRunner yet." instead of the form.
      connected: row.case_id != null || row.source_patient_id != null,
    },
    placementTargets: placementTargets(row).map((t) => ({ ...t, outcomeLabel: OUTCOME_LABELS[t.category], offMedicaid: isOffMedicaidCategory(t.category) })),
  };
}

// ---------------------------------------------------------------------------
// Case progress — the optional typed field (tracker addendum 2026-10-26)
// ---------------------------------------------------------------------------
//
//   caseProgress?: {
//     steps: { position: number; title: string; description?: string;
//              status: "done" | "in_progress" | "not_started" }[];
//     doneCount: number;        // steps done
//     totalSteps: number;       // e.g. 7
//     currentPosition: number | null;
//     percentComplete?: number; // the product's percent, optional
//     closed?: "closed" | "denied" | null;
//   }
//
// Whatever supplies it (only the review samples today), the value passes
// through this shape check and nothing is derived: a malformed value is
// dropped (the card then renders nothing), never repaired or recomputed.

export const CASE_PROGRESS_STATUSES = ['done', 'in_progress', 'not_started'];

const isInt = (n) => Number.isInteger(n) && n >= 0;

export function normalizeCaseProgress(cp) {
  if (!cp || typeof cp !== 'object' || !Array.isArray(cp.steps) || cp.steps.length === 0) return null;
  if (!isInt(cp.doneCount) || !isInt(cp.totalSteps) || cp.totalSteps !== cp.steps.length) return null;
  if (cp.doneCount > cp.totalSteps) return null;
  if (cp.currentPosition != null && !(isInt(cp.currentPosition) && cp.currentPosition >= 1 && cp.currentPosition <= cp.totalSteps)) return null;
  const steps = [];
  for (const st of cp.steps) {
    if (!st || !isInt(st.position) || typeof st.title !== 'string' || !st.title) return null;
    if (!CASE_PROGRESS_STATUSES.includes(st.status)) return null;
    steps.push({
      position: st.position,
      title: st.title,
      ...(typeof st.description === 'string' && st.description ? { description: st.description } : {}),
      status: st.status,
    });
  }
  const out = {
    steps,
    doneCount: cp.doneCount,
    totalSteps: cp.totalSteps,
    currentPosition: cp.currentPosition == null ? null : cp.currentPosition,
    closed: cp.closed === 'closed' || cp.closed === 'denied' ? cp.closed : null,
  };
  if (typeof cp.percentComplete === 'number' && cp.percentComplete >= 0 && cp.percentComplete <= 100) {
    out.percentComplete = cp.percentComplete;
  }
  return out;
}

// Step titles and descriptions as given in the tracker addendum ("as in the
// product"). Used ONLY by the review samples; a live value carries its own.
const SAMPLE_STEP_CATALOG = [
  ['Verify the patient\'s information', 'Confirm the facts the renewal is based on.'],
  ['Select the renewal programs', 'Choose the programs this renewal targets — the document checklist is built from them.'],
  ['Gather the required documents', 'Collect the proof each selected program needs and request anything outstanding from the patient.'],
  ['Work requirements', 'Review evidence and confirm the patient meets the work requirement or is exempt.'],
  ['Prepare the application', 'Fill out the state application forms — electronically, through the patient portal, or on paper.'],
  ['Submit & record the case', 'Submit the application to the state and record the submission on the case.'],
  ['Follow up & record the decision', 'Keep the case moving while the state reviews it, then record the decision.'],
];

/** A sample `caseProgress` value, written out as the product would supply it. */
function sampleCaseProgress({ statuses, doneCount, currentPosition, percentComplete, closed = null }) {
  return normalizeCaseProgress({
    steps: SAMPLE_STEP_CATALOG.map(([title, description], i) => ({ position: i + 1, title, description, status: statuses[i] })),
    doneCount,
    totalSteps: SAMPLE_STEP_CATALOG.length,
    currentPosition,
    percentComplete,
    closed,
  });
}

// ---------------------------------------------------------------------------
// Sample data — review only, labelled "Sample data" in the UI. OFF unless
// MEDICAID_RENEWAL_SAMPLE_DATA=1 (server.js; Craig, 2026-10-30, ending the
// temporary 2026-10-28 default). With it on, "olivia" is the default for the
// Olivia Torres mock profile. Must not be on in any shipped environment. Names are the prototype's test patients; the
// member-ID warnings follow the UX spec (Bob and Gita a product message, Carol
// the generic one, Alice none). The messages are the spec's examples.
// ---------------------------------------------------------------------------

function sampleRenewal(o) {
  return {
    column: o.column,
    columnLabel: COLUMN_LABELS[o.column],
    placement: o.placement || null,
    result: o.result,
    incomeBand: { key: o.band, label: INCOME_BAND_LABELS[o.band] },
    fplPercent: o.fplPercent == null ? null : o.fplPercent,
    renewalDate: o.renewalDate,
    renewalFlag: o.renewalFlag || null,
    nextAppointment: o.nextAppointment ? { available: true, at: o.nextAppointment } : { available: true, at: null },
    program: o.program ? { code: o.program } : null,
    discount: o.discount ? { label: o.discount } : null,
    memberId: o.memberId || { value: null, flagged: false, message: null },
    case: o.case || null,
    screening: o.screening || { status: 'none', ranAt: null, results: [] },
    outreach: o.outreach || { status: o.case ? 'ok' : 'no_case', attempts: [] },
  };
}

// Actionable addendum (2026-10-30): the prototype's assignee options are
// sample; the real staff list is a contract gap.
const SAMPLE_ASSIGNEE_OPTIONS = ['Dev Admin', 'Staff member (sample)'];

/**
 * Per-step detail for the step panel — SAMPLE patients. A live case's
 * `stepDetail` comes from V2's step reads instead (`readStepDetail`, since
 * 2026-12-07). Values are consistent with the
 * step's status (the addendum's open item: the product's own sample data is
 * not).
 */
function sampleStepDetail({ approvals, selected, received, workreq, pdfsGenerated, submit }) {
  return {
    verify: {
      facts: [
        { label: 'Member ID', value: 'From the insurance record' },
        { label: 'Plan', value: 'AHCCCS Complete Care (sample)' },
        { label: 'Last eligibility check', value: 'Oct 14, 2026 · Active' },
        { label: 'Household income', value: '$1,850 / month (sample)' },
        { label: 'Household size', value: '3' },
      ],
      approvals,
    },
    programs: {
      items: [
        { code: 'AHCCCS-CHIP-9222', name: 'KidsCare (CHIP)', group: 'qualifies' },
        { code: 'AHCCCS-ADULT', name: 'AHCCCS Adult (sample)', group: 'qualifies' },
        { code: 'MSP-QMB', name: 'Medicare Savings Program (sample)', group: 'needs_review' },
        { code: 'ALTCS', name: 'Long-term care (sample)', group: 'needs_review' },
      ],
      selected,
    },
    documents: {
      items: [
        { id: 'doc-income', label: 'Proof of income', received },
        { id: 'doc-address', label: 'Proof of address', received },
        { id: 'doc-id', label: 'Photo ID', received },
      ],
    },
    workreq: { determination: 'Exempt: caregiver of a child under 6 (sample)', ...workreq },
    prepare: {
      pdfs: [
        { name: 'State renewal application', status: pdfsGenerated ? 'generated' : 'not_generated' },
        { name: 'Income attestation', status: pdfsGenerated ? 'generated' : 'not_generated' },
      ],
    },
    submit,
    decision: { checks: { checkedStatus: false, answeredRequests: false, reviewedServices: false }, decision: null, note: '' },
  };
}

export const SAMPLE_PATIENTS = {
  bob: {
    firstName: 'Bob',
    fullName: 'Bob Testpatient',
    renewal: sampleRenewal({
      column: 'medicaid_eligible',
      placement: 'staff_confirmed',
      result: { key: 'staff_confirmed', label: RESULT_LABELS.staff_confirmed },
      band: 'under_100',
      fplPercent: 92,
      renewalDate: '2026-10-12',
      renewalFlag: 'overdue',
      nextAppointment: '2026-11-03T09:30:00',
      program: 'AHCCCS-CHIP-9222',
      discount: '75% Discount',
      memberId: { value: '12345', flagged: true, message: 'Member ID must be the letter A followed by eight digits.' },
      case: {
        id: 'sample-bob',
        stage: 'application_submitted',
        statusLabel: STAGE_LABELS.application_submitted,
        // Craig's reference from the Replit board card (Bob Testpatient,
        // MRN-ALPHA-002): 5 of 7 steps done, step 6 in progress, 63% (10 of
        // 16 activities). The product's numbers, written in — not derived.
        caseProgress: sampleCaseProgress({
          statuses: ['done', 'done', 'done', 'done', 'done', 'in_progress', 'not_started'],
          doneCount: 5,
          currentPosition: 6,
          percentComplete: 63,
        }),
        assignee: { name: 'Jordan Lee' },
        caseStatus: 'submitted',
        assigneeOptions: SAMPLE_ASSIGNEE_OPTIONS,
        stepDetail: sampleStepDetail({
          approvals: { demographics: true, insurance: true, financial: true },
          selected: ['AHCCCS-CHIP-9222'],
          received: true,
          workreq: { reviewed: true, confirmed: true },
          pdfsGenerated: true,
          submit: { attestation: 'Signed', packet: 'Ready to download' },
        }),
      },
      screening: {
        status: 'available',
        ranAt: '2026-10-14',
        results: [
          { label: 'Insurance verification', value: 'Active Medicaid coverage found' },
          { label: 'Insurance discovery', value: 'Not run (coverage on file)' },
          { label: 'Credit check', value: 'Completed' },
          { label: 'FPL screening', value: 'Under 100% FPL' },
          { label: 'Qualifies for', value: 'AHCCCS-CHIP-9222' },
        ],
      },
      outreach: {
        status: 'ok',
        attempts: [{ id: 's1', channel: 'email', status: 'sent', subject: 'Medicaid renewal due', attemptedAt: '2026-10-02T15:04:00Z' }],
      },
    }),
  },
  carol: {
    firstName: 'Carol',
    fullName: 'Carol Testpatient',
    renewal: sampleRenewal({
      column: 'aca_marketplace',
      placement: 'predicted',
      result: { key: 'over_medicaid_income', label: RESULT_LABELS.over_medicaid_income },
      band: 'fpl_138_250',
      fplPercent: 180,
      renewalDate: '2026-11-04',
      renewalFlag: 'due_soon',
      memberId: { value: 'C-55102', flagged: true, message: null },
      // Actionable addendum: Carol is the case at step 1 with nothing ticked
      // (no product percent), so the whole step flow can be walked.
      case: {
        id: 'sample-carol',
        stage: 'screening',
        statusLabel: STAGE_LABELS.screening,
        assignee: null,
        caseStatus: 'new',
        assigneeOptions: SAMPLE_ASSIGNEE_OPTIONS,
        caseProgress: sampleCaseProgress({
          statuses: ['in_progress', 'not_started', 'not_started', 'not_started', 'not_started', 'not_started', 'not_started'],
          doneCount: 0,
          currentPosition: 1,
        }),
        stepDetail: sampleStepDetail({
          approvals: { demographics: false, insurance: false, financial: false },
          selected: [],
          received: false,
          workreq: { reviewed: false, confirmed: false },
          pdfsGenerated: false,
          submit: { attestation: 'Not signed yet', packet: 'Not ready' },
        }),
      },
      screening: { status: 'error', ranAt: null, results: [] },
    }),
  },
  alice: {
    firstName: 'Alice',
    fullName: 'Alice Testpatient',
    renewal: sampleRenewal({
      column: 'no_longer_eligible',
      placement: 'staff_confirmed',
      result: { key: 'staff_confirmed', label: RESULT_LABELS.staff_confirmed },
      band: 'above_400',
      fplPercent: 410,
      renewalDate: '2027-01-15',
      case: { id: 'sample-alice', stage: 'denied', statusLabel: STAGE_LABELS.denied, assignee: { name: 'Sam Ortiz' } },
    }),
  },
  gita: {
    firstName: 'Gita',
    fullName: 'Gita Testpatient',
    renewal: sampleRenewal({
      column: 'unknown_screening',
      placement: null,
      result: { key: 'income_unknown', label: RESULT_LABELS.income_unknown },
      band: 'unknown',
      renewalDate: '2026-12-01',
      memberId: { value: 'A0099812', flagged: true, message: 'Member ID not found at the payer.' },
    }),
  },
  untracked: { firstName: 'Una', fullName: 'Una Testpatient', renewal: null },
  // The sidecar's default mock profile, Olivia Torres, shown with Bob's
  // sample renewal when samples are on (Medicaid Eligible, staff
  // confirmed, 5 of 7 steps done, 63%) so the UI can be shown. Filled in below
  // from Bob's entry, so the two never drift apart.
  olivia: null,
  error: { firstName: 'Eve', fullName: 'Eve Testpatient', error: true },
};

SAMPLE_PATIENTS.olivia = { firstName: 'Olivia', fullName: 'Olivia Torres', renewal: SAMPLE_PATIENTS.bob.renewal };

// ---------------------------------------------------------------------------
// The route body
// ---------------------------------------------------------------------------

function isDigits(v) {
  return typeof v === 'string' && /^[0-9]+$/.test(v);
}

/**
 * Resolve the envelope for GET /api/medicaid-renewal/:patientId.
 * Envelope `status`: 'ok' (renewal block present) | 'not_tracked' (no renewal
 * list record) | 'error' (the primary read failed). `source`: 'live' |
 * 'sample' | 'not_configured'. Technical detail rides `error` for logs; the
 * UI shows plain copy only.
 */
export async function resolveMedicaidRenewal({
  requestedPatientId,
  sampleKey,
  env,
  tokenProvider,
  query = hasuraQuery,
  now = () => new Date(),
}) {
  const base = { requestedPatientId, fetchedAt: now().toISOString(), gaps: PLATFORM_GAPS };

  if (env.sampleDataEnabled && sampleKey) {
    const sample = SAMPLE_PATIENTS[sampleKey];
    if (sample) {
      if (sample.error) {
        return { ...base, source: 'sample', status: 'error', identity: { kind: 'sample' }, error: { code: 'sample_error', message: 'Sample error state.' }, renewal: null };
      }
      return {
        ...base,
        source: 'sample',
        status: sample.renewal ? 'ok' : 'not_tracked',
        identity: { kind: 'sample', firstName: sample.firstName, fullName: sample.fullName },
        error: null,
        renewal: sample.renewal,
      };
    }
  }

  if (!isDigits(env.clientId) || !isDigits(env.patientId) || !tokenProvider.enabled()) {
    return { ...base, source: 'not_configured', status: 'not_tracked', identity: { kind: 'none' }, error: null, renewal: null };
  }

  const token = await tokenProvider.getIdToken();
  if (!token.ok) {
    return { ...base, source: 'live', status: 'error', identity: { kind: 'pinned' }, error: { code: token.error.code, message: token.error.message }, renewal: null };
  }

  const res = await readPatientSummary({
    query,
    hasuraOrigin: env.hasuraOrigin,
    idToken: token.idToken,
    clientId: Number(env.clientId),
    patientId: env.patientId,
  });
  const identity = { kind: 'pinned', clientId: env.clientId, patientId: env.patientId };

  // A failed read is a load error: without the row the column cannot be
  // placed the way the board places it.
  if (!res.ok) {
    return { ...base, source: 'live', status: 'error', identity, error: { ...res.error, requestId: res.requestId }, renewal: null };
  }

  const block = buildRenewalFromSummary(res.summary);
  if (block) {
    const common = { query, hasuraOrigin: env.hasuraOrigin, idToken: token.idToken, clientId: Number(env.clientId) };
    // V2 reads the staff list only for a case, and the channel readiness for
    // every patient on the list. A failed read is shown as such, never filled.
    const [staff, channels] = await Promise.all([
      block.case ? readAssigneeOptions(common) : Promise.resolve(null),
      readChannelReadiness({ ...common, patientId: env.patientId }),
    ]);
    if (block.case) {
      block.case.assigneeOptions = staff || [];
      block.case.assigneeOptionsError = staff === null;
      // V2's step panel, for a case whose progress has the seven sections in
      // the panel's order (the panel draws by position).
      const ids = res.summary.progress && Array.isArray(res.summary.progress.sections) ? res.summary.progress.sections.map((x) => x && x.id) : [];
      if (block.case.caseProgress && ids.join() === STEP_SECTION_IDS.join()) {
        block.case.stepDetail = await readStepDetail({ ...common, caseId: block.case.id, row: res.summary.row });
      }
    }
    block.channels = channels;
  }
  return {
    ...base,
    source: 'live',
    status: block ? 'ok' : 'not_tracked',
    identity,
    error: null,
    renewal: block,
  };
}
