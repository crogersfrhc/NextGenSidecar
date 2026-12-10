// Medicaid Renewal tab — the WRITE side (actionable addendum, Craig
// 2026-10-30): every action the tab can take, as one typed registry.
//
// Each action is either:
//   - LIVE: built from platform writes that exist and are on the Hasura
//     allow-list (verified at frhc-platform development 674568476,
//     2026-10-30). The texts below are copied VERBATIM from
//     applications/hasura/metadata/query_collections.yaml — allow-list
//     matching is on query text.
//   - a GAP: the platform has no usable write for it (missing, or partial:
//     the write exists but an input it needs is not readable here). A gap
//     never pretends to save: it fails with `not_available` and the tab shows
//     its error state. Each gap is a row in
//     docs/CONTRACT-medicaid-renewal-sidecar-2026-10-21.md. None remain
//     (2026-12-07); the path stays so a future gap is honest by default.
//
// Sample patients (review data, labelled "Sample data") never reach the
// platform: their saves are SIMULATED and say so (`simulated: true`). A live
// patient's save is never faked.

import {
  hasuraQuery, readPatientSummary, placementTargets, canStartCase, CASE_START_REASONS, BOARD_BUCKETS,
  INELIGIBILITY_REASON_OPTIONS, PRIMARY_MEDICAID_PROGRAM, isOffMedicaidCategory,
  readProcessState, readChecklistItems, ticksOf, STEP_TICKS,
} from './medicaid-renewal.js';

