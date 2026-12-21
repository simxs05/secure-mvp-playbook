# Team invites

An invite link is a capability: whoever holds it can join a tenant and see its data. Treat it like a password that is sent by email, forwarded, pasted into chat and left in inboxes.

## What goes wrong

Real advisories, all with the same few root causes:

- **The link is not bound to the invited email.** Discourse fixed CVE-2022-39356 in 2022: an invite link that was not tied to one email address could be used to get into any existing non-admin account (by entering that user's email) ([advisory](https://osv.dev/vulnerability/CVE-2022-39356)). Fleet's CVE-2026-34389 is the same class: the accept step did not compare the email given at acceptance with the invited address, so anyone holding a valid token could create an account under any email and inherit the invite's role, including global admin ([advisory](https://advisories.gitlab.com/golang/github.com/fleetdm/fleet/v4/CVE-2026-34389/)).
- **The email matches, but nobody proved they own it.** Better Auth's CVE-2026-53514: a session whose email matched the invitee, but was never verified, could accept the invitation and join at the invited role. Someone who signs up with the invitee's address first gets in ([write-up](https://securelayer7.net/lab/cve-2026-53514-better-auth-organization-invitation-takeover-unverified-email)).
- **The link works somewhere it shouldn't.** Zulip's CVE-2022-21706: a reusable invite link could be used to join a different organization than the one it was issued for ([Zulip's post](https://blog.zulip.com/2022/02/25/zulip-cloud-invitation-vulnerability/)).
- **The link outlives its purpose.** A public report to alwaysdata describes an invitation link that still worked after the invitation was deleted; alwaysdata closed it as intended behaviour, which is exactly the design choice to avoid ([report](https://security.alwaysdata.com/task/155)).
- **Role escalation through invites** is a pattern, not one named incident: a member who can invite can often pick the role, so they invite a second account of their own as owner.

## Threat, control, test

| Threat | Control | Test |
|---|---|---|
| Forwarded or leaked link used by someone else | Accept only when the signed-in user's **verified** email equals the invited email; the email comes from the session, never the request body | Existing: `examples/worker/test/features.test.ts`: *refuses an invite accepted by a signed-in user with a different email, without burning it* |
| A wrong user burns the token, so the real invitee can't join (denial of service) | The email check is part of the atomic claim's `WHERE`, so a mismatch changes nothing | Existing: same test as above (the right user accepts afterwards) |
| Invite reused to add many accounts | Single use: claim with one `UPDATE ... WHERE accepted_at IS NULL RETURNING` | Existing: `examples/worker/test/features.test.ts`: *stores only the hash of the invite token and lets the invited user join once* |
| Two accepts race and both succeed | Claim and membership insert in one transaction (D1 `batch`) | Existing: `examples/worker/test/features.test.ts`: *lets exactly one of many concurrent accepts succeed* |
| Database leak exposes working invite links | Store only the SHA-256 of a 256-bit token | Existing: *stores only the hash of the invite token and lets the invited user join once* |
| Old invite in an old inbox still works | Expiry (72 hours in the example); a new invite for the same email revokes the older one | Existing: *expires invites*; *keeps only the newest invite per email, and revokes only within the tenant* |
| Member invites a second account as owner | Inviter must be admin or owner; invited role can't exceed the inviter's | Existing: *never grants a role above the inviter's, and members cannot invite* |
| Inviter is demoted or removed before the invite is accepted | Re-check the inviter's current role inside the accept transaction | Existing: *re-checks the inviter's role at acceptance* |
| Admin of tenant B revokes or reads tenant A's invites | Every invite query is scoped by `tenant_id` and the actor's membership in that tenant | Existing: *keeps only the newest invite per email, and revokes only within the tenant* |
| An invite downgrades or upgrades an existing member | Accepting never changes an existing membership | Existing: *does not change the role of someone already in the tenant* |
| Unverified account with the invitee's email accepts first | Require a verified email before accept | Write this test (Supabase): a user whose `auth.users.email_confirmed_at` is null calls `accept_invite` and gets an error; no row is added to `memberships` |
| No record of who let someone in | Audit row for invite created, accepted, revoked | Existing: *writes invite creation and acceptance to the audit log* |

All "Existing" rows above are in `examples/worker/test/features.test.ts`.

## Minimal secure implementation

### Cloudflare Workers + D1

[`examples/worker/src/invites.ts`](../../examples/worker/src/invites.ts) and migration [`0004_features.sql`](../../examples/worker/migrations/0004_features.sql). Wire it into routes like this:

```ts
// POST /api/teams/:tenant/invites   (session + CSRF, like the admin routes)
const r = await createInvite(env, { tenantId, inviterId: session.userId, email: body.email, role: body.role });
if (r.ok) await sendEmail(env, email, "You're invited", `${env.APP_ORIGIN}/invite?token=${r.token}`);

// GET /invite?token=   shows a page with a button (email scanners prefetch links; GET must not consume)
// POST /api/invites/accept   (session + CSRF)
const user = { id: session.userId, email: verifiedEmailFromYourUserTable };
const result = await acceptInvite(env, token, user); // same error for wrong user, expired and used
```

### Supabase + Next.js

Do the claim inside one `SECURITY DEFINER` function so RLS can stay strict on `invites` (no direct client access at all). Sketch, not tested in this repo:

```sql
create function app.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_email text; v_inv app.invites;
begin
  select email into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then raise exception 'invalid_invite'; end if;
  update app.invites i set accepted_at = now(), accepted_by = auth.uid()
   where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
     and lower(i.email) = lower(v_email)
     and exists (select 1 from app.memberships m
                 where m.tenant_id = i.tenant_id and m.user_id = i.invited_by
                   and app.role_rank(m.role) >= greatest(app.role_rank('admin'), app.role_rank(i.role)))
  returning * into v_inv;
  if not found then raise exception 'invalid_invite'; end if;
  insert into app.memberships (tenant_id, user_id, role) values (v_inv.tenant_id, auth.uid(), v_inv.role)
  on conflict do nothing;
  return v_inv.tenant_id;
end $$;
revoke all on function app.accept_invite(text) from public, anon;
grant execute on function app.accept_invite(text) to authenticated;
```

Call it from a Server Action with the user's session (not the service role), and test it with pgTAP the way [`security.test.sql`](../../examples/supabase/supabase/tests/security.test.sql) tests other functions. Supabase Auth's own `inviteUserByEmail` creates users, not tenant memberships, so you still need this table and function for teams.

## Checklist

- [ ] Token: 256 random bits, stored as a hash, single use, expiring, revocable
- [ ] Bound to one email and one tenant; accepted only by a signed-in user with that **verified** email
- [ ] A mismatch does not consume the invite; every failure returns the same error
- [ ] Inviter must be admin or above; role never above the inviter's, re-checked at accept time
- [ ] One live invite per email per tenant; resending revokes the old link
- [ ] GET on the link only shows a button; POST accepts
- [ ] Invite created, accepted and revoked are in the audit log
- [ ] Tests for wrong email, reuse, expiry, role escalation, cross-tenant revoke and a race

---

[← Feature threats](README.md) · [Password reset →](password-reset.md) · [Contents](../../README.md#contents)
