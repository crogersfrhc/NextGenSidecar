// C-31 Demographics prototype scenarios (M2: stories 2a, 2b, 2e, 2f, 2g, 2h,
// 2i; rulings D-135 to D-164). PROTOTYPE UX ONLY — every value here is
// SYNTHETIC and served with dataSource 'mock'. Nothing in this file calls
// athena, Orion or the FrontRunner platform.
//
// Each scenario is one synthetic patient, reached by launching the prototype
// with ?patientId=<id> (or through the "Prototype state" switcher in the
// Demographics panel). The id list, grouped as the switcher shows it:
//
//   Record state (2e)
//     c31-no-flags                 no flags; restriction level not reported
//     c31-deleted                  Deleted — posting off
//     c31-merged                   Merged — posting off
//     c31-deceased                 Deceased (date of death 03/02/2026)
//     c31-inactive                 Inactive — confirm on the review step
//     c31-deceased-restricted-test Deceased + restricted + test patient
//     c31-deleted-inactive         Deleted + inactive
//     c31-state-not-available      record state not available yet
//     c31-state-missing            record state missing from the read
//     c31-role-no-post             role does not allow posting
//     c31-read-only                posting role, but read-only on demographics (D-332)
//     c31-no-view-access           no view access to Demographics (D-344)
//     c31-slow-read                the athena read never answers (D-343 loading)
//     c31-deleted-frontrunner-unavailable  deleted message wins (D-155)
//     c31-role-no-post-frontrunner-unavailable  read-only user can Retry (D-209)
//     c31-not-in-frontrunner       no FrontRunner match (D-45)
//     c31-no-athena-version        no athena version for this client (D-198)
//     c31-athena-field-not-supplied  athena's country not supplied yet (D-340)
//   SSN (D-324, D-148)
//     c31-ssn-differs              full SSNs differ, last 4 match: changed in
//                                  full; not changed (but includable) with ?ssn=last4
//   Postback configuration (D-168)
//     c31-postback-ssn-home-off    client 13: SSN + home phone switched off
//     c31-postback-unreadable      configuration can't be read
//   Guarantor (2f)
//     c31-guarantor-cell-match     athena phone matches FrontRunner's mobile
//                                  (id kept; D-342 renamed Cell to Mobile)
//     c31-guarantor-no-phone-match no phone match — staff pick one
//     c31-guarantor-self           FrontRunner guarantor is "Self"
//     c31-guarantor-athena-only    guarantor only in athena
//     c31-guarantor-none-in-athena athena has no guarantor
//     c31-guarantor-relationship-unmapped  relationship has no athena value
//   Race and ethnicity (2h)
//     c31-race-same-category       detailed athena value, same category
//     c31-race-different-category  different category
//     c31-race-partial-overlap     partial overlap (keeps athena's detail)
//     c31-race-unknown             FrontRunner race Unknown
//     c31-ethnicity-declined       FrontRunner ethnicity declined
//     c31-race-raw-code            athena code with no label
//     c31-race-no-athena-match     race with no athena equivalent (D-165)
//     c31-no-uds-client            client without UDS
//     c31-no-uds-profile           patient with no UDS profile
//   FrontRunner column (2g)
//     c31-frontrunner-unavailable  every FrontRunner read fails; Retry succeeds
//     c31-frontrunner-guarantor-unavailable  only the guarantor read fails
//     c31-frontrunner-uds-unavailable  the UDS and employer reads fail; one
//                                  Retry re-reads both (D-196)
//     c31-frontrunner-retry-fails  the first Retry fails too; the second
//                                  succeeds and brings back a difference
//     c31-athena-and-frontrunner-unavailable  both reads fail: only
//                                  "Demographics unavailable — retry" shows
//   As of labels (2i)
//     c31-asof-dated               every section fully dated
//     c31-asof-one-undated         one Contact value undated
//   Posting (2b)
//     c31-athena-changed           athena changed since the read
//     c31-partial-save             athena saves only some fields
//     c31-athena-unreachable       athena can't be reached
//     c31-athena-unconfirmed       athena didn't confirm; a re-read settles it (D-215)
//     c31-athena-refused           athena refuses the whole post (D-226)
//     c31-switch-during-post       patient switch mid-post; it saves (D-53)
//     c31-switch-during-post-partial  same, partly saved (D-53)
//
// Any scenario also takes ?ssn=last4 (client-side): the D-148 interim, where
// athena's column shows only the last 4 of the SSN until FR-212 delivers.
//
// The scenario's FrontRunner values ride the normal `patient` payload (column
// semantics of record: the profile = FrontRunner's values). Its athena values,
// record state and posting outcome ride a SEPARATE `c31` envelope block, so the
// two columns never share a source.

