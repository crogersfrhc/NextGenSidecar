/*
 * NextGen Sidecar prototype — PRD §13 experience states, coverage order, and
 * the Next-phase Appointment tab toggle.
 *
 * Source: NextGen Sidecar PRD (Claude Doc), §13 (36 states), §13.1, SC-WRT-05,
 * rev 273, 2026-12-09. Copy is the PRD's starting copy, for UX review. Every
 * state has a message and a next step; none ends in a blank window or a raw
 * error, and NextGen's own error text is never shown (SC-WRT-07).
 *
 * Kinds:
 *   window   replaces the whole Sidecar (launch, access, session, outage)
 *   pairing  the email-code linking screen (SC-ACC-11)
 *   banner   sits at the top of a tab; the patient view stays usable
 *   outcome  the result of a Post Data write (SC-WRT-07, SC-WRT-14)
 *
 * Demo only: states are reached from the demo panel's menu or #<state-key>.
 * In a live build each comes from the real launch, read, check or write.
 * Styling is via classes (nextgen.css); the embed CSP blocks inline styles.
 */
(function () {
  'use strict';

  var REF = 'Support reference FR-7Q2K9';

  var GROUPS = [
    ['Launch and patient', [
      { key: 'loading', label: 'Loading', kind: 'window', spinner: true,
        title: 'Loading Olivia Torres…', body: 'Getting the patient from NextGen and FrontRunner.', req: 'SC-LCH-06' },
      { key: 'adding-patient', label: 'Adding the patient', kind: 'window', spinner: true,
        title: 'FrontRunner is adding the patient', body: 'This patient is new to FrontRunner. Patient data and checks appear when the save finishes.', req: 'SC-DAT-06' },
      { key: 'patient-not-added', label: 'Patient not added yet', kind: 'window', icon: '⚠️',
        title: 'FrontRunner is unavailable right now — try again.', body: REF + '.', next: 'Try again', req: 'SC-DAT-06' },
      { key: 'patient-cant-be-added', label: 'Patient can’t be added', kind: 'window', icon: '⛔',
        title: 'FrontRunner can’t add this patient', body: 'The chart has no MRN, and FrontRunner can’t match or create the patient. ' + REF + '.', next: 'Contact support', req: 'SC-DAT-06' },
      { key: 'more-than-one-match', label: 'More than one match', kind: 'window', icon: '⚠️',
        title: 'This patient matches more than one FrontRunner record.', body: 'Contact support. ' + REF + '.', next: 'Contact support', req: 'SC-LCH-10' },
      { key: 'coverage-skipped', label: 'Coverage skipped', kind: 'banner', tone: 'warn', where: 'Pre Check-In',
        title: '1 coverage from NextGen couldn’t be added to FrontRunner.', body: 'Contact support with ' + REF.toLowerCase() + '.', next: 'Contact support', req: 'SC-DAT-06' },
    ]],
    ['Access and set-up', [
      { key: 'not-linked', label: 'Account not linked', kind: 'pairing', req: 'SC-ACC-11' },
      { key: 'code-wrong', label: 'Linking code wrong or expired', kind: 'pairing', codeError: true, req: 'SC-ACC-11' },
      { key: 'access-refused', label: 'Access refused', kind: 'window', icon: '🔒',
        title: 'Your FrontRunner account doesn’t have access to this client', body: 'Your user is linked but has no grant for Austin Family Medicine.', next: 'Ask your practice administrator', secondary: 'Contact FrontRunner support', req: 'SC-ACC-13' },
      { key: 'practice-not-connected', label: 'Practice not connected', kind: 'window', icon: '🔌',
        title: 'This practice isn’t connected to FrontRunner', body: 'Austin Family Medicine hasn’t been authorized for FrontRunner.', next: 'Contact your practice’s NextGen administrator', req: 'SC-ACC-02' },
      { key: 'setup-gap', label: 'Practice set-up gap', kind: 'window', icon: '🛠️',
        title: 'FrontRunner isn’t set up for this practice in NextGen', body: 'This isn’t about your permissions. FrontRunner’s app has no access to this practice’s NextGen database yet.', next: 'Contact FrontRunner support', req: 'SC-ACC-02' },
      { key: 'not-enabled', label: 'FrontRunner not enabled', kind: 'window', icon: '⏸️',
        title: 'FrontRunner isn’t turned on for this practice', body: 'NextGen is turned off for this client in FrontRunner.', next: 'Contact FrontRunner support', req: 'SC-ACC-06' },
      { key: 'module-not-active', label: 'Module not active', kind: 'banner', tone: 'neutral', where: 'Real-Time Verification',
        title: 'Credit check isn’t active for this client', body: 'Your organization hasn’t added this check.', req: 'SC-ACC-06' },
      { key: 'role-doesnt-allow', label: 'Role doesn’t allow', kind: 'banner', tone: 'neutral', where: 'Post Data button',
        title: 'Your role doesn’t allow this — ask your practice administrator.', body: 'Post Data shows disabled for users without a Real-Time posting role. Reading the patient needs no role.', req: 'SC-ACC-14', disablePost: true },
    ]],
    ['Reading NextGen', [
      { key: 'demographics-unreadable', label: 'Demographics couldn’t be read', kind: 'banner', tone: 'bad', where: 'Demographics card',
        title: 'Couldn’t read demographics from NextGen', body: 'No values are shown until a read succeeds.', next: 'Try again', req: 'SC-DAT-01' },
      { key: 'no-coverage', label: 'No coverage on file', kind: 'banner', tone: 'neutral', where: 'Insurance card',
        title: 'No insurance on file in NextGen', body: 'Discovery can search for active coverage.', next: 'Run discovery', req: 'SC-DAT-02' },
      { key: 'coverage-unreadable', label: 'Coverage couldn’t be read', kind: 'banner', tone: 'bad', where: 'Insurance card',
        title: 'Couldn’t read insurance from NextGen', body: 'This is a failed read, not “no insurance”.', next: 'Try again', req: 'SC-DAT-02' },
      { key: 'usage-limit', label: 'Usage limit', kind: 'banner', tone: 'neutral', where: 'Pre Check-In', spinner: true,
        title: 'Waiting for NextGen — retrying', body: 'NextGen’s usage limit was reached. FrontRunner retries on its own.', req: 'SC-NFR-09' },
    ]],
    ['Findings and checks', [
      { key: 'no-findings', label: 'No findings', kind: 'banner', tone: 'ok', where: 'Pre Check-In',
        title: 'Everything we checked matches NextGen', body: 'Last checked 12/10/2026 9:41 AM.', next: 'Run a check', action: 'rtv', req: 'SC-DAT-03' },
      { key: 'findings', label: 'Findings to review', kind: 'banner', tone: 'warn', where: 'Pre Check-In',
        title: '4 differences from NextGen', body: 'Review them side by side, then post or dismiss.', next: 'Review in Post Data', secondary: 'Dismiss', action: 'post', req: 'SC-DAT-03' },
      { key: 'check-running', label: 'Check running', kind: 'banner', tone: 'neutral', where: 'Real-Time Verification', spinner: true,
        title: 'Checking eligibility…', body: 'BlueChoice PPO, date of service 12/10/2026.', req: 'SC-DAT-12, 14, 15' },
      { key: 'check-failed', label: 'Check failed', kind: 'banner', tone: 'bad', where: 'Real-Time Verification',
        title: 'Eligibility couldn’t be completed', body: 'The payer didn’t respond. ' + REF + '.', next: 'Try again', req: 'SC-DAT-14' },
      { key: 'eligibility-rerun', label: 'Eligibility re-run', kind: 'banner', tone: 'warn', where: 'Real-Time Verification',
        title: 'Eligibility ran 4 days ago. Run again?', body: 'Same policy and date of service. Checks are billed.', next: 'Run again', secondary: 'Cancel', req: 'SC-DAT-07' },
      { key: 'active-coverage', label: 'Active coverage on file', kind: 'banner', tone: 'warn', where: 'Insurance Discovery',
        title: 'Active coverage is already on file.', body: 'BlueChoice PPO is active. Discovery may find nothing new.', next: 'Run anyway', secondary: 'Cancel', req: 'SC-DAT-15' },
      { key: 'no-past-checks', label: 'No past checks', kind: 'banner', tone: 'neutral', where: 'Checks tab',
        title: 'No eligibility checks have run for this patient', body: 'Past checks appear here, newest first.', next: 'Run eligibility', action: 'rtv', req: 'SC-DAT-11' },
    ]],
    ['Writing to NextGen', [
      { key: 'no-permission', label: 'No permission', kind: 'outcome', tone: 'bad',
        title: 'Your NextGen access doesn’t allow this change', body: 'Nothing was saved to Primary Insurance.', next: 'Ask your practice’s NextGen administrator', req: 'SC-ACC-05' },
      { key: 'required-field', label: 'Required field missing', kind: 'outcome', tone: 'warn',
        title: 'This practice requires Group number', body: 'Fill it in before posting Secondary Insurance, or cancel this change.', next: 'Fill the field', secondary: 'Cancel', action: 'post', req: 'SC-WRT-08' },
      { key: 'locked-encounter', label: 'Locked encounter', kind: 'banner', tone: 'warn', where: 'Post Data',
        title: 'Encounter E-558843 is locked in NextGen', body: 'Insurance changes can’t attach to this encounter. You can continue with the changes NextGen allows.', next: 'Continue', action: 'post', req: 'SC-WRT-09' },
      { key: 'duplicate', label: 'Likely duplicate insurance', kind: 'outcome', tone: 'warn',
        title: 'NextGen already has a matching coverage', body: 'Aetna Choice POS II · Member ID W2049913 (Secondary) looks like the coverage you’re adding.', next: 'Update the existing coverage', secondary: 'Don’t add it', req: 'SC-WRT-04' },
      { key: 'nextgen-changed', label: 'NextGen changed before save', kind: 'outcome', tone: 'warn',
        title: 'NextGen changed since you opened this.', body: 'Nothing was saved — choose for each field, then confirm again.', next: 'Choose per field', action: 'post', req: 'SC-WRT-14' },
      { key: 'write-failed', label: 'Write failed', kind: 'outcome', tone: 'bad',
        title: 'NextGen didn’t save this change', body: 'Two coverages can’t share the Secondary position. Change the coverage order and try again.', next: 'Fix and retry', secondary: 'Dismiss', action: 'order', req: 'SC-WRT-07' },
      { key: 'write-uncertain', label: 'Write uncertain', kind: 'outcome', tone: 'neutral', spinner: true, settle: true,
        title: 'We couldn’t confirm this saved', body: 'Checking NextGen again for Primary Insurance… Don’t post it again yet.', req: 'SC-WRT-14' },
    ]],
    ['Session and service', [
      { key: 'session-expired', label: 'Session expired', kind: 'window', icon: '⏱️',
        title: 'Please reopen FrontRunner from the patient’s record', body: 'Your 60-minute session ended. Primary Insurance was saved before it ended; nothing else was.', next: 'Relaunch', req: 'SC-LCH-08' },
      { key: 'unavailable', label: 'NextGen or FrontRunner unavailable', kind: 'window', icon: '⚠️',
        title: 'FrontRunner can’t reach NextGen right now', body: 'Try again in a few minutes.', next: 'Try again', secondary: 'Status page', req: 'SC-LCH-12' },
    ]],
    ['Medicaid Renewal', [
      { key: 'no-renewal-case', label: 'No Medicaid renewal case', kind: 'banner', tone: 'neutral', where: 'Medicaid Renewal', tab: 'tab-medicaid-renewal',
        title: 'No Medicaid renewal case for this patient', body: 'FrontRunner isn’t tracking a renewal for Olivia Torres.', next: 'Start a case', req: 'SC-DAT-16' },
      { key: 'message-not-sent', label: 'Message not sent', kind: 'banner', tone: 'bad', where: 'Medicaid Renewal', tab: 'tab-medicaid-renewal',
        title: 'Message not sent', body: 'Olivia Torres hasn’t consented to text messages. Nothing went out.', req: 'SC-DAT-18' },
    ]],
  ];

  var STATES = [];
  GROUPS.forEach(function (g) { g[1].forEach(function (s) { s.group = g[0]; STATES.push(s); }); });

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function find(key) { return STATES.filter(function (x) { return x.key === key; })[0]; }

  var timers = [];
  function clear() {
    timers.forEach(clearTimeout); timers = [];
    ['ng-window', 'ng-banner'].forEach(function (id) {
      var n = $(id);
      if (n && n.parentNode) n.parentNode.removeChild(n);
    });
    var profile = $('state-profile');
    if (profile) profile.hidden = false;
    var post = $('post-data-btn');
    if (post) { post.disabled = false; post.removeAttribute('title'); post.classList.remove('ng-disabled'); }
  }

  function clickTab(id) { var b = $('tabbtn-' + id); if (b) b.click(); }

  function primaryHandler(s) {
    return function () {
      if (s.action === 'post') { clear(); var b = $('post-data-btn'); if (b) b.click(); }
      else if (s.action === 'rtv') { clear(); var r = $('rtv-btn'); if (r) r.click(); }
      else if (s.action === 'order') { clear(); openCoverageOrder(window.__ngPatient); }
      else apply('profile');
    };
  }

  function actions(s) {
    var row = el('div', 'ng-actions');
    if (s.next) {
      var b = el('button', 'btn btn-primary', s.next);
      b.type = 'button';
      b.addEventListener('click', primaryHandler(s));
      row.appendChild(b);
    }
    if (s.secondary) {
      var c = el('button', 'btn ng-btn-secondary', s.secondary);
      c.type = 'button';
      c.addEventListener('click', function () { apply('profile'); });
      row.appendChild(c);
    }
    return row;
  }

  function reqLine(s) { return el('div', 'ng-req', 'PRD ' + s.req); }

  function renderWindow(s) {
    var profile = $('state-profile');
    profile.hidden = true;
    var w = el('section', 'state-panel ng-window');
    w.id = 'ng-window';
    w.setAttribute('aria-live', 'polite');
    if (s.spinner) { var sp = el('div', 'spinner'); sp.setAttribute('aria-hidden', 'true'); w.appendChild(sp); }
    if (s.icon) { var ic = el('div', 'state-icon', s.icon); ic.setAttribute('aria-hidden', 'true'); w.appendChild(ic); }
    w.appendChild(el('h1', null, s.title));
    w.appendChild(el('p', 'muted', s.body));
    w.appendChild(actions(s));
    w.appendChild(reqLine(s));
    profile.parentNode.insertBefore(w, profile);
  }

  function renderBanner(s) {
    var tabId = s.tab || 'tab-precheckin';
    clickTab(tabId);
    var panel = $(tabId) || $('state-profile');
    var b = el('div', 'ng-banner ng-tone-' + (s.tone || 'neutral'));
    b.id = 'ng-banner';
    b.setAttribute('role', s.tone === 'bad' ? 'alert' : 'status');
    b.appendChild(el('div', 'ng-banner-kind', s.kind === 'outcome' ? 'Post Data result' : 'Shown in: ' + s.where));
    var head = el('div', 'ng-banner-title');
    var sp = null;
    if (s.spinner) { sp = el('span', 'spinner ng-spinner-sm'); sp.setAttribute('aria-hidden', 'true'); head.appendChild(sp); }
    var titleText = document.createTextNode(s.title);
    head.appendChild(titleText);
    b.appendChild(head);
    var body = el('div', 'ng-banner-body', s.body);
    b.appendChild(body);
    var acts = actions(s);
    b.appendChild(acts);
    b.appendChild(reqLine(s));
    panel.insertBefore(b, panel.firstChild);
    if (s.disablePost) {
      var post = $('post-data-btn');
      if (post) { post.disabled = true; post.title = s.title; post.classList.add('ng-disabled'); }
    }
    if (s.settle) {
      // Write uncertain: after the re-read, say saved or not saved. A retry is
      // offered only when the re-read shows the change didn't land (SC-WRT-14).
      timers.push(setTimeout(function () {
        if (sp && sp.parentNode) sp.parentNode.removeChild(sp);
        titleText.nodeValue = 'Not saved';
        body.textContent = 'NextGen doesn’t have the change to Primary Insurance. You can fix it and post again.';
        b.className = 'ng-banner ng-tone-bad';
        var retry = el('button', 'btn btn-primary', 'Fix and retry');
        retry.type = 'button';
        retry.addEventListener('click', function () { clear(); var p = $('post-data-btn'); if (p) p.click(); });
        acts.appendChild(retry);
      }, 2500));
    }
  }

  // Account not linked / code wrong: email-code pairing (SC-ACC-11).
  function renderPairing(s) {
    var profile = $('state-profile');
    profile.hidden = true;
    var w = el('section', 'state-panel ng-window ng-pairing');
    w.id = 'ng-window';
    var ic = el('div', 'state-icon', '🔗'); ic.setAttribute('aria-hidden', 'true'); w.appendChild(ic);
    w.appendChild(el('h1', null, 'Link your FrontRunner account'));
    w.appendChild(el('p', 'muted', 'Your NextGen user isn’t linked to a FrontRunner user yet. Enter the code we emailed you. You only do this once.'));

    var form = el('form', 'ng-pair-form');
    var label = el('label', 'ng-pair-label', 'FrontRunner email');
    var email = el('input', 'ng-input');
    email.type = 'email'; email.placeholder = 'name@practice.com'; email.autocomplete = 'email';
    if (s.codeError) email.value = 'jordan.lee@austinfamilymed.example';
    label.appendChild(email);
    var send = el('button', 'btn ng-btn-secondary', s.codeError ? 'Send a new code' : 'Email me a code'); send.type = 'button';
    var codeLabel = el('label', 'ng-pair-label', '6-digit code');
    var code = el('input', 'ng-input ng-code');
    code.inputMode = 'numeric'; code.maxLength = 6; code.placeholder = '123456'; code.autocomplete = 'one-time-code';
    if (s.codeError) code.value = '482910';
    codeLabel.appendChild(code);
    var verify = el('button', 'btn btn-primary', 'Verify code'); verify.type = 'submit';
    var msg = el('p', 'ng-pair-msg' + (s.codeError ? ' ng-pair-err' : ' muted'));
    msg.setAttribute('aria-live', 'polite');
    if (s.codeError) msg.textContent = 'That code didn’t work. 2 tries left.';

    var tries = s.codeError ? 2 : 3;
    send.addEventListener('click', function () {
      msg.className = 'ng-pair-msg muted';
      msg.textContent = email.value ? 'Code sent to ' + email.value + '. It expires in 10 minutes.' : 'Enter your FrontRunner email first.';
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (/^\d{6}$/.test(code.value) && code.value !== '482910') {
        msg.className = 'ng-pair-msg muted';
        msg.textContent = 'Linked. Loading the patient…';
        timers.push(setTimeout(function () { apply('profile'); }, 600));
      } else {
        tries -= 1;
        msg.className = 'ng-pair-msg ng-pair-err';
        msg.textContent = tries > 0
          ? 'That code didn’t work. ' + tries + (tries === 1 ? ' try' : ' tries') + ' left.'
          : 'No tries left. Send a new code.';
      }
    });

    form.appendChild(label); form.appendChild(send);
    form.appendChild(codeLabel); form.appendChild(verify);
    w.appendChild(form);
    w.appendChild(msg);
    w.appendChild(el('p', 'muted ng-pair-help', 'No email? Contact FrontRunner support. (Demo: any 6 digits except 482910 links.)'));
    w.appendChild(reqLine(s));
    profile.parentNode.insertBefore(w, profile);
  }

  function apply(key) {
    var sel = $('ng-state-select');
    if (sel && sel.value !== key) sel.value = key;
    clear();
    var s = find(key);
    if (!s) return;
    if (s.kind === 'window') renderWindow(s);
    else if (s.kind === 'pairing') renderPairing(s);
    else renderBanner(s);
  }

  // ---------------------------------------------------------------- coverage order
  // SC-WRT-05: the user sets a coverage as primary, secondary or tertiary. This
  // writes the patient's coverage order in NextGen (whether that is the right
  // order or the visit's is OQ-13). Unlike athena, no appointments are touched.
  var RANKS = ['primary', 'secondary', 'tertiary'];
  var RANK_LABEL = { primary: 'Primary', secondary: 'Secondary', tertiary: 'Tertiary' };

  function openCoverageOrder(p) {
    p = p || window.__ngPatient;
    var ins = (p && p.insurance) || {};
    var covs = RANKS.filter(function (r) { return ins[r]; }).map(function (r) { return { rank: r, c: ins[r] }; });
    var overlay = el('div', 'ng-overlay');
    var dlg = el('div', 'ng-dialog');
    dlg.setAttribute('role', 'dialog'); dlg.setAttribute('aria-modal', 'true'); dlg.setAttribute('aria-label', 'Change coverage order');
    var head = el('div', 'ng-dialog-head');
    head.appendChild(el('div', 'ng-dialog-title', 'Change coverage order'));
    head.appendChild(el('div', 'ng-dialog-sub', (p && p.name ? p.name.full : '') + ' · billing order in NextGen'));
    dlg.appendChild(head);
    var body = el('div', 'ng-dialog-body');
    body.appendChild(el('p', 'muted', 'Choose each coverage’s position. Each position can be used once.'));
    var selects = [];
    covs.forEach(function (cv) {
      var row = el('div', 'ng-order-row');
      var who = el('div', 'ng-order-who');
      who.appendChild(el('div', 'ng-order-plan', cv.c.planName || cv.c.payer));
      who.appendChild(el('div', 'muted ng-order-meta', cv.c.payer + ' · Member ID ' + (cv.c.memberId || '—')));
      row.appendChild(who);
      var sel = el('select', 'ng-select ng-order-select');
      sel.setAttribute('aria-label', 'Position for ' + (cv.c.planName || cv.c.payer));
      RANKS.slice(0, covs.length).forEach(function (r) {
        var o = el('option', null, RANK_LABEL[r]); o.value = r; if (r === cv.rank) o.selected = true; sel.appendChild(o);
      });
      selects.push(sel);
      row.appendChild(sel);
      body.appendChild(row);
    });
    var msg = el('p', 'ng-order-msg'); msg.setAttribute('aria-live', 'polite');
    body.appendChild(msg);
    dlg.appendChild(body);
    var foot = el('div', 'ng-dialog-foot');
    var cancel = el('button', 'btn ng-btn-secondary', 'Cancel'); cancel.type = 'button';
    var save = el('button', 'btn btn-primary', 'Save order'); save.type = 'button';
    foot.appendChild(cancel); foot.appendChild(save);
    dlg.appendChild(foot);
    overlay.appendChild(dlg);
    document.body.appendChild(overlay);
    function close() { document.removeEventListener('keydown', onKey); if (overlay.parentNode) overlay.parentNode.removeChild(overlay); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    cancel.addEventListener('click', close);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    save.addEventListener('click', function () {
      var picked = selects.map(function (s) { return s.value; });
      var dup = picked.filter(function (v, i) { return picked.indexOf(v) !== i; });
      if (dup.length) { msg.className = 'ng-order-msg ng-pair-err'; msg.textContent = RANK_LABEL[dup[0]] + ' is used twice. Each position can be used once.'; return; }
      var unchanged = picked.every(function (v, i) { return v === covs[i].rank; });
      if (unchanged) { msg.className = 'ng-order-msg muted'; msg.textContent = 'No change to save.'; return; }
      save.disabled = true; cancel.disabled = true;
      msg.className = 'ng-order-msg muted'; msg.textContent = 'Saving to NextGen…';
      setTimeout(function () {
        msg.className = 'ng-order-msg ng-ok';
        msg.textContent = 'Saved (simulated). NextGen’s screen may need a refresh.';
        cancel.disabled = false; cancel.textContent = 'Done';
      }, 900);
    });
    selects[0] && selects[0].focus();
  }

  // ---------------------------------------------------------------- Next-phase tab
  function setNextTab(show) {
    var btn = $('tabbtn-tab-appointment');
    if (!btn) return;
    btn.hidden = !show;
    if (!show && btn.getAttribute('aria-selected') === 'true') clickTab('tab-precheckin');
  }

  function init() {
    var sel = $('ng-state-select');
    if (sel) {
      var def = el('option', null, 'Patient view (default)'); def.value = 'profile'; sel.appendChild(def);
      GROUPS.forEach(function (g) {
        var og = document.createElement('optgroup'); og.label = g[0];
        g[1].forEach(function (s) { var o = el('option', null, s.label); o.value = s.key; og.appendChild(o); });
        sel.appendChild(og);
      });
      sel.addEventListener('change', function () { apply(sel.value); });
    }
    var reset = $('ng-state-reset');
    if (reset) reset.addEventListener('click', function () { apply('profile'); });
    var next = $('ng-show-next');
    if (next) next.addEventListener('change', function () { setNextTab(next.checked); });

    // Wait for the patient view, then hide the Next-phase tab and apply any
    // #<state-key> deep link (the hosted static build can't pass a query string).
    var want = new URLSearchParams(window.location.search).get('state') ||
      (window.location.hash ? window.location.hash.slice(1) : '');
    var tries = 0;
    (function wait() {
      var ready = $('state-profile') && !$('state-profile').hidden && $('tabbtn-tab-appointment');
      if (ready) {
        // athena's wiring checks demo mode before the bridge starts, so show the panel here.
        var dp = $('demo-panel');
        if (dp && window.AthenaMessaging && window.AthenaMessaging.isDemoMode) dp.hidden = false;
        setNextTab(false);
        if (want === 'next') { if (next) next.checked = true; setNextTab(true); }
        else if (want && find(want)) apply(want);
      } else if (tries++ < 80) setTimeout(wait, 100);
    })();
  }

  window.NextGenStates = { apply: apply, states: STATES, openCoverageOrder: openCoverageOrder };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