export const WRITE_TEXTS = {
  RenewalBoardCaseStatusSet: `mutation RenewalBoardCaseStatusSet ($input: MedicaidCaseStatusSetInput!) {
  medicaidCaseStatusSet(input: $input) {
    success
  }
}
`,
  RenewalPaneProcessActivitySet: `mutation RenewalPaneProcessActivitySet ($input: MedicaidProcessActivitySetInput!) {
  medicaidProcessActivitySet(input: $input) {
    success
    stage_advanced
    new_stage
    workfile {
      ... RenewalWorkfileFields
    }
    process_activity_state {
      workflow_stage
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
    }
  }
}
fragment RenewalWorkfileFields on MedicaidWorkfileData {
  id
  client_id
  source_system
  source_patient_id
  patient_id
  workflow_stage
  application_status
  case_status
  state_case_number
  submission_note
  submitted_at
  submission_method
  income_source
  case_start_reason
  case_start_reason_detail
  ineligibility_reason
  case_assignee_user_id
  case_closed_at
  case_closed_by
  case_close_reason
  case_last_activity_at
  process_activities
  field_verifications
  created_at
  updated_at
}
`,
  RenewalChecklistItemAdd: `mutation RenewalChecklistItemAdd ($input: MedicaidChecklistItemAddInput!) {
  medicaidChecklistItemAdd(input: $input) {
    success
    checklist_item {
      id
      label
      status
    }
  }
}
`,
  RenewalApplicationStatusSet: `mutation RenewalApplicationStatusSet ($input: MedicaidCaseApplicationStatusSetInput!) {
  medicaidCaseApplicationStatusSet(input: $input) {
    success
    workfile {
      ... RenewalWorkfileFields
    }
  }
}
fragment RenewalWorkfileFields on MedicaidWorkfileData {
  id
  client_id
  source_system
  source_patient_id
  patient_id
  workflow_stage
  application_status
  case_status
  state_case_number
  submission_note
  submitted_at
  submission_method
  income_source
  case_start_reason
  case_start_reason_detail
  ineligibility_reason
  case_assignee_user_id
  case_closed_at
  case_closed_by
  case_close_reason
  case_last_activity_at
  process_activities
  field_verifications
  created_at
  updated_at
}
`,
  RenewalPaneCaseNoteAdd: `mutation RenewalPaneCaseNoteAdd ($input: MedicaidCaseNoteAddInput!) {
  medicaidCaseNoteAdd(input: $input) {
    success
  }
}
`,
  // The send V2's tab runs (FR-4351 deliverable C, MedicaidRenewalSend.tsx):
  // Patient Communications, on the case (medicaid_case_id), so the platform
  // records the case's outreach attempt. Every channel since 2026-12-07.
  PatientCommunicationSend: `mutation PatientCommunicationSend ($input: PatientCommunicationSendInput!) {
  patientCommunicationSend(input: $input) {
    success
    conversation_id
    message
  }
}
`,
  // V2's case controls (FR-4351 W1, W3, W4; MedicaidRenewalCaseControls.tsx),
  // through the hub's shared operations (2026-12-07).
  RenewalBoardCaseAssigneeSet: `mutation RenewalBoardCaseAssigneeSet ($input: MedicaidCaseAssigneeSetInput!) {
  medicaidCaseAssigneeSet(input: $input) {
    success
  }
}
`,
  RenewalPaneCaseCreate: `mutation RenewalPaneCaseCreate ($input: MedicaidCaseCreateInput!) {
  medicaidCaseCreate(input: $input) {
    success
    workfile {
      ... RenewalWorkfileFields
    }
  }
}
fragment RenewalWorkfileFields on MedicaidWorkfileData {
  id
  client_id
  source_system
  source_patient_id
  patient_id
  workflow_stage
  application_status
  case_status
  state_case_number
  submission_note
  submitted_at
  submission_method
  income_source
  case_start_reason
  case_start_reason_detail
  ineligibility_reason
  case_assignee_user_id
  case_closed_at
  case_closed_by
  case_close_reason
  case_last_activity_at
  process_activities
  field_verifications
  created_at
  updated_at
}
`,
  RenewalCaseStart: `mutation RenewalCaseStart ($input: MedicaidCaseStartInput!) {
  medicaidCaseStart(input: $input) {
    success
    workfile {
      ... RenewalWorkfileFields
    }
  }
}
fragment RenewalWorkfileFields on MedicaidWorkfileData {
  id
  client_id
  source_system
  source_patient_id
  patient_id
  workflow_stage
  application_status
  case_status
  state_case_number
  submission_note
  submitted_at
  submission_method
  income_source
  case_start_reason
  case_start_reason_detail
  ineligibility_reason
  case_assignee_user_id
  case_closed_at
  case_closed_by
  case_close_reason
  case_last_activity_at
  process_activities
  field_verifications
  created_at
  updated_at
}
`,
  RenewalBoardOutcomeSave: `mutation RenewalBoardOutcomeSave ($input: MedicaidProgramSelectionSaveInput!) {
  medicaidProgramSelectionSave(input: $input) {
    success
  }
}
`,
  RenewalCaseSetIneligibilityReason: `mutation RenewalCaseSetIneligibilityReason ($input: MedicaidCaseSetIneligibilityReasonInput!) {
  medicaidCaseSetIneligibilityReason(input: $input) {
    success
  }
}
`,
  // The member ID fix V2 runs (FR-4351 W12; Craig 2026-12-05: V2's build is
  // the rule, superseding D-337). FrontRunner's Medicaid coverage plus the
  // The step panel's writes for steps 2 and 3 (V2's MedicaidRenewalStepPanel,
  // FR-4351 W6, W7), verbatim at frhc-platform development 0cd5e295e.
  RenewalProgramSelectionSave: `mutation RenewalProgramSelectionSave ($input: MedicaidProgramSelectionSaveInput!) {
  medicaidProgramSelectionSave(input: $input) {
    success
    workfile {
      ... RenewalWorkfileFields
    }
  }
}
fragment RenewalWorkfileFields on MedicaidWorkfileData {
  id
  client_id
  source_system
  source_patient_id
  patient_id
  workflow_stage
  application_status
  case_status
  state_case_number
  submission_note
  submitted_at
  submission_method
  income_source
  case_start_reason
  case_start_reason_detail
  ineligibility_reason
  case_assignee_user_id
  case_closed_at
  case_closed_by
  case_close_reason
  case_last_activity_at
  process_activities
  field_verifications
  created_at
  updated_at
}
`,
  RenewalChecklistItemSet: `mutation RenewalChecklistItemSet ($input: MedicaidChecklistItemSetInput!) {
  medicaidChecklistItemSet(input: $input) {
    success
    checklist_item {
      id
      label
      status
    }
  }
}
`,
  // case's copy, in one transaction; athena is not written. Allow-listed text
  // verbatim at frhc-platform origin/staging b892d9fe3b.
  MedicaidCaseMemberIdFix: `mutation MedicaidCaseMemberIdFix ($input: MedicaidCaseMemberIdFixInput!) {
  medicaidCaseMemberIdFix(input: $input) {
    success
    refreshed_rows
  }
}
`,
};