const RACE_BASE_CODE = {
  Asian: '2028-9',
  'Native Hawaiian': '2079-2',
  'Other Pacific Islander': '2500-7',
  'Black/African American': '2054-5',
  'American Indian/Alaska Native': '1002-5',
  White: '2106-3',
  // D-160 / brief §8: a FrontRunner "declined" posts as athena's `declined`.
  'Unreported/Chose not to disclose race': 'declined',
  Unknown: 'UNK',
};
const ETHNICITY_BASE_CODE = {
  'Hispanic or Latino/a': '2135-2',
  'Non-Hispanic or Latino/a': '2186-5',
  'Unreported/Chose not to disclose ethnicity': 'declined',
  Unknown: 'UNK',
};

// athena's own labels for the base codes (CDC race and ethnicity set).
const ATHENA_LABEL = {
  '2028-9': 'Asian',
  '2079-2': 'Native Hawaiian',
  '2500-7': 'Other Pacific Islander',
  '2054-5': 'Black or African American',
  '1002-5': 'American Indian or Alaska Native',
  '2106-3': 'White',
  declined: 'declined',
  UNK: 'Unknown',
};
const ATHENA_ETHNICITY_LABEL = {
  '2135-2': 'Hispanic or Latino',
  '2186-5': 'Not Hispanic or Latino',
  declined: 'declined',
  UNK: 'Unknown',
};

function clone(v) {
  return v == null ? v : JSON.parse(JSON.stringify(v));
}

const NO_FLAGS = Object.freeze({
  available: true,
  deleted: false,
  merged: false,
  deceasedDate: null,
  inactive: false,
  // null = athena reported no restriction level. The UI then shows NO banner
  // (and never says "unrestricted").
  restrictionLevel: null,
  testPatient: false,
});

// FrontRunner-side fields every scenario patient carries on top of the base
// profile (which keeps every other card working).
function frontRunnerPerson(first, last) {
  const handle = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '');
  return {
    name: { first, middle: 'Q', last, full: `${first} ${last}`, preferred: first },
    initials: `${first[0]}${last[0]}`,
    dateOfBirth: '1980-05-17',
    age: 46,
    sex: 'Female',
    // Synthetic SSN: the 900 area number is never issued.
    ssn: '900-55-1234',
    ssnLast4: '1234',
    clientHasUds: true,
    uds: { race: ['White'], ethnicity: 'Non-Hispanic or Latino/a', veteranStatus: 'Not a veteran' },
    contact: {
      homePhone: '(555) 555-0110',
      mobilePhone: '(555) 555-0111',
      workPhone: '(555) 555-0112',
      email: `${handle}@example.com`,
    },
    address: { line1: '100 Prototype Way', line2: null, city: 'Austin', state: 'TX', postalCode: '78701', country: 'USA' },
    employer: {
      name: 'Synthetic Widgets LLC',
      phone: '(555) 555-0190',
      address: { line1: '200 Sample Blvd', line2: null, city: 'Austin', state: 'TX', postalCode: '78702', country: 'USA' },
    },
    guarantor: {
      firstName: 'Sam',
      middleName: null,
      lastName: last,
      suffix: null,
      dateOfBirth: '1955-02-03',
      relationship: 'Mother',
      sameAsPatient: true,
      address: null,
      phones: { home: '(555) 555-0120', work: '(555) 555-0121', cell: '(555) 555-0122' },
      email: `sam.${last.toLowerCase()}@example.com`,
      // Held but NEVER shown (D-140).
      ssn: '900-55-9999',
    },
    fieldDates: null,
  };
}

