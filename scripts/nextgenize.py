#!/usr/bin/env python3
"""Rebuild the NextGen Sidecar prototype from the athena prototype.

    python3 scripts/nextgenize.py <path-to>/athena-embed

Copies the athena prototype (crogersfrhc/app athena-embed/) into this repo and
applies the NextGen changes below. Every patch names the text it replaces and
fails loudly if athena has changed that text, so a re-sync never silently
drops a NextGen change. NextGen-only files live in nextgen/ and are copied in.

Source of each change: the NextGen Sidecar PRD (Claude Doc, rev 273,
2026-12-09) unless noted. See SPEC.md for the full keep/remove/modify list.
"""
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else None
if not SRC or not os.path.isfile(os.path.join(SRC, 'server.js')):
    sys.exit('usage: nextgenize.py <path-to-athena-embed>')

# ---------------------------------------------------------------- copy
for name in ('server.js',):
    shutil.copy2(os.path.join(SRC, name), os.path.join(ROOT, name))
for d in ('lib', 'public', 'views'):
    dst = os.path.join(ROOT, d)
    shutil.rmtree(dst, ignore_errors=True)
    shutil.copytree(os.path.join(SRC, d), dst)
os.remove(os.path.join(ROOT, 'lib', 'mrf-rates.js'))  # Rate Search is v2 (CAP-29)
shutil.copy2(os.path.join(ROOT, 'nextgen', 'nextgenStates.js'), os.path.join(ROOT, 'public', 'js', 'nextgenStates.js'))


def path(p):
    return os.path.join(ROOT, p)


def read(p):
    with open(path(p), encoding='utf-8') as f:
        return f.read()


def write(p, s):
    with open(path(p), 'w', encoding='utf-8') as f:
        f.write(s)


def sub(text, old, new, count=1, label=''):
    n = text.count(old)
    if n < count or (count == 1 and n != 1):
        sys.exit(f'PATCH FAILED ({label or old[:60]!r}): found {n} occurrence(s), expected {count}')
    return text.replace(old, new) if count != 1 else text.replace(old, new, 1)


# ---------------------------------------------------------------- server.js
s = read('server.js')
s = sub(s, "import { lookupMrfRates as defaultLookupMrfRates } from './lib/mrf-rates.js';\n", '', label='mrf import')
s = sub(s, "const lookupMrfRates = overrides.lookupMrfRates || defaultLookupMrfRates;",
        "const lookupMrfRates = overrides.lookupMrfRates || (async () => ({ ok: false, error: { code: 'not_in_scope', message: 'Rate Search is v2 for NextGen.' } }));",
        label='mrf default')
# All data is mocked, so the Medicaid Renewal sample case is on by default.
s = sub(s, "process.env.MEDICAID_RENEWAL_SAMPLE_DATA === '1'",
        "process.env.MEDICAID_RENEWAL_SAMPLE_DATA !== '0' /* NextGen prototype: samples on */",
        label='medicaid samples')
# Header context: enterprise and practice names (13.1, SC-ACC-03).
s = sub(s, "  mrn: 'MRN-100242',\n  status: 'Active',\n",
        "  mrn: 'MRN-100242',\n  status: 'Active',\n"
        "  // NextGen launch context (synthetic): enterprise and practice names for the header.\n"
        "  nextgen: { enterpriseName: 'Lone Star Health Partners', practiceName: 'Austin Family Medicine', encounterId: 'E-558843' },\n",
        label='mock nextgen context')
# Coverage to tertiary (SC-DAT-02): a third NextGen coverage.
s = sub(s, """        address: { line1: '4820 Bluebonnet Lane', line2: 'Apt 3B', city: 'Austin', state: 'TX', postalCode: '78745' },
      },
    },
  },
  // Case policies""", """        address: { line1: '4820 Bluebonnet Lane', line2: 'Apt 3B', city: 'Austin', state: 'TX', postalCode: '78745' },
      },
    },
    // NextGen: coverage to tertiary, in billing order (SC-DAT-02). Synthetic.
    tertiary: {
      payer: 'Texas Medicaid',
      planName: 'STAR Medicaid',
      insuranceType: 'Medicaid',
      insuranceId: 'INS-5003',
      packageId: 'PKG-4410',
      policyNote: null,
      athenaLastChecked: '2026-07-30',
      memberId: '512903377',
      groupNumber: '',
      relationship: 'Self',
      effectiveDate: '2026-03-01',
      status: 'Active',
      policyholder: {
        firstName: 'Olivia',
        lastName: 'Torres',
        dateOfBirth: '1987-03-14',
        sex: 'Female',
        address: { line1: '4820 Bluebonnet Lane', line2: 'Apt 3B', city: 'Austin', state: 'TX', postalCode: '78745' },
      },
    },
  },
  // Case policies""", label='tertiary coverage')
