// Member ID rule of record (Craig, 2026-11-14 — PM-7 D-213, contract C-06).
//
// A member ID change UPDATES the policy in place (athena PUT on the same
// insuranceid) only when:
//   - the carrier is unchanged (same insurancepackageid),
//   - both IDs are at least 5 characters, and
//   - their first 5 characters match, ignoring case.
// Anything else REPLACES the policy (delete plus create): athena gets a new
// record, so referrals and authorizations tied to the old one don't follow,
// and staff confirm it first.
//
// Auto and workers' comp case policies compare the claim number
// (insuranceclaimnumber) instead of the member ID (insuranceidnumber) — the
// caller passes whichever identifier applies (casePolicyComparesClaimNumber).
//
// The browser app (public/js/app.js, memberIdChangeKind) carries an identical
// copy because the prototype has no bundler — keep the two in lockstep.

function clean(v) {
  const s = v == null ? '' : String(v).trim();
  return s === '—' ? '' : s;
}

// Returns null (no change, or nothing to compare), 'update' or 'replace'.
//
// Exception — PM-7 D-333 (Craig, 2026-12-04; amends D-213, recorded in C-06): when
// FrontRunner had ALREADY matched the old and the new ID to the same policy
// (`matchedIds`), the change is an update. The ROUTE does not pass
// `matchedIds` — Orion does not apply D-333 yet (owed in C-06), so a live post of
// such a change is refused as an unconfirmed replace rather than replaced.
export function memberIdChangeKind(oldId, newId, { sameCarrier = true, matchedIds = null } = {}) {
  const a = clean(oldId);
  const b = clean(newId);
  if (!a || !b) return null;
  if (a.toUpperCase() === b.toUpperCase()) return null;
  if (sameCarrier === false) return 'replace';
  if (Array.isArray(matchedIds)) {
    const known = matchedIds.map((x) => String(x).trim().toUpperCase());
    if (known.includes(a.toUpperCase()) && known.includes(b.toUpperCase())) return 'update';
  }
  if (a.length >= 5 && b.length >= 5 && a.slice(0, 5).toUpperCase() === b.slice(0, 5).toUpperCase()) {
    return 'update';
  }
  return 'replace';
}

export function casePolicyComparesClaimNumber(typeName) {
  return /auto|workers/i.test(String(typeName || ''));
}