// athena's copy, matching FrontRunner by default so each scenario only
// carries its deliberate differences.
function athenaFromFrontRunner(fr) {
  const g = fr.guarantor;
  return {
    name: { first: fr.name.first, middle: fr.name.middle, last: fr.name.last },
    dateOfBirth: fr.dateOfBirth,
    sex: fr.sex,
    // D-324: athena's full SSN (both columns show it). The D-148 interim
    // (?ssn=last4) shows only ssnLast4. Synthetic 900-range values.
    ssn: fr.ssn,
    ssnLast4: fr.ssnLast4,
    race: (fr.uds ? fr.uds.race : ['White']).map((c) => ({ code: RACE_BASE_CODE[c] || c, label: ATHENA_LABEL[RACE_BASE_CODE[c]] || c })),
    ethnicity: (() => {
      const code = ETHNICITY_BASE_CODE[fr.uds ? fr.uds.ethnicity : 'Non-Hispanic or Latino/a'];
      return { code, label: ATHENA_ETHNICITY_LABEL[code] || null };
    })(),
    veteranStatus: null,
    address: clone(fr.address),
    contact: clone(fr.contact),
    employer: clone(fr.employer),
    guarantor: g && !g.self
      ? {
          firstName: g.firstName,
          middleName: g.middleName,
          lastName: g.lastName,
          suffix: g.suffix,
          dateOfBirth: g.dateOfBirth,
          relationship: g.relationship,
          sameAsPatient: g.sameAsPatient,
          address: clone(g.address),
          phone: g.phones.home,
          email: g.email,
        }
      : null,
  };
}

const SCENARIOS = [];
function scenario(id, group, label, first, last, mutate) {
  SCENARIOS.push({ id, group, label, first, last, mutate: mutate || (() => {}) });
}

// ---- Record state (2e) ------------------------------------------------------
scenario('c31-no-flags', 'Record state', 'No flags', 'Nora', 'Noflags', (s) => {
  // A couple of real differences so the review step has work to show.
  s.athena.contact.mobilePhone = '(555) 555-0199';
  s.athena.address.line1 = '100 Prototype Wy';
});
scenario('c31-deleted', 'Record state', 'Deleted', 'Della', 'Deleted', (s) => {
  s.recordState.deleted = true;
  s.athena.contact.email = 'old.della@example.com';
});
scenario('c31-merged', 'Record state', 'Merged', 'Mira', 'Merged', (s) => {
  s.recordState.merged = true;
  s.athena.contact.email = 'old.mira@example.com';
});
scenario('c31-deceased', 'Record state', 'Deceased (03/02/2026)', 'Desmond', 'Deceased', (s) => {
  s.recordState.deceasedDate = '2026-03-02';
  s.athena.contact.homePhone = '(555) 555-0198';
});
scenario('c31-inactive', 'Record state', 'Inactive', 'Ines', 'Inactive', (s) => {
  s.recordState.inactive = true;
  s.athena.contact.email = 'old.ines@example.com';
});
scenario('c31-deceased-restricted-test', 'Record state', 'Deceased + restricted + test patient', 'Tess', 'Multiflag', (s) => {
  s.recordState.deceasedDate = '2026-03-02';
  s.recordState.restrictionLevel = 'Restricted';
  s.recordState.testPatient = true;
  s.athena.contact.email = 'old.tess@example.com';
});
scenario('c31-deleted-inactive', 'Record state', 'Deleted + inactive', 'Dina', 'Deletedinactive', (s) => {
  s.recordState.deleted = true;
  s.recordState.inactive = true;
  s.athena.contact.email = 'old.dina@example.com';
});
scenario('c31-state-not-available', 'Record state', 'Record state not available yet', 'Nadia', 'Notyet', (s) => {
  s.recordState = { available: false };
  s.athena.contact.email = 'old.nadia@example.com';
});
scenario('c31-state-missing', 'Record state', 'Record state missing from the read', 'Mason', 'Missingstate', (s) => {
  // The read came back without a record state. The panel shows "Demographics
  // unavailable — retry"; Retry re-reads and gets this (no-flags) state.
  s.recordStateMissing = true;
  s.athena.contact.email = 'old.mason@example.com';
});
scenario('c31-role-no-post', 'Record state', 'Role cannot post', 'Rowan', 'Readonly', (s) => {
  s.role = { canPost: false };
  s.athena.contact.email = 'old.rowan@example.com';
});