// Case status options, as the platform's CASE_STATUSES (stage_machine.py)
// minus `closed` (the final close stays in FrontRunner).
export const CASE_STATUS_OPTIONS = ['new', 'in_progress', 'waiting', 'submitted'];

// One RenewalPaneProcessActivitySet per tick that differs from the case's
// state and is not satisfied by a record (V2's tickParts): completed, or back
// to pending when unticked.
function tickWrites(section, keys, ticks, c) {
  const { values, locked } = ticksOf(c.extra.process, section);
  const present = new Set(c.extra.process.steps.flatMap((x) => x.activities.map((a) => x.step + ':' + a.id)));
  return keys
    .filter((k) => present.has(STEP_TICKS[section][k].join(':')) && !locked[k] && !!ticks[k] !== values[k])
    .map((k) => op('RenewalPaneProcessActivitySet', {
      client_id: c.clientId, case_id: c.caseId, step_id: STEP_TICKS[section][k][0], activity_id: STEP_TICKS[section][k][1],
      status: ticks[k] ? 'completed' : 'pending',
    }));
}

export const MEMBER_ID_PATTERN = /^A[0-9]{8}$/;

function op(operationName, input) {
  return { operationName, query: WRITE_TEXTS[operationName], variables: { input }, resultField: OP_RESULT[operationName] };
}
const OP_RESULT = {
  RenewalBoardCaseStatusSet: 'medicaidCaseStatusSet',
  RenewalPaneProcessActivitySet: 'medicaidProcessActivitySet',
  RenewalChecklistItemAdd: 'medicaidChecklistItemAdd',
  RenewalApplicationStatusSet: 'medicaidCaseApplicationStatusSet',
  RenewalPaneCaseNoteAdd: 'medicaidCaseNoteAdd',
  MedicaidCaseMemberIdFix: 'medicaidCaseMemberIdFix',
  PatientCommunicationSend: 'patientCommunicationSend',
  RenewalBoardCaseAssigneeSet: 'medicaidCaseAssigneeSet',
  RenewalPaneCaseCreate: 'medicaidCaseCreate',
  RenewalCaseStart: 'medicaidCaseStart',
  RenewalBoardOutcomeSave: 'medicaidProgramSelectionSave',
  RenewalCaseSetIneligibilityReason: 'medicaidCaseSetIneligibilityReason',
  RenewalProgramSelectionSave: 'medicaidProgramSelectionSave',
  RenewalChecklistItemSet: 'medicaidChecklistItemSet',
};

// A write that runs on the case the create before it made (V2's two-part
// Start case and Confirm placement): built when its turn comes, from the
// case id the run holds by then.
const onCase = (build) => ({ deferred: build });
const NOT_CONNECTED = { code: 'not_connected', message: 'This action isn\u2019t connected to FrontRunner yet.' };

