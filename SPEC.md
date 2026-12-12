# NextGen Sidecar prototype: UX spec

**Updated 2026-12-12.** Working prototype with synthetic data. Owner: Craig.
**Repo:** `crogersfrhc/NextGenSidecar`. It is the athena prototype (`crogersfrhc/app`, `athena-embed/`) with NextGen changes applied by `scripts/nextgenize.py`.

## 1. What this is

This is a clickable prototype of the FrontRunner Sidecar launched from NextGen Enterprise. It keeps the athena Sidecar's look, flows and copy, and changes only what the NextGen PRD requires. It is a **UX artifact, not a build**: nothing calls NextGen, Orion or Hasura, and posting is simulated.

On staging the real NextGen Sidecar is a launch probe plus a switched-off read lane (staging review, 2026-12-09). No screen or state exists there yet, so this prototype is the only place the v1 experience can be seen.

### Sources

| Source | As of | Used for |
|---|---|---|
| NextGen Sidecar PRD (Claude Doc) | rev 273, 2026-12-09 | Scope (6.1), layout (13.1), 36 states (13), SC-DAT, SC-WRT, SC-ACC |
| Staging review of `frhc-platform` | `staging` at b5d96d98, 2026-12-09 | What is built today (section 7) |
| athena prototype (`athena-embed/`) | d946c39c, 2026-12-07 | Starting point: every screen, flow and mock |
| NextGen App Launcher guides; NextGen Q&A | 2026-10-19 | Launch, locked encounters, no idempotency key |

## 2. How it is built

`scripts/nextgenize.py <athena-embed>` copies the athena prototype into this repo and applies about 30 named patches. Each patch fails loudly if athena changed the text it replaces, so a re-sync never drops a NextGen change silently. NextGen-only files are in `nextgen/`:

- `nextgen/nextgenStates.js`: the 36 PRD states, the coverage order dialog and the Next-phase tab toggle.
- `nextgen/nextgen.css`: their styles.

**To pick up new athena work:** pull `crogersfrhc/app`, run the script, fix any patch it reports, test, commit.

## 3. Scope (PRD 6.1 and 13.1)

| In the prototype | PRD disposition |
|---|---|
| Pre Check-In: readiness rollup, Demographics, Insurance, Real-Time Verification card | v1 (readiness P1) |
| Insurance to tertiary, in billing order | v1, P0 (SC-DAT-02) |
| Four checks: demographic verification, eligibility, discovery, credit | v1 (credit P1, display-only) |
| Checks tab: eligibility history, stored response, visit coverage verifications | v1, P1 (SC-DAT-11) |
| Post Data with FrontRunner / NextGen / Custom per row | v1, P0 (SC-DAT-03, SC-WRT-15) |
| Coverage order, patient-level | v1, P0 (SC-WRT-05; OQ-13) |
| Medicaid Renewal tab, with patient messaging | v1, P0 (messaging P1) |
| Account linking by email code | v1, P0; method still to decide |
| Appointment tab with Good Faith Estimates | **Next**: hidden; the demo panel can show it |

**Not in the prototype:**
- Financial Clearance and TPA member eligibility: Later.
- Rate Search: v2.
- Claim validation and claims: 2027.
- Guarantor: v2.
- Inactivate coverage: v2.
- Refresh NextGen after a write: v2.

## 4. Screen by screen: keep, remove, modify

### Header (13.1)

| Element | NextGen | Why |
|---|---|---|
| Name, status, MRN | **Keep** | The name always shows. athena's "athena Patient #" launch label is removed. |
| DOB | **Add** | 13.1 |
| Enterprise and practice names | **Add**, second line | SC-ACC-03 |
| Encounter ID | **Remove** | Not in 13.1. The encounter appears only in the locked-encounter state. |
| Post Data, Real-Time Verification | **Keep** | Post Data shows disabled when the user's role doesn't allow posting (SC-ACC-14). |

### Tabs

| Tab | NextGen |
|---|---|
| Pre Check-In | **Keep**, default |
| Medicaid Renewal | **Keep**, as athena (SC-DAT-16, SC-DAT-18) |
| Appointment | **Hide**. It is the Next phase (SC-DAT-09, SC-DAT-17). The demo panel checkbox shows it, labelled "Appointment (Next)". |
| Clearline | **Remove**. Claims are 2027 and Rate Search is v2. |

### Pre Check-In