scenario('c31-read-only', 'Record state', 'Posting role, read-only on demographics', 'Reid', 'Viewonly', (s) => {
  // D-332: Post needs a posting role AND the user must not be read-only on
  // demographics. This user has the role but is read-only: Post is disabled
  // with the role message (the read-only block is the app's own screen rule).
  s.role = { canPost: true, readOnly: true };
  s.athena.contact.email = 'old.reid@example.com';
});
scenario('c31-no-view-access', 'Record state', 'No access to Demographics', 'Nico', 'Noaccess', (s) => {
  // D-344: one message, no rows, footer Close only, and no athena read runs.
  s.role = { canPost: false, canView: false };
});
scenario('c31-slow-read', 'Record state', 'athena read never answers', 'Lola', 'Slowread', (s) => {
  // D-343: "Loading demographics…", "Still loading demographics…" at 5 s,
  // and "Demographics unavailable — retry" at 20 s. Retry then answers.
  s.athenaReadSlow = true;
  s.athena.contact.email = 'old.lola@example.com';
});

scenario('c31-not-in-frontrunner', 'Record state', 'Patient not in FrontRunner', 'Nell', 'Nomatch', (s) => {
  // D-45 (2a): no FrontRunner match → Demographics shows only "This patient
  // isn't in FrontRunner yet — no checks can run." and no athena values.
  s.notInFrontRunner = true;
});

scenario('c31-no-athena-version', 'Record state', 'No athena version for this client', 'Vera', 'Noversion', (s) => {
  // C-31 / D-198 safeguard: Demographics shows only "This patient isn't
  // available in athena for this client."
  s.noAthenaVersion = true;
});

scenario('c31-role-no-post-frontrunner-unavailable', 'Record state', 'Read-only user + guarantor read fails', 'Rory', 'Readretry', (s) => {
  // D-155: the role message wins. D-209: a read-only user can still Retry
  // (it only re-reads FrontRunner; it never posts).
  s.role = { canPost: false };
  s.frontRunnerReadFails = 'guarantor';
});

scenario('c31-deleted-frontrunner-unavailable', 'Record state', 'Deleted + FrontRunner unavailable', 'Dora', 'Deletedfrdown', (s) => {
  // D-155: the deleted banner text wins over "FrontRunner values unavailable — retry".
  s.recordState.deleted = true;
  s.frontRunnerReadFails = 'all';
});

scenario('c31-athena-field-not-supplied', 'Record state', 'athena country not supplied yet', 'Cora', 'Nocountry', (s) => {
  // D-340: a field Orion doesn't supply yet shows "—" in the athena column.
  s.athena.address.country = null;
  s.athenaNotSupplied = ['country'];
  s.athena.contact.email = 'old.cora@example.com';
});

// ---- SSN (2a, 2b; D-324, D-148) ---------------------------------------------
scenario('c31-ssn-differs', 'SSN', 'Full SSNs differ, last 4 match', 'Sven', 'Ssndiff', (s) => {
  // Synthetic, never-issued 900 range. Full compare (D-324): changed and
  // ticked. With ?ssn=last4 (D-148 interim): compared by the last 4, so not
  // changed and not ticked, but staff can still include it.
  s.athena.ssn = '900-56-1234';
});

// ---- Postback configuration (2a, D-168) -------------------------------------
// Name (first + last) can't be switched off for a client (decided 2026-11-14).
const ALL_ON = { dob: true, sex: true, ssn: true, address: true, homePhone: true, mobilePhone: true };
scenario('c31-postback-ssn-home-off', 'Postback configuration', 'Client 13: SSN and home phone switched off', 'Pat', 'Postback', (s) => {
  s.postback = { status: 'working', on: { ...ALL_ON, ssn: false, homePhone: false } };
  s.athena.contact.homePhone = '(555) 555-0197';
  s.athena.ssn = '900-55-9876';
  s.athena.ssnLast4 = '9876';
  s.athena.contact.email = 'pat.old@example.com';
});
scenario('c31-postback-unreadable', 'Postback configuration', 'Configuration working but can’t be read', 'Uri', 'Unreadable', (s) => {
  s.postback = { status: 'unreadable', on: null };
  s.athena.contact.email = 'uri.old@example.com';
});