// V2's create part: a case for a patient on the list that has none yet.
function createCase(c) {
  if (c.row.source_patient_id == null) {
    const e = new Error(NOT_CONNECTED.message);
    e.code = NOT_CONNECTED.code;
    throw e;
  }
  return { ...op('RenewalPaneCaseCreate', {
    client_id: c.clientId,
    source_system: c.row.source_system == null ? null : c.row.source_system,
    source_patient_id: String(c.row.source_patient_id),
    patient_id: String(c.patientId),
  }), createsCase: true };
}

// patientCommunicationSend answers success:true even when the transport did
// not deliver: the message's own status says so. V2 treats failed / blocked
// as a refusal with this wording (MedicaidRenewalSend.tsx deliveryRefusal).
// Only the status is read; the message body and recipient are never kept,
// returned or logged.
const UNDELIVERED = { code: 'delivery_failed', message: 'The message was not delivered. It shows as failed in Patient Communications.' };
function undelivered(operationName, result) {
  if (operationName !== 'PatientCommunicationSend') return false;
  const status = result && result.message && typeof result.message === 'object' ? result.message.status : null;
  return status === 'failed' || status === 'blocked';
}

const isStr = (v) => typeof v === 'string';
const bad = (message) => ({ error: { code: 'invalid_input', message } });

/**
 * The registry. `validate(payload)` returns null or an error; `live` builds
 * the ordered platform writes from the payload and the live case, or is
 * absent for a gap (`gap` names the contract row).
 */