# Policy notes read as real notes, not "Test note:" (prototype-only label).
s = s.replace("policyNote: 'Test note: ", "policyNote: '")
write('server.js', s)

# ---------------------------------------------------------------- app.js
a = read('public/js/app.js')

# Cards not in NextGen v1 (6.1): Financial Clearance and TPA are Later (CAP-25),
# appointments and GFE are Next (CAP-12, CAP-27), Rate Search v2, claims 2027.
for call in ('renderFinancialClearanceCard(p, context);', 'renderMemberEligibilityCard();',
             'renderMrfRateSearchCard(p);', 'renderClaimValidationCard(p);'):
    a = sub(a, '    ' + call + '\n', '    // NextGen: not in v1 — ' + call + '\n', label=call)

# Tabs (13.1): v1 is Pre Check-In and Medicaid Renewal. Clearline is gone; the
# Appointment tab stays as a "Next" preview the demo panel can show.
a = sub(a, "      { id: 'tab-appointment', label: 'Appointment' },\n      { id: 'tab-clearline', label: 'Clearline' },\n",
        "      { id: 'tab-appointment', label: 'Appointment (Next)' },\n", label='tabs')

# Header (13.1): the patient's name always; DOB; enterprise and practice names.
a = sub(a, """    var isAthenaLaunch = isAthenaSourceContext(context);
    if (isAthenaLaunch) {
      setText('p-name', 'athena Patient #' + context.patientId);
    } else {
      setText('p-name', p.name.full);
    }
""", """    // NextGen (13.1): name, MRN and DOB, plus the enterprise and practice names.
    setText('p-name', p.name.full);
    window.__ngPatient = p;
    setText('p-dob', p.dateOfBirth ? fmtNgDate(p.dateOfBirth) : '\\u2014');
    setText('p-org', (p.nextgen && [p.nextgen.enterpriseName, p.nextgen.practiceName].filter(Boolean).join(' \\u00B7 ')) || '\\u2014');
""", label='header')
a = sub(a, "  function isAthenaSourceContext(context) {",
        "  function fmtNgDate(iso) { var m = /^(\\d{4})-(\\d{2})-(\\d{2})/.exec(iso || ''); return m ? m[2] + '/' + m[3] + '/' + m[1] : iso; }\n\n  function isAthenaSourceContext(context) {",
        label='date helper')

# Demographics (SC-DAT-01): NextGen keeps preferred name and marital status.
a = sub(a, "    setText('d-race', p.race);\n",
        "    setText('d-preferred', p.name && p.name.preferred);\n    setText('d-marital', p.maritalStatus);\n    setText('d-race', p.race);\n",
        label='demographics rows')

# Coverage to tertiary (SC-DAT-02, SC-WRT-05).
a = sub(a, "    function rankLabel(rank) { return rank === 'primary' ? 'Primary' : 'Secondary'; }",
        "    function rankLabel(rank) { return rank === 'primary' ? 'Primary' : rank === 'tertiary' ? 'Tertiary' : 'Secondary'; }",
        label='rankLabel')
a = sub(a, "pills.appendChild(el('span', 'ins-pill ins-pill-rank', rank === 'primary' ? 'Primary' : 'Secondary'));",
        "pills.appendChild(el('span', 'ins-pill ins-pill-rank', rank === 'primary' ? 'Primary' : rank === 'tertiary' ? 'Tertiary' : 'Secondary'));",
        label='rank pill')