// ---- Guarantor (2f) ---------------------------------------------------------
scenario('c31-guarantor-cell-match', 'Guarantor', 'athena phone matches FrontRunner\'s mobile', 'Celia', 'Cellmatch', (s) => {
  // athena holds FrontRunner's MOBILE (`phones.cell`) in its one phone field
  // → not differing. The id keeps "cell"; the label says Mobile (D-342).
  s.athena.guarantor.phone = '555-555-0122';
  // Address: "Same as patient" in FrontRunner, the patient's own address
  // spelled out in athena → also a match.
  s.athena.guarantor.sameAsPatient = false;
  s.athena.guarantor.address = clone(s.fr.address);
  s.athena.guarantor.email = 'sam.old@example.com';
});
scenario('c31-guarantor-no-phone-match', 'Guarantor', 'No phone match', 'Noel', 'Nophone', (s) => {
  s.athena.guarantor.phone = '(555) 555-0177';
  // A second change, so unticking the phone on the review step still leaves
  // something to confirm.
  s.athena.guarantor.email = 'sam.old@example.com';
});
scenario('c31-guarantor-self', 'Guarantor', 'Guarantor is Self', 'Selma', 'Selfpay', (s) => {
  s.fr.guarantor = { self: true };
  // athena still has a separate guarantor — only Relationship can post; the
  // other athena guarantor fields are left as they are.
});
scenario('c31-guarantor-athena-only', 'Guarantor', 'Guarantor only in athena', 'Otto', 'Athenaonly', (s) => {
  s.fr.guarantor = null;
});
scenario('c31-guarantor-none-in-athena', 'Guarantor', 'No guarantor in athena', 'Nina', 'Noguarantor', (s) => {
  s.athena.guarantor = null;
});
scenario('c31-guarantor-relationship-unmapped', 'Guarantor', 'Relationship has no athena value', 'Ursula', 'Unmapped', (s) => {
  s.fr.guarantor.relationship = 'Legal guardian';
  s.athena.guarantor.relationship = 'Other';
  s.athena.guarantor.email = 'sam.old@example.com';
});

// ---- Race and ethnicity (2h) ------------------------------------------------
scenario('c31-race-same-category', 'Race and ethnicity', 'Race in the same category', 'Sara', 'Samecat', (s) => {
  s.fr.uds.race = ['White'];
  s.athena.race = [{ code: '2108-9', label: 'European' }];
  s.fr.uds.ethnicity = 'Hispanic or Latino/a';
  s.athena.ethnicity = { code: '2148-5', label: 'Mexican' };
});
scenario('c31-race-different-category', 'Race and ethnicity', 'Race in a different category', 'Dario', 'Diffcat', (s) => {
  s.fr.uds.race = ['Black/African American'];
  s.athena.race = [{ code: '2106-3', label: 'White' }];
});
scenario('c31-race-partial-overlap', 'Race and ethnicity', 'Race partial overlap', 'Parveen', 'Overlap', (s) => {
  // The C-31 example: FrontRunner {Asian, White}, athena {a detailed White}
  // → athena ends with Asian plus its detailed White.
  s.fr.uds.race = ['Asian', 'White'];
  s.athena.race = [{ code: '2108-9', label: 'European' }];
});
scenario('c31-race-unknown', 'Race and ethnicity', 'Race Unknown', 'Uma', 'Unknownrace', (s) => {
  s.fr.uds.race = ['Unknown'];
  s.athena.race = [{ code: '2028-9', label: 'Asian' }];
});
scenario('c31-ethnicity-declined', 'Race and ethnicity', 'Ethnicity declined', 'Dev', 'Declined', (s) => {
  s.fr.uds.ethnicity = 'Unreported/Chose not to disclose ethnicity';
  s.athena.ethnicity = { code: '2186-5', label: 'Not Hispanic or Latino' };
});
scenario('c31-race-no-athena-match', 'Race and ethnicity', 'Race with no athena equivalent', 'Mona', 'Nomatch', (s) => {
  // D-165: a FrontRunner race with no athena code in the prototype map can't
  // post ("Can't post: athena has no matching value"); the email still posts.
  s.fr.uds.race = ['Middle Eastern or North African'];
  s.athena.race = [{ code: '2106-3', label: 'White' }];
  s.athena.contact.email = 'mona.old@example.com';
});
scenario('c31-race-raw-code', 'Race and ethnicity', 'athena code with no label', 'Raquel', 'Rawcode', (s) => {
  s.fr.uds.race = ['Asian'];
  s.athena.race = [{ code: '2131-1', label: null }];
});
scenario('c31-no-uds-client', 'Race and ethnicity', 'Client without UDS', 'Clark', 'Nouds', (s) => {
  s.fr.clientHasUds = false;
  s.fr.uds = null;
  s.athena.race = [{ code: '2106-3', label: 'White' }];
});
scenario('c31-no-uds-profile', 'Race and ethnicity', 'Patient with no UDS profile', 'Penny', 'Noprofile', (s) => {
  s.fr.uds = null;
  s.athena.race = [{ code: '2106-3', label: 'White' }];
});