export const ACTIONS = {
  caseStatus: {
    validate: (p) => (CASE_STATUS_OPTIONS.includes(p.status) ? null : bad('Unknown case status.')),
    live: (p, c) => [op('RenewalBoardCaseStatusSet', { client_id: c.clientId, case_id: c.caseId, status: p.status })],
  },
  // V2's Assign to (W3): a staff id from the staff list (RenewalCasesRead
  // assignees), or null to unassign.
  assignee: {
    validate: (p) => (p.userId === null || (isStr(p.userId) && p.userId.length > 0 && p.userId.length <= 200) ? null : bad('Choose someone from the staff list.')),
    live: (p, c) => [op('RenewalBoardCaseAssigneeSet', { case_id: c.caseId, client_id: c.clientId, assignee_id: p.userId || null })],
  },
  // V2's Start case (W1): create the case first when there is none, then
  // start it with the reason.
  startCase: {
    needsCase: 'optional',
    validate: (p) => (!CASE_START_REASONS.some((r) => r.id === p.reason) ? bad('Choose a reason.')
      : p.detail != null && (!isStr(p.detail) || p.detail.length > 200) ? bad('The detail is too long.') : null),
    live: (p, c) => {
      if (!canStartCase(c.row)) throw Object.assign(new Error('This case has already been started.'), { code: 'invalid_input' });
      const detail = isStr(p.detail) && p.detail.trim() ? p.detail.trim() : null;
      return [
        ...(c.caseId == null ? [createCase(c)] : []),
        onCase((caseId) => op('RenewalCaseStart', { case_id: caseId, client_id: c.clientId, reason: p.reason, reason_detail: detail })),
      ];
    },
  },
  // V2's Confirm placement (W4): one of the columns V2 offers from here, the
  // outcome recorded under the case's program (else STATE_MEDICAID_GENERAL),
  // the optional ineligibility reason after it (the server refuses it
  // before). A patient with no case gets one first, as on the board.
  confirmPlacement: {
    needsCase: 'optional',
    validate: (p) => (!BOARD_BUCKETS.includes(p.column) ? bad('Unknown board column.')
      : p.note != null && (!isStr(p.note) || p.note.length > 500) ? bad('The note is too long.')
        : p.ineligibilityReason != null && p.ineligibilityReason !== '' && !INELIGIBILITY_REASON_OPTIONS.some((o) => o.id === p.ineligibilityReason) ? bad('Unknown ineligibility reason.')
          : null),
    live: (p, c) => {
      const target = placementTargets(c.row).find((t) => t.bucket === p.column);
      if (!target) throw Object.assign(new Error('That column can\u2019t be recorded from here.'), { code: 'invalid_input' });
      const note = isStr(p.note) && p.note.trim() ? p.note.trim() : null;
      const reason = isOffMedicaidCategory(target.category) && p.ineligibilityReason ? p.ineligibilityReason : null;
      return [
        ...(c.caseId == null ? [createCase(c)] : []),
        onCase((caseId) => op('RenewalBoardOutcomeSave', {
          case_id: caseId, client_id: c.clientId,
          program_code: c.row.program_code || PRIMARY_MEDICAID_PROGRAM.programCode,
          program_type: PRIMARY_MEDICAID_PROGRAM.programType,
          disposition_category: target.category,
          selection_reason: note,
        })),
        ...(reason ? [onCase((caseId) => op('RenewalCaseSetIneligibilityReason', { case_id: caseId, client_id: c.clientId, ineligibility_reason: reason }))] : []),
      ];
    },
  },
  saveStep: {
    validate: (p) => ([1, 2, 3, 4].includes(p.step) ? null : bad('This step is not saved this way.')),
    // V2's step panel (MedicaidRenewalStepPanel, 0cd5e295e). Before writing,
    // the server re-reads what the step stands on (V2 writes against its
    // cached step reads), so only real changes are sent.
    prep: (p) => (p.step === 3 ? { checklist: readChecklistItems } : p.step === 2 ? {} : { process: readProcessState }),
    allowEmpty: true,
    live: (p, c) => {
      if (p.step === 1 || p.step === 4) {
        // Steps 1 and 4: every tick made, then one write per tick that
        // changed and is not satisfied by a record (V2's tickParts).
        const section = p.step === 1 ? 'verify' : 'workreq';
        const ticks = p.ticks || {};
        if (!Object.keys(STEP_TICKS[section]).every((k) => ticks[k] === true)) throw Object.assign(new Error('Every item must be ticked.'), { code: 'invalid_input' });
        return tickWrites(section, Object.keys(STEP_TICKS[section]), ticks, c);
      }
      if (p.step === 2) {
        // Step 2 (W6): the selected plans. The hub's rule: the case's program
        // stays its program; a case with none takes the first plan picked.
        const codes = Array.isArray(p.programs) ? p.programs.filter(isStr) : [];
        if (!codes.length) throw Object.assign(new Error('Choose at least one program.'), { code: 'invalid_input' });
        const current = c.row && c.row.program_code;
        return [op('RenewalProgramSelectionSave', {
          case_id: c.caseId, client_id: c.clientId, program_code: current || codes[0],
          ...(current ? {} : { program_type: 'state_medicaid' }), plan_codes: codes,
        })];
      }
      // Step 3 (W7): every checklist item received. An item with a file is
      // received already; the rest are attested (or un-attested) by staff.
      const items = c.extra.checklist;
      const want = new Set(Array.isArray(p.received) ? p.received.map(String) : []);
      if (!items.length || !items.every((it) => it.files > 0 || want.has(it.id))) throw Object.assign(new Error('Mark every document received.'), { code: 'invalid_input' });
      return items
        .filter((it) => it.files === 0 && want.has(it.id) !== it.received)
        .map((it) => op('RenewalChecklistItemSet', { case_id: c.caseId, client_id: c.clientId, checklist_item_id: it.id, status: want.has(it.id) ? 'attested' : null }));
    },
  },
  addDocument: {
    validate: (p) => (isStr(p.label) && p.label.trim() ? null : bad('Enter the document name.')),
    live: (p, c) => [op('RenewalChecklistItemAdd', { client_id: c.clientId, case_id: c.caseId, label: p.label.trim() })],
  },
  recordSubmission: {
    validate: () => null,
    live: (p, c) => [op('RenewalApplicationStatusSet', {
      client_id: c.clientId, case_id: c.caseId, application_status: 'submitted',
      ...(isStr(p.confirmation) && p.confirmation.trim() ? { state_case_number: p.confirmation.trim() } : {}),
      ...(isStr(p.note) && p.note.trim() ? { submission_note: p.note.trim() } : {}),
    })],
  },
  followUp: {
    validate: (p) => (p.decision == null || p.decision === 'approved' || p.decision === 'denied' ? null : bad('Unknown decision.')),
    prep: () => ({ process: readProcessState }),
    // V2's FollowUpStep order: the review ticks, the decision, the
    // post-decision tick, the note. Only what changed is written; a decision
    // already recorded is not changed here.
    live: (p, c) => {
      const checks = p.checks || {};
      const decided = c.extra.process.applicationStatus === 'approved' || c.extra.process.applicationStatus === 'denied';
      const out = tickWrites('decision', ['checkedStatus', 'answeredRequests'], checks, c);
      if (p.decision && !decided) out.push(op('RenewalApplicationStatusSet', { client_id: c.clientId, case_id: c.caseId, application_status: p.decision }));
      out.push(...tickWrites('decision', ['reviewedServices'], checks, c));
      if (isStr(p.note) && p.note.trim()) out.push(op('RenewalPaneCaseNoteAdd', { client_id: c.clientId, case_id: c.caseId, note: p.note.trim() }));
      return out;
    },
  },
  memberId: {
    // Patient-level, like V2: the fix is keyed by the (pinned) FrontRunner
    // patient, not the case, and needs no case lookup.
    needsCase: false,
    validate: (p) => (isStr(p.value) && MEMBER_ID_PATTERN.test(p.value.trim().toUpperCase()) ? null : bad('Enter the letter A followed by eight digits.')),
    live: (p, c) => [op('MedicaidCaseMemberIdFix', { client_id: c.clientId, patient_id: c.patientId, member_id: p.value.trim().toUpperCase() })],
  },
  send: {
    validate: (p) => (['email', 'sms', 'portal'].includes(p.channel) && isStr(p.message) && p.message.trim() ? null : bad('Write a message.')),
    // Every channel through V2's send (MedicaidRenewalSend.tsx):
    // patientCommunicationSend on the case. The platform itself refuses
    // email / SMS without consent or a contact (consent_required,
    // contact_missing) and an email without a subject (subject_required);
    // the tab shows its reason. Portal needs no consent. Typed text goes as
    // free text (no platform template id). 2026-12-07; Portal since earlier
    // the same day; before that email / SMS used medicaidOutreachSend.
    live: (p, c) => [op('PatientCommunicationSend', {
      client_id: c.clientId, patient_id: Number(c.patientId), channel: p.channel,
      subject: p.channel === 'email' && isStr(p.subject) ? p.subject.trim() : null,
      body: p.message.trim(), medicaid_case_id: Number(c.caseId),
    })],
  },
  // Step 1's Check demographics and Check eligibility run the embed's own
  // checks in the browser, and Replace insurance is not connected (V2,
  // MedicaidRenewalStepOne.tsx), so none of the three is a tab action.
};