a = sub(a, "    if (ins.secondary) wrap.appendChild(planBlock('secondary', ins.secondary, INSURANCE_CARD_ENRICHMENT.secondary || {}));\n",
        "    if (ins.secondary) wrap.appendChild(planBlock('secondary', ins.secondary, INSURANCE_CARD_ENRICHMENT.secondary || {}));\n"
        "    // NextGen: coverage to tertiary (SC-DAT-02).\n"
        "    if (ins.tertiary) wrap.appendChild(planBlock('tertiary', ins.tertiary, INSURANCE_CARD_ENRICHMENT.tertiary || INSURANCE_CARD_ENRICHMENT.secondary || {}));\n",
        label='tertiary card')
a = sub(a, "        { key: 'secondary', label: 'Secondary Insurance', defs: buildInsuranceDefs(p, 'secondary'), payer: insurancePolicyName(p, 'secondary') },\n",
        "        { key: 'secondary', label: 'Secondary Insurance', defs: buildInsuranceDefs(p, 'secondary'), payer: insurancePolicyName(p, 'secondary') },\n"
        "      ].concat(p.insurance && p.insurance.tertiary ? [\n"
        "        // NextGen: coverage to tertiary (SC-DAT-02).\n"
        "        { key: 'tertiary', label: 'Tertiary Insurance', defs: buildInsuranceDefs(p, 'tertiary'), payer: insurancePolicyName(p, 'tertiary') },\n"
        "      ] : []).concat([\n",
        label='post modal tertiary')
a = sub(a, "        // staff keep it off particular appointments with Change insurance order.\n      ],\n",
        "        // staff keep it off particular appointments with Change insurance order.\n      ]),\n",
        label='post modal close')
a = sub(a, "            { key: 'secondary', label: 'Secondary Insurance', defs: secondaryDefs, payer: insurancePolicyName(p, 'secondary'), afterRows: noteHook('secondary') },\n",
        "            { key: 'secondary', label: 'Secondary Insurance', defs: secondaryDefs, payer: insurancePolicyName(p, 'secondary'), afterRows: noteHook('secondary') },\n"
        "          ].concat(p.insurance && p.insurance.tertiary ? [\n"
        "            { key: 'tertiary', label: 'Tertiary Insurance', defs: buildInsuranceDefs(p, 'tertiary'), payer: insurancePolicyName(p, 'tertiary'), afterRows: noteHook('tertiary') },\n"
        "          ] : []).concat([\n",
        label='insurance modal tertiary')
a = sub(a, "            buildChecksTabDef(),\n          ],\n",
        "            buildChecksTabDef(),\n          ]),\n", label='insurance modal close')

# Coverage order (SC-WRT-05): NextGen sets the patient's order, not
# appointments (athena D-36). The button opens nextgenStates.js's dialog.
a = sub(a, "        label: 'Change insurance order',\n        variant: 'outline',\n        id: 'insurance-change-insurance-order',\n",
        "        label: 'Change coverage order',\n        variant: 'outline',\n        id: 'insurance-change-insurance-order',\n",
        label='order label')
a = sub(a, "          if (!changeInsuranceOrderAvailability().enabled) return;\n          openChangeInsuranceOrder({ order: athenaPolicyOrder(), appointmentIds: [], source: 'button' });\n",
        "          // NextGen: patient-level coverage order (SC-WRT-05).\n"
        "          if (window.NextGenStates) window.NextGenStates.openCoverageOrder(currentPatient);\n",
        label='order click')
a = sub(a, "  function changeInsuranceOrderAvailability() {\n    var reason = cioUnavailableReason();\n",
        "  function changeInsuranceOrderAvailability() {\n"
        "    // NextGen: patient-level order needs two or more coverages, no appointments.\n"
        "    var ins = (currentPatient && currentPatient.insurance) || {};\n"
        "    var n = ['primary', 'secondary', 'tertiary'].filter(function (r) { return ins[r]; }).length;\n"
        "    var reason = n < 2 ? 'Only one coverage on file.' : '';\n",
        label='order availability')

# SSN is shown masked but never posted (SC-WRT-02, D-429); no Custom value (SC-WRT-15).
a = sub(a, "differs: ssnDiff, includable: !m2Blank(frFull) && !!ath && (ssnDiff || last4Mode), defaultInclude: ssnDiff,",
        "differs: ssnDiff, includable: false /* NextGen: SSN is never posted (D-429) */, defaultInclude: false,",
        label='ssn not postable')