// ---- FrontRunner column (2g) ------------------------------------------------
// frontRunnerReadFails: which FrontRunner reads fail (D-193): 'all', or one
// of 'patient record' | 'guarantor' | 'employer' | 'uds' (or an array).
// A failed read blanks only its own rows; 'all' blanks the whole column.
scenario('c31-frontrunner-unavailable', 'FrontRunner column', 'FrontRunner unavailable (every read)', 'Fiona', 'Frdown', (s) => {
  // Every FrontRunner read fails; Retry succeeds. The values then match
  // athena, so Post shows "No changes to post".
  s.frontRunnerReadFails = 'all';
});

scenario('c31-frontrunner-guarantor-unavailable', 'FrontRunner column', 'Only the guarantor read fails', 'Gail', 'Guarantordown', (s) => {
  // Only the Guarantor section shows "—" with the message; everything else
  // loaded, and the email difference can still post (D-193).
  s.frontRunnerReadFails = 'guarantor';
  s.athena.contact.email = 'gail.old@example.com';
});

scenario('c31-frontrunner-uds-unavailable', 'FrontRunner column', 'UDS and employer reads fail', 'Una', 'Udsdown', (s) => {
  // Race, ethnicity and veteran (UDS) and the Employer rows show "—" with the
  // message on Identity and Employer; the other Identity rows still compare,
  // and the email difference still posts (D-193). Any Retry re-reads both
  // (D-196) and leaves staff's Include choices alone (D-197).
  s.frontRunnerReadFails = ['uds', 'employer'];
  s.athena.contact.email = 'una.old@example.com';
});

scenario('c31-frontrunner-retry-fails', 'FrontRunner column', 'FrontRunner unavailable, first Retry fails', 'Rhea', 'Retryfails', (s) => {
  // The patient-record read fails. First Retry: still unavailable, and the
  // loaded sections match, so the summary reads "No differences" (D-208).
  // Second Retry: values return, and the email differs, so its row comes
  // back included (D-191's recovery half). Email, not home phone: email is
  // always shown, home phone can be switched off per client (D-168).
  s.frontRunnerReadFails = 'patient record';
  s.frontRunnerRetryFailures = 1;
  s.athena.contact.email = 'rhea.old@example.com';
});

scenario('c31-athena-and-frontrunner-unavailable', 'FrontRunner column', 'athena and FrontRunner both unavailable', 'Bo', 'Bothdown', (s) => {
  // athena's failure blocks Demographics, so only "Demographics unavailable —
  // retry" shows, never the FrontRunner message. Retry brings athena back;
  // FrontRunner is still down, so its message shows then.
  s.athenaReadFails = true;
  s.frontRunnerReadFails = 'all';
});