/**
 * Run one action for a LIVE patient. Returns `{ ok: true, writes }` or
 * `{ ok: false, error: { code, message } }`. Writes run in order and stop at
 * the first failure; `writes` / `error.completedWrites` say how many landed,
 * so the tab can be honest about a partial save.
 */
export async function runLiveAction({ action, payload, env, tokenProvider, query = hasuraQuery }) {
  const def = ACTIONS[action];
  if (!def) return { ok: false, error: { code: 'unknown_action', message: 'Unknown action.' } };
  const invalid = def.validate(payload || {});
  if (invalid) return { ok: false, ...invalid };
  const gap = def.gap || (def.gapFor && def.gapFor(payload || {}));
  if (gap || !def.live) return { ok: false, error: { code: 'not_available', message: 'No platform write for this action yet.', gap: gap || action } };

  if (!/^[0-9]+$/.test(String(env.clientId || '')) || !/^[0-9]+$/.test(String(env.patientId || '')) || !tokenProvider.enabled()) {
    return { ok: false, error: { code: 'not_configured', message: 'Live Medicaid data is not connected.' } };
  }
  const token = await tokenProvider.getIdToken();
  if (!token.ok) return { ok: false, error: { code: token.error.code, message: token.error.message } };
  const common = { hasuraOrigin: env.hasuraOrigin, idToken: token.idToken };
  const clientId = Number(env.clientId);

  // The live case comes from the same allow-listed summary read the tab uses
  // (its case_id is the workfile id every case write takes). Until
  // 2026-10-29 this was the raw MedicaidPatientWorkfile read, which the
  // platform took off the allow-list in bf32b88e5.
  let caseId = null;
  let row = null;
  if (def.needsCase !== false) {
    const res = await readPatientSummary({ query, ...common, clientId, patientId: env.patientId });
    if (!res.ok) return { ok: false, error: { code: res.error.code, message: res.error.message } };
    row = res.summary.on_list !== false ? res.summary.row : null;
    if (!row) return { ok: false, error: { code: 'no_case', message: 'This patient has no case.' } };
    if (row.case_id == null && def.needsCase !== 'optional') return { ok: false, error: { code: 'no_case', message: 'This patient has no case.' } };
    caseId = row.case_id == null ? null : String(row.case_id);
  }

  // What the write stands on, re-read first (the step panel's reads).
  const extra = {};
  const prep = def.prep ? def.prep(payload || {}) : {};
  for (const [k, read] of Object.entries(prep)) {
    extra[k] = await read({ query, ...common, clientId, caseId });
    if (extra[k] == null) return { ok: false, error: { code: 'read_failed', message: 'Couldn\u2019t load this step from FrontRunner.' } };
  }

  let writes;
  try {
    writes = def.live(payload || {}, { clientId, caseId, patientId: env.patientId, row, extra }) || [];
  } catch (err) {
    return { ok: false, error: { code: err.code || 'invalid_input', message: err.message } };
  }
  if (!writes.length) {
    // A step whose ticks the server already holds saves nothing (V2 sends no
    // part); anything else with nothing to send is refused.
    if (def.allowEmpty) return { ok: true, writes: 0 };
    return { ok: false, error: { code: 'invalid_input', message: 'Nothing to save.' } };
  }

  let done = 0;
  let runCase = caseId;
  for (const entry of writes) {
    const w = entry.deferred ? entry.deferred(runCase) : entry;
    const res = await query({ ...common, operationName: w.operationName, query: w.query, variables: w.variables });
    const result = res.ok ? res.data[w.resultField] : null;
    const noCase = w.createsCase && result && result.success === true && !(result.workfile && result.workfile.id != null);
    if (!res.ok || !result || result.success !== true || undelivered(w.operationName, result) || noCase) {
      const e = !res.ok ? res.error
        : noCase ? { code: 'action_failed', message: 'The case was not created.' }
          : (result && result.success === true) ? UNDELIVERED
            : { code: 'action_failed', message: `${w.resultField} reported failure.` };
      // The product's own refusal (an action error with its code), shown as
      // the reason as V2 shows it (decision Q1). Transport and shape errors
      // are not refusals.
      const reason = !res.ok && !['transport_error', 'invalid_response', 'unexpected'].includes(e.code) ? e.message : null;
      return { ok: false, error: { code: e.code, message: e.message, ...(reason ? { reason } : {}), completedWrites: done, totalWrites: writes.length } };
    }
    if (w.createsCase) runCase = String(result.workfile.id);
    done += 1;
  }
  return { ok: true, writes: done };
}

/** Validate only (sample patients): same rules, nothing sent anywhere. */
export function validateAction(action, payload) {
  const def = ACTIONS[action];
  if (!def) return { code: 'unknown_action', message: 'Unknown action.' };
  const invalid = def.validate(payload || {});
  return invalid ? invalid.error : null;
}