| Card | NextGen | Notes |
|---|---|---|
| Patient Readiness | **Keep** | SC-DAT-10 |
| Demographics | **Modify** | Adds preferred name and marital status, which athena removed on 2026-12-05 but SC-DAT-01 keeps. SSN is masked; employer is display-only. |
| Insurance | **Modify** | Adds a Tertiary coverage (Texas Medicaid STAR in the mock). |
| Real-Time Verification | **Keep** | Four checks. Discovery's result lists all three coverages. |
| Financial Clearance, Member Eligibility | **Remove** | Later (CAP-25) |

### Post Data and the Insurance modal

| Element | NextGen | Notes |
|---|---|---|
| Demographic tab (athena's rebuilt tab) | **Keep**, relabelled | Columns read FrontRunner / NextGen / Custom. |
| SSN row | **Modify** | Masked in both columns. It can't be included and has no Custom value (SC-WRT-02, SC-WRT-15, D-429). |
| Primary, Secondary, Tertiary Insurance tabs | **Modify** | Tertiary is added in both modals. |
| Case policies, Checks tabs (Insurance modal) | **Keep** | Case policies are out of v1 pending OQ-22; the tab is kept as athena has it. |
| "Change insurance order" | **Replace** with "Change coverage order" | Sets each coverage to Primary, Secondary or Tertiary for the patient. Each position can be used once. No appointments are touched, unlike athena (D-36). |
| Simulated posting | **On** by default | Turn it off with `?c31Posting=off`. |
| Policyholder SSN | Already absent | Matches SC-WRT-18. |
| "Inactivate policy…" link | **Remove** | Inactivating a coverage is v2 (SC-WRT-16). "Discard new policy" stays for an unposted draft. |
| Prototype-only labels | **Remove** | No "NextGen = simulated values" or "mock values" notes, no "Prototype state" picker, no "Sample" tags or banners, no "Test note:" prefix. The data is still synthetic; the demo panel says so. |

### Layout

The prototype uses one responsive column up to 760 px, not athena's fixed 600 px frame (SC-NFR-02). Modals use up to 760 px.

## 5. Experience states (PRD 13)

All 36 states are in the demo panel's **Show state** menu, grouped as in the PRD. Each can be linked to directly with `#<key>` (for example `#write-failed`). `#next` opens with the Appointment tab shown.

Each state is shown in one of four ways:
- **Window:** replaces the whole Sidecar.
- **Banner:** sits at the top of a tab, says where it appears, and leaves the patient view usable.
- **Post Data result:** shows the outcome of a write.
- **Pairing:** the linking screen.

Each state also shows its PRD requirement ID.

| Group | State | Key | Shown as |
|---|---|---|---|
| Launch and patient | Loading | `loading` | Window |
| | Adding the patient | `adding-patient` | Window |
| | Patient not added yet | `patient-not-added` | Window |
| | Patient can't be added | `patient-cant-be-added` | Window |
| | More than one match | `more-than-one-match` | Window |
| | Coverage skipped | `coverage-skipped` | Banner, Pre Check-In |
| Access and set-up | Account not linked | `not-linked` | Pairing |
| | Linking code wrong or expired | `code-wrong` | Pairing, with tries left |
| | Access refused | `access-refused` | Window |
| | Practice not connected | `practice-not-connected` | Window |
| | Practice set-up gap | `setup-gap` | Window, worded apart from a permission refusal |
| | FrontRunner not enabled | `not-enabled` | Window |
| | Module not active | `module-not-active` | Banner |
| | Role doesn't allow | `role-doesnt-allow` | Banner; Post Data disabled |
| Reading NextGen | Demographics couldn't be read | `demographics-unreadable` | Banner |
| | No coverage on file | `no-coverage` | Banner |
| | Coverage couldn't be read | `coverage-unreadable` | Banner, never shown as "no insurance" |
| | Usage limit | `usage-limit` | Banner |
| Findings and checks | No findings | `no-findings` | Banner |
| | Findings to review | `findings` | Banner |
| | Check running | `check-running` | Banner |
| | Check failed | `check-failed` | Banner, with a support reference |
| | Eligibility re-run | `eligibility-rerun` | Banner: Run again or Cancel |
| | Active coverage on file | `active-coverage` | Banner: Run anyway or Cancel |
| | No past checks | `no-past-checks` | Banner |
| Writing to NextGen | No permission | `no-permission` | Post Data result |
| | Required field missing | `required-field` | Post Data result |
| | Locked encounter | `locked-encounter` | Banner |
| | Likely duplicate insurance | `duplicate` | Post Data result: Update the existing one, or Don't add it |
| | NextGen changed before save | `nextgen-changed` | Post Data result |
| | Write failed | `write-failed` | Post Data result. FrontRunner's plain-words reason; NextGen's own text is never shown. |
| | Write uncertain | `write-uncertain` | Post Data result: re-reads, then says "Not saved" and offers Fix and retry |
| Session and service | Session expired | `session-expired` | Window; says what was saved |
| | NextGen or FrontRunner unavailable | `unavailable` | Window |
| Medicaid Renewal | No Medicaid renewal case | `no-renewal-case` | Banner, Medicaid tab |
| | Message not sent | `message-not-sent` | Banner, Medicaid tab |

**Changed since 2026-11-13:**
- "Write failed" no longer shows "Invalid Payor Priorities", because NextGen's own text is never shown.
- "Likely duplicate" no longer offers "Add as a second coverage" (OQ-14).
- "Locked encounter" says "Continue with the changes NextGen allows".

## 6. Data

All data is synthetic.

- **Patient:** Olivia Torres, MRN 100242, DOB 03/14/1987.
- **Practice:** Lone Star Health Partners, Austin Family Medicine. Encounter E-558843 appears in the locked-encounter state.
- **Coverage:**
  - Primary: BCBS of Texas BlueChoice PPO.
  - Secondary: Aetna Choice POS II.
  - Tertiary: Texas Medicaid STAR.
- **Checks and Medicaid:** athena's mocks. The Medicaid sample case uses an Arizona-style member ID (AHCCCS) carried over from athena.
- **Hosted copy:** `scripts/build-static.mjs` writes `dist/`. A small mock API answers the app's `/api` calls in the browser. Checks answer "demo mode", so the app's own mocks run, as they do with the server.

## 7. Where the build is (staging review, 2026-12-09)

- **Requirements:** of 75, none is built; 16 are partial, 57 are not built, 1 contradicts and 1 can't be told.
- **Experience states:** none of the 36 is produced.
- **Launch:** a launch ends on the staff sign-in page.
- **Read lane, patient save and NextGen embed switch:** all off.
- **Screens, user link and writes:** none exist.
- **Shared embed:** its copy still names athena, it has no Try again, and its modal is fixed at 600 px (NXG-F-13, FR-4642).
- **SSN:** the portal's NextGen post-back list still marks SSN as postable (NXG-F-16). The prototype follows the PRD (D-429: never posted). Whether that applies to everyone or only the Sidecar still needs your ruling.

## 8. Prototype gaps

- **Credit display-only:** not verified. The PRD says credit must never feed Post Data or readiness.
- **RTV patient summary:** lists Primary and Secondary only; Tertiary is missing.
- **Discovered-coverage payer pick from the practice's NextGen payer list (SC-WRT-17):** not changed from athena.
- **Required-field and duplicate outcomes:** shown only as demo states, not from real Post Data behaviour.
- **Launch flow:** the SMART routes are still athena's. Nothing models the NextGen Enterprise launch.
- **Code names:** about 400 `athena*` names remain in code and comments. Only on-screen text was changed.

## 9. Open questions that change the screens

| ID | Question | Screen it affects |
|---|---|---|
| OQ-02 | Does a locked encounter block person-level insurance changes? | Locked-encounter banner |
| OQ-13 | Patient coverage order or the visit's? | Change coverage order |
| OQ-14 | Can a genuine second coverage be confirmed in the Sidecar? | Likely-duplicate result |
| OQ-19 | Patient match keys | More-than-one-match, can't-be-added |
| User linking | Email code or automatic? | Pairing screen; automatic removes it |
| NXG-F-16 | SSN off the post-back list for everyone, or the Sidecar only? | None in the Sidecar: SSN is never posted either way |

## 10. Run it

```
npm install
ATHENA_EMBED_PORT=8100 node server.js
# http://localhost:8100/              patient view
# http://localhost:8100/#not-linked   any state by key
# http://localhost:8100/#next         with the Next-phase Appointment tab
```

To rebuild from athena:
```
python3 scripts/nextgenize.py <path>/app/athena-embed
```

To build the hosted copy, run this with the server up:
```
node scripts/build-static.mjs
```
It writes `dist/`.