// ---- As of labels (2i) ------------------------------------------------------
const FULL_DATES = {
  name: '2026-10-01', dob: '2026-10-01', sex: '2026-10-01', ssn: '2026-09-14',
  race: '2026-08-20', ethnicity: '2026-08-20', veteran: '2026-08-20',
  address: '2026-11-02', country: '2026-11-02', homePhone: '2026-10-28',
  mobilePhone: '2026-11-02', workPhone: '2026-10-28', email: '2026-07-15',
  g_name: '2026-06-30', g_dob: '2026-06-30', g_rel: '2026-06-30', g_addr: '2026-06-30',
  g_phone: '2026-09-09', g_email: '2026-06-30',
  emp_name: '2026-05-01', emp_phone: '2026-05-01', emp_addr: '2026-04-12',
};
scenario('c31-asof-dated', 'As of labels', 'Sections fully dated', 'Ada', 'Dated', (s) => {
  s.fr.fieldDates = { ...FULL_DATES };
});
scenario('c31-asof-one-undated', 'As of labels', 'One undated value', 'Una', 'Undated', (s) => {
  const dates = { ...FULL_DATES };
  delete dates.email; // Contact loses its label; the others keep theirs.
  s.fr.fieldDates = dates;
});

// ---- Posting (2b) -----------------------------------------------------------
scenario('c31-athena-changed', 'Posting', 'athena changed since the read', 'Chad', 'Changed', (s) => {
  s.athena.contact.email = 'chad.first@example.com';
  s.athena.contact.mobilePhone = '(555) 555-0188';
  // What a re-read at Confirm finds (keyed by row).
  s.athenaChangedSinceRead = { email: 'chad.desk@example.com' };
});
scenario('c31-partial-save', 'Posting', 'Partial save', 'Pat', 'Partial', (s) => {
  s.athena.contact.email = 'pat.old@example.com';
  s.athena.contact.homePhone = '(555) 555-0166';
  s.athena.guarantor.email = 'sam.old@example.com';
  s.postOutcome = { kind: 'partial', notSaved: ['email', 'g_email'] };
});
scenario('c31-switch-during-post', 'Posting', 'Patient switch during a post (saves)', 'Sid', 'Switchsaved', (s) => {
  // D-53: a 4-second mock post. Post, Confirm, then "Switch without reload" to
  // another patient; switch back and open Demographics: "Last post: saved to
  // athena", and athena now holds the posted values.
  s.athena.contact.email = 'sid.old@example.com';
  s.athena.contact.mobilePhone = '(555) 555-0185';
  s.postDelayMs = 4000;
});
scenario('c31-switch-during-post-partial', 'Posting', 'Patient switch during a post (partly saved)', 'Paz', 'Switchpartial', (s) => {
  // As above, but athena doesn't keep the email: reopening marks that row
  // "athena didn't save this change".
  s.athena.contact.email = 'paz.old@example.com';
  s.athena.contact.mobilePhone = '(555) 555-0184';
  s.postOutcome = { kind: 'partial', notSaved: ['email'] };
  s.postDelayMs = 4000;
});
scenario('c31-athena-unconfirmed', 'Posting', 'athena didn’t confirm the post', 'Una', 'Unconfirmed', (s) => {
  // D-215: the post went out but athena didn't answer. Staff see "athena
  // didn't confirm — checking what was saved"; the re-read finds the mobile
  // phone saved and the email not (D-216).
  s.athena.contact.email = 'una.old@example.com';
  s.athena.contact.mobilePhone = '(555) 555-0183';
  s.postOutcome = { kind: 'unconfirmed', notSaved: ['email'], checkMs: 1500 };
});
scenario('c31-athena-refused', 'Posting', 'athena refuses the whole post', 'Rae', 'Refused', (s) => {
  // D-226: athena rejects the post. One line says nothing was saved; every
  // included row is marked unsaved and stays included. No athena error text.
  s.athena.contact.email = 'rae.old@example.com';
  s.athena.contact.mobilePhone = '(555) 555-0182';
  s.postOutcome = { kind: 'refused' };
});
scenario('c31-athena-unreachable', 'Posting', 'athena can’t be reached', 'Uriel', 'Unreachable', (s) => {
  s.athena.contact.email = 'uriel.old@example.com';
  s.postOutcome = { kind: 'unreachable' };
});