a = sub(a, "      fr: m2Text(frFull || m2SsnMask(p.ssnLast4)),\n      ath: m2Text(last4Mode ? m2SsnMask(athLast4) : athFull),\n      fullSsn: !m2Blank(frFull) || (!last4Mode && !m2Blank(athFull)),",
        "      // NextGen: SSN is masked, display-only (SC-DAT-01).\n      fr: m2Text(m2SsnMask(frLast4 || p.ssnLast4)),\n      ath: m2Text(m2SsnMask(athLast4)),\n      fullSsn: false,",
        label='ssn masked')
a = sub(a, "      ssn: (function () {\n        var last4Mode = m2SsnLast4Mode(ath);",
        "      // NextGen: SSN offers no Custom value (SC-WRT-15, D-429).\n      ssn: null && (function () {\n        var last4Mode = m2SsnLast4Mode(ath);",
        label='ssn no custom')
a = sub(a, "var M2_POSTBACK_LISTED = { dob: true, sex: true, ssn: true,",
        "var M2_POSTBACK_LISTED = { dob: true, sex: true, ssn: false /* NextGen: D-429 */,",
        label='ssn postback list')

# Insurance discovery mock outcome lists all three coverages.
a = sub(a, "result: '2 active policies found \\u2014 Blue Cross Blue Shield of Texas (Primary), Aetna (Secondary). No additional coverage identified.',",
        "result: '3 active policies found \\u2014 Blue Cross Blue Shield of Texas (Primary), Aetna (Secondary), Texas Medicaid (Tertiary). No additional coverage identified.',",
        label='discovery text')

# Compare columns: FrontRunner / NextGen / Custom (SC-WRT-15).
a = sub(a, "['', 'FrontRunner', 'athena', 'Custom']", "['', 'FrontRunner', 'NextGen', 'Custom']", label='compare header')

# M2 Demographic tab: column header, and simulated posting on by default
# (all data is mocked; ?c31Posting=off turns it off).
a = sub(a, "[['frhc', 'FrontRunner'], ['existing', 'athena']]", "[['frhc', 'FrontRunner'], ['existing', 'NextGen']]", label='m2 header')
a = sub(a, "return new URLSearchParams(window.location.search).get('c31Posting') === 'on';",
        "return new URLSearchParams(window.location.search).get('c31Posting') !== 'off'; /* NextGen prototype: simulated posting on */",
        label='m2 posting')

# Inactivate a coverage is v2 (SC-WRT-16): no "Inactivate policy" link. A
# draft policy keeps "Discard new policy" (that's not an inactivation).
a = sub(a, "      bar.appendChild(topRow);\n",
        "      bar.appendChild(topRow);\n      if (!isDraft) bar.hidden = true; // NextGen: inactivate is v2 (SC-WRT-16)\n",
        label='inactivate link')

# Prototype-only labels: no "NextGen = simulated/mock values" source notes
# (live and unavailable notes stay), and no "Prototype state" picker.
a = sub(a, "        srcText = 'athena = simulated values (live lane not configured)';\n      }\n      var srcNote = el('div', 'cmp-existing-source', srcText);\n",
        "        srcText = ''; // NextGen: no prototype-only source note\n      }\n      var srcNote = el('div', 'cmp-existing-source', srcText);\n      if (!srcText) srcNote.hidden = true;\n",
        label='source note compare')
a = sub(a, "      if (model.c31) text = 'athena = mock values (prototype scenario)';\n      else if (currentAthenaDemographicsMeta.source === 'orion') text = 'athena = live values (via Orion)';\n      else text = 'athena = simulated values (live lane not configured)';\n      var n = el('div', 'cmp-existing-source', text);\n",
        "      if (model.c31) text = ''; // NextGen: no prototype-only source note\n      else if (currentAthenaDemographicsMeta.source === 'orion') text = 'athena = live values (via Orion)';\n      else text = '';\n      var n = el('div', 'cmp-existing-source', text);\n      if (!text) n.hidden = true;\n",
        label='source note m2')
a = sub(a, "      if (!catalog.length || isAthenaSourceContext(currentAthenaContext)) return null;\n",
        "      return null; // NextGen: prototype-only state picker removed\n",
        label='prototype state picker')