const BY_ID = new Map(SCENARIOS.map((s) => [s.id, s]));

// Catalog for the switcher (ids, labels, groups only — no values).
export const C31_SCENARIO_CATALOG = Object.freeze(
  SCENARIOS.map((s) => Object.freeze({ id: s.id, group: s.group, label: s.label })),
);

export function isC31ScenarioId(patientId) {
  return BY_ID.has(patientId);
}

// Builds { patient, c31 } for a scenario id, deriving the patient from the
// base mock profile (same as the self-pay variant) so every other card still
// has the fields it reads. Returns null for any other id.
export function buildC31Scenario(patientId, basePatient) {
  const def = BY_ID.get(patientId);
  if (!def) return null;
  const fr = frontRunnerPerson(def.first, def.last);
  const s = {
    fr,
    athena: athenaFromFrontRunner(fr),
    recordState: { ...NO_FLAGS },
    recordStateMissing: false,
    role: { canPost: true },
    frontRunnerReadFails: null,
    // How many Retry clicks still fail before the read succeeds (2g).
    frontRunnerRetryFailures: 0,
    // athena's read fails (C-31: blocks Demographics) until Retry.
    athenaReadFails: false,
    // D-343: the athena read never answers (loading → still loading → 20 s
    // cutoff); the first Retry answers.
    athenaReadSlow: false,
    // D-340: athena fields Orion doesn't supply yet (shown as "—").
    athenaNotSupplied: [],
    athenaChangedSinceRead: null,
    postOutcome: { kind: 'saved', notSaved: [] },
    // How long the mock post takes (ms); long enough to switch mid-post (D-53).
    postDelayMs: 500,
    // D-45: the launched patient has no FrontRunner match.
    notInFrontRunner: false,
    // C-31 / D-198: athena has no version of the patient for this client.
    noAthenaVersion: false,
    // D-168: the client's athenahealth Postback configuration (Client
    // Configuration → Postback config), modelled per client. status:
    //   'not-configured' — not working yet for this client: every listed
    //                      field shows and posts by role (the default);
    //   'working'        — `on` decides: a listed field switched off is HIDDEN;
    //   'unreadable'     — working but couldn't be read: the panel shows
    //                      "Demographics unavailable — retry" (Retry re-reads
    //                      and gets every listed field switched on).
    // Switchable listed fields (name is always on): dob, sex, ssn, address, homePhone,
    // mobilePhone (athena's "cell phone").
    postback: { status: 'not-configured', on: null },
  };
  def.mutate(s);
  const patient = {
    ...basePatient,
    ...s.fr,
    _mock: true,
    id: patientId,
    mrn: `MRN-${patientId.toUpperCase()}`,
    // Kept for the profile card's legacy rows.
    race: s.fr.uds && s.fr.uds.race ? s.fr.uds.race.join(', ') : null,
    ethnicity: s.fr.uds ? s.fr.uds.ethnicity : null,
    emergencyContact: null,
  };
  return {
    patient,
    c31: {
      dataSource: 'mock',
      scenarioId: def.id,
      scenarioLabel: def.label,
      recordState: s.recordState,
      recordStateMissing: s.recordStateMissing,
      athena: s.athena,
      role: s.role,
      frontRunnerReadFails: s.frontRunnerReadFails,
      frontRunnerRetryFailures: s.frontRunnerRetryFailures,
      athenaReadFails: s.athenaReadFails,
      athenaReadSlow: s.athenaReadSlow,
      athenaNotSupplied: s.athenaNotSupplied,
      athenaChangedSinceRead: s.athenaChangedSinceRead,
      postOutcome: s.postOutcome,
      postDelayMs: s.postDelayMs,
      notInFrontRunner: s.notInFrontRunner,
      noAthenaVersion: s.noAthenaVersion,
      postback: s.postback,
    },
  };
}