# Layout (13.1, SC-NFR-02): one responsive column, not a fixed 600 px frame.
a = a.replace("maxWidth: '600px'", "maxWidth: 'min(760px, 100%)'")

# On-screen wording: athena -> NextGen, only inside string literals that read
# as prose (contain a space), never in identifiers, keys or comments.
lit = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"")


def reword(m):
    q = "'" if m.group(1) is not None else '"'
    t = m.group(1) if m.group(1) is not None else m.group(2)
    if 'thena' not in t or ' ' not in t:
        return m.group(0)
    u = (t.replace('athenaOne', 'NextGen').replace('athenaNet', 'NextGen').replace('athenahealth', 'NextGen')
          .replace('Athena', 'NextGen').replace('athena', 'NextGen'))
    return q + u + q


out = []
for line in a.split('\n'):
    st = line.lstrip()
    out.append(line if st.startswith('//') or st.startswith('*') else lit.sub(reword, line))
a = '\n'.join(out)
write('public/js/app.js', a)

# ---------------------------------------------------------------- styles.css
c = read('public/css/styles.css')
c = sub(c, "  max-width: 600px;\n  margin: 0 auto;\n}", "  /* NextGen (SC-NFR-02): one responsive column for the tab and the floating window. */\n  max-width: 760px;\n  margin: 0 auto;\n}",
        label='layout width')
c += '\n' + read('nextgen/nextgen.css')
write('public/css/styles.css', c)

# ---------------------------------------------------------------- index.html
h = read('views/index.html')
h = sub(h, 'FrontRunner — Patient Profile (athenaOne)', 'FrontRunner — Patient Profile (NextGen)', label='title')
h = sub(h, """        This app is waiting for athenaOne to provide a patient. Open it from within a
        patient's chart in athenaOne, and the matching FrontRunner profile will load
        automatically.""", """        This app is waiting for NextGen to provide a patient. Open it from the
        patient's chart in NextGen Enterprise, and the matching FrontRunner profile
        will load automatically.""", label='waiting copy')
h = sub(h, """            <span>MRN <strong id="p-mrn">—</strong></span>
          </div>""", """            <span>MRN <strong id="p-mrn">—</strong></span>
            <span>DOB <strong id="p-dob">—</strong></span>
          </div>
          <div class="identity-meta ng-org-line"><span id="p-org">—</span></div>""", label='header html')
h = sub(h, """            <div class="kv-row"><span class="kv-label">Race</span>""",
        """            <!-- NextGen (SC-DAT-01) keeps preferred name and marital status. -->
            <div class="kv-row"><span class="kv-label">Preferred name</span><span class="kv-value" id="d-preferred">—</span></div>
            <div class="kv-row"><span class="kv-label">Marital status</span><span class="kv-value" id="d-marital">—</span></div>
            <div class="kv-row"><span class="kv-label">Race</span>""", label='demographics html')
h = re.sub(r'  <!-- Demo controls: visible only when running outside athenaOne -->.*?    <output id="demo-output"',
           """  <!-- Demo controls: visible only outside NextGen -->
  <aside id="demo-panel" class="demo-panel" aria-label="Demo controls" hidden>
    <div class="demo-head">
      <span class="badge badge-amber">Demo mode</span>
      <span class="muted">NextGen prototype — all data is synthetic</span>
    </div>
    <div class="demo-states">
      <label for="ng-state-select" class="muted">Show state (PRD §13):</label>
      <select id="ng-state-select" class="ng-select"></select>
      <button type="button" class="btn btn-sm" id="ng-state-reset">Reset</button>
    </div>
    <label class="demo-states muted"><input type="checkbox" id="ng-show-next" /> Show the Appointment tab (Next phase, not v1)</label>
    <output id="demo-output\"""", h, count=1, flags=re.S)
if 'ng-state-select' not in h:
    sys.exit('PATCH FAILED (demo panel)')
h = sub(h, '  <script src="/public/js/app.js"></script>',
        '  <script src="/public/js/app.js"></script>\n  <script src="/public/js/nextgenStates.js"></script>', label='script tag')
write('views/index.html', h)

print('NextGen prototype rebuilt from', SRC)
