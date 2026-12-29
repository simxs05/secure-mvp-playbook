# 33 · Billing and subscriptions that work

> Fees and tax facts below are a map, not tax advice. Payment security (forged webhooks, client-chosen prices, double spends) is in [payments threats](feature-threats/payments.md) and [chapter 19](19-more-attack-surfaces.md#payments); fighting disputes is in [payments and chargebacks](legal/payments-and-chargebacks.md); cancellation and renewal law is in [chapter 34](34-consumer-law-and-honest-ux.md).

## What goes wrong

- **The price stops matching the cost.** In June 2025 Cursor moved its Pro plan from 500 requests a month to a pool of $20 of model usage. It later wrote that the hardest requests cost an order of magnitude more than simple ones, that the change was badly communicated, and that it would refund unexpected charges from 16 June to 4 July ([Cursor](https://cursor.com/blog/june-2025-pricing)).
- **The billing provider disappears.** On 16 November 2026 Lemon Squeezy closed new sign-ups and said it stops processing payments on 31 March 2027. Sellers in countries its successor doesn't cover must move elsewhere ([announcement](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy)).
- **Access and billing drift apart.** Stripe retries a failed webhook for up to three days in live mode, then stops ([docs](https://docs.stripe.com/webhooks#automatic-retries)). A bug over a long weekend can leave payers locked out and cancelled users inside.
- **Disputed customers keep being charged.** By default a disputed subscription continues to cycle, which can create more disputes ([docs](https://docs.stripe.com/billing/subscriptions/cancel)).

## The decisions

### 1. Processor or merchant of record

With a **processor**, you are the seller: you register, file and pay VAT and sales tax. With a **merchant of record (MoR)**, the provider is the seller to your customer and handles those taxes where it has coverage. Your own income tax and bookkeeping stay with you.

Example: a €20 plan plus 24% VAT, so €24.80, paid with a standard consumer card from the European Economic Area (EEA). Our arithmetic applies every percentage to the €24.80, treats 50¢ as €0.50, and leaves out currency conversion and payout fees.

| Option | List price, checked 2026-12-29 | Fee on €24.80 | Tax | Seller in Greece or the EU |
|---|---|---|---|---|
| **Stripe direct** | 1.5% + €0.25, Billing 0.7%, Tax Basic 0.5% ([Greek pricing](https://stripe.com/gr/pricing)) | about €0.92 | You. Stripe Tax calculates, but returns zero where you have [no registration](https://docs.stripe.com/tax/customer-locations) | Yes |
| **Stripe Managed Payments** (MoR) | Standard processing + 3.5% of the amount including tax, + Billing 0.7% ([fees](https://support.stripe.com/questions/managed-payments-pricing)) | about €1.66 | Stripe, in [80+ countries](https://docs.stripe.com/payments/managed-payments/tax-compliance), domestic EU sales included | Greece and every other EU country is [listed](https://docs.stripe.com/payments/managed-payments/eligibility), after an eligibility review |
| **Paddle** (MoR) | 5% + 50¢ ([pricing](https://www.paddle.com/pricing)), on the [total including tax](https://developer.paddle.com/api-reference/transactions/get-transaction/) | about €1.74 | Paddle | Greece is not on the [unsupported list](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle) |
| **Polar** (MoR) | Starter 5% + 50¢, + 1.5% for non-US cards, on the total including tax; cheaper rates with a monthly plan ([fees](https://polar.sh/docs/merchant-of-record/fees)) | about €2.11 | [Polar](https://polar.sh/docs/merchant-of-record/introduction) | Greece is [listed](https://polar.sh/docs/merchant-of-record/supported-countries) for payouts; individuals depend on Stripe Connect Express |
| **Lemon Squeezy** (MoR) | Closed to new stores | | | Do not start here; migrate before 31 March 2027 |

"MoR costs 5% and Stripe costs 1.5%" is not a fair comparison: Billing, Tax, filing and your time are missing from the second number.

What the MoR fee also buys and costs:

- **Managed Payments** is for fully automated digital products, not consulting or services with human work ([eligibility](https://docs.stripe.com/payments/managed-payments/eligibility)). It runs only through Checkout and Payment Links, without Connect ([limits](https://docs.stripe.com/payments/managed-payments)). Buyers see "Sold through Link". If you don't answer a support question within 48 hours, Stripe may refund without your approval ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works)).
- **Paddle** fights chargebacks for you, but charges 20 USD, EUR or GBP for each and keeps it even when it wins ([Paddle](https://www.paddle.com/help/manage/risk-prevention/understanding-chargebacks-with-paddle)). Polar charges [$15 per dispute](https://polar.sh/docs/merchant-of-record/fees).

**Start here:** consumers in many countries and no accountant for each: MoR. Mostly business customers, one country, or custom billing: Stripe direct. **Review it** when the yearly MoR premium exceeds a real quote for registrations, filings and your hours. Keep your own account IDs, plan names and entitlements, so changing provider is a migration and not a rewrite.

### 2. Pricing model and AI margins

| Model | Fits when | Main risk |
|---|---|---|
| Flat | Cost per customer is small and similar | One heavy user eats the profit of many |
| Per seat | Value grows with people | Shared logins; AI use isn't proportional to seats |
| Usage | Cost and value both follow a unit customers understand | Surprise bills; revenue is hard to forecast |
| Prepaid credits | AI features with variable cost | Opaque units, expiry and refund questions |
| **Hybrid**: base fee + allowance + capped extra | Most AI products | Needs metering, a usage page and alerts |

**Worked example** (invented numbers; replace them with yours). 100 customers pay €20 net. Payment fees are €0.92, hosting and support €1.50 each. Monthly AI cost: 70 light users at €0.50, 25 medium at €4, 5 heavy at €60.

```
Average AI cost   = (70×0.50 + 25×4 + 5×60) / 100 = €4.35
Contribution      = 20 − 0.92 − 1.50 − 4.35       = €13.23  (66%)
One heavy user    = 20 − 0.92 − 1.50 − 60         = −€42.42
If heavy = 15%, light = 60%: AI cost €10.30, contribution €7.28 (36%)
```

Nothing broke, usage just shifted, and margin almost halved. With an allowance worth €8 of AI cost and extra usage sold at 1.5 times cost, a heavy user who keeps the same usage pays €78 more and covers the €52 of extra cost.

Rules: price from the **95th percentile** user, not the average. Record cost per request from day one. Give every plan a hard monthly cost ceiling ([AI budgets](09-ai-features.md)). Customers choose their own cap for extra usage, with alerts at 50%, 80% and 100%. Review prices when AI cost passes about 25% of net revenue (our starting threshold, not a standard). Announce changes before they apply.

### 3. One state machine, one entitlements table

Store the provider's status as it is, and derive access from it in **one function**. These are [Stripe's statuses](https://docs.stripe.com/billing/subscriptions/overview#subscription-statuses). Refunded and disputed are not among them: they are facts about a charge, so they live in a separate table.

| State | Meaning | Suggested access |
|---|---|---|
| `trialing` | Trial running | Full, with a lower cost cap |
| `active` | Good standing | Full |
| `past_due` | Renewal failed or wasn't attempted | Full for a 7-day grace, then read-only |
| `unpaid` | Retries over (only if you chose this outcome) | Read-only |
| `paused` | Trial ended without a card, or pause after failure | Read-only |
| `incomplete` | First payment not done; 23 hours to pay | None |
| `incomplete_expired`, `canceled` | Final; a new subscription is needed | Free tier, plus data export |
| Refunded in full | Your refund, separate from the subscription | Cancel and block, or keep: decide each time |
| Disputed | Bank is reversing the charge | Block paid cost, cancel renewal, keep export |

"Pause payment collection" is another trap: the status stays `active` and the customer keeps access ([docs](https://docs.stripe.com/billing/subscriptions/pause-payment)).

```sql
create table plan_prices (              -- keep retired prices here forever
  price_id text primary key, plan text not null
);
create table plan_features (            -- null limit = unlimited
  plan text, feature text, monthly_limit bigint, primary key (plan, feature)
);
create table billing_customers (
  stripe_customer_id text primary key, account_id uuid not null unique
);
create table subscriptions (
  id text primary key,
  stripe_customer_id text not null references billing_customers,
  price_id text not null references plan_prices,
  quantity int not null,
  status text not null check (status in ('incomplete','incomplete_expired',
    'trialing','active','past_due','unpaid','paused','canceled')),
  cancel_at timestamptz,
  period_end timestamptz not null,
  past_due_since timestamptz,
  fetched_at timestamptz not null       -- when we asked Stripe, not event time
);
create table access_holds (             -- one row per refund, dispute or fraud case
  source_id text primary key,           -- re_..., dp_..., or your own id
  account_id uuid not null,
  reason text not null check (reason in ('refunded','disputed','fraud','manual')),
  created_at timestamptz not null default now(),
  released_at timestamptz
);

create function access_state(acct uuid) returns text language sql stable as $$
  select case
    when exists (select 1 from access_holds h
                 where h.account_id = acct and h.released_at is null) then 'blocked'
    when bool_or(s.status in ('active','trialing')) then 'full'
    when bool_or(s.status = 'past_due'
                 and s.past_due_since > now() - interval '7 days') then 'grace'
    when bool_or(s.status in ('past_due','unpaid','paused')) then 'read_only'
    else 'none' end
  from subscriptions s
  join billing_customers c using (stripe_customer_id)
  where c.account_id = acct
$$;
```

**Two live subscriptions still give `full`.** The customer is paying twice, usually after a double click. Locking them out would punish them for our bug. So access stays on, and the nightly check below alerts you to refund one.

On Supabase, turn on row level security with no write policy for clients ([chapter 15](15-supabase.md)). On D1, SQLite has no stored functions, so the `case` goes in a query: [`billing.ts`](../examples/worker/src/billing.ts) is that version, with [tests](../examples/worker/test/operations.test.ts) for every status, holds, grace and stale fetches. Check features ("can export"), never plan names, in application code.

### 4. Webhooks: treat them as a doorbell

Stripe doesn't guarantee order. It also says **not** to use an event's `created` time for ordering, because it has one-second precision ([docs](https://docs.stripe.com/webhooks#event-ordering)). So verify, save the event ID, queue, return 200, then **fetch the current object** and store that.

| Event | Do |
|---|---|
| `checkout.session.completed` | Link customer to account, sync the subscription |
| `customer.subscription.created`, `.updated`, `.deleted`, `.paused`, `.resumed` | Sync |
| `customer.subscription.trial_will_end` | Remind; sent 3 days before the end |
| `invoice.paid`, `invoice.payment_failed` | Sync; start or stop dunning messages |
| `invoice.payment_action_required` | Send the customer to authenticate |
| `invoice.finalization_failed` | Alert yourself: [no money can be collected while access stays on](https://docs.stripe.com/billing/subscriptions/webhooks#invoice-finalization-failure) |
| `charge.refunded`, `charge.dispute.created`, `charge.dispute.closed`, `radar.early_fraud_warning.created` | Add, review or release a hold. Check whether a refund is full or partial |

```ts
export async function syncSubscription(id: string) {
  const { rows } = await db.query("select clock_timestamp()::text as t"); // before the fetch
  const sub = await stripe.subscriptions.retrieve(id);
  const item = sub.items.data[0];
  if (!item || sub.items.data.length !== 1) throw new Error(`unexpected items on ${id}`);
  await db.query(
    `insert into subscriptions as s (id, stripe_customer_id, price_id, quantity, status,
       cancel_at, period_end, past_due_since, fetched_at)
     values ($1,$2,$3,$4,$5,to_timestamp($6),to_timestamp($7),
       case when $5 = 'past_due' then now() end, $8)
     on conflict (id) do update set price_id = excluded.price_id,
       quantity = excluded.quantity, status = excluded.status,
       cancel_at = excluded.cancel_at, period_end = excluded.period_end,
       past_due_since = case when excluded.status = 'past_due'
         then coalesce(s.past_due_since, now()) end,
       fetched_at = excluded.fetched_at
     where s.fetched_at < excluded.fetched_at`,
    [sub.id, typeof sub.customer === "string" ? sub.customer : sub.customer.id,
     item.price.id, item.quantity ?? 1, sub.status, sub.cancel_at,
     item.current_period_end, rows[0].t]);
}
```

Older tutorials break here. Since API version `2025-03-31.basil`, the billing period is on the **subscription item**, not the subscription ([changelog](https://docs.stripe.com/changelog/basil/2025-03-31/deprecate-subscription-current-period-start-and-end)), and an invoice's subscription ID is at [`parent.subscription_details.subscription`](https://docs.stripe.com/billing/subscriptions/webhooks). Pin the API version in code and on the endpoint.

**Nightly reconciliation**, even with ten customers:

1. List all Stripe subscriptions with `status: "all"` and run the same sync on each.
2. Report every difference it fixed. Zero is normal; repeated drift is a bug in your webhook path.
3. **Alert a person** about a paying Stripe customer with no account, two live subscriptions for one account (`accountsWithDuplicateSubscriptions()`), an unknown price, or an unprocessed event older than an hour.
4. After an outage, list missed events; the API goes back [30 days](https://docs.stripe.com/api/events/list).

Don't cut access just because `period_end` has passed: refetch first. When a full pass gets too slow, sync recently changed subscriptions hourly and everything weekly.

### 5. Plan changes

A proration credits unused time and charges the remaining time at the new price. Halfway through a month, going from $10 to $20 costs $5 ([docs](https://docs.stripe.com/billing/subscriptions/prorations)).

| Change | Default we suggest |
|---|---|
| Upgrade | Now: `proration_behavior: "always_invoice"` with `payment_behavior: "pending_if_incomplete"` |
| Downgrade | At period end, with a [subscription schedule](https://docs.stripe.com/billing/subscriptions/subscription-schedules) or the portal setting |
| Add seat / remove seat | Now, prorated / at period end |
| Cancel | `cancel_at_period_end: true`; keep access until then |

Without [pending updates](https://docs.stripe.com/billing/subscriptions/pending-updates), Stripe applies the upgrade **even if the payment fails**. Show the amount from an invoice preview before the customer confirms. Two more traps: a plan change with an unpaid invoice can [credit time nobody paid for](https://docs.stripe.com/billing/subscriptions/prorations), and a downgrade below current usage needs a rule (make extra projects read-only, never delete them).

### 6. Trials: with or without a card

| | Card up front | No card |
|---|---|---|
| Good for | Costly features, clear value | New products that need feedback |
| Risk | Fewer starts, forgotten renewals, disputes | Fake accounts using paid AI |
| Do | Reminder, one-click cancel ([chapter 34](34-consumer-law-and-honest-ux.md)) | Verified email, bot check, small cost cap, `missing_payment_method: "pause"` or `"cancel"` |

Stripe itself warns that no-card trials attract [fake sign-ups](https://docs.stripe.com/billing/subscriptions/trials/free-trials). It now calls `trial_period_days` legacy and recommends trial offers, but trial offers in Checkout are still in private preview, so [the older parameter](https://docs.stripe.com/billing/subscriptions/trials/compare) remains the practical choice with Checkout. Judge a trial by paid customers after the first renewal, not by trial starts.

#### One person, twenty free accounts

Someone who pays twice by mistake needs a refund. Someone who never pays and opens many free accounts costs you real money, because you pay for their AI. A per-user limit doesn't stop them: every new account gets a new limit. In this order:

1. **Give all free users one shared daily budget,** separate from paying customers. `reserveFreeBudgetOrAlert()` in [`cost-cap.ts`](../examples/worker/src/cost-cap.ts) does this ([tests](../examples/worker/test/operations.test.ts)). Without it, abuse of the free tier uses up the total cap and switches AI off for the people who pay.
2. **Make each account cost effort:** verified email, no disposable domains, a bot check, and a sign-up limit per IP ([chapter 07](07-forms-and-abuse.md)). Keep the IP limit loose, since offices and mobile networks share one.
3. **Keep expensive features out of the free plan,** or use a cheaper model there. Then a hundred fake accounts are not worth the trouble.
4. **One trial per card.** Stripe gives each card a [`fingerprint`](https://docs.stripe.com/api/payment_methods/object) that stays the same across customers in your account. Save it with a unique constraint before the trial starts, and refuse the second one. Virtual cards get around it, and Apple Pay or Google Pay can give a different number for the same card. Stripe also sells a [trial abuse control](https://docs.stripe.com/radar/free-trial-abuse).
5. **Per company, not per person,** in B2B: one trial for each verified work domain, with a way to ask for an exception.

Say in the terms that it is one free account per person. Don't add device fingerprinting for this: in the EU it usually needs consent. When the free budget runs out, tell free users it is back tomorrow and show the paid plan. **Never lock an existing customer automatically** because they look like someone else: ask a person to check.

### 7. Failed payments

Losing a customer who didn't choose to leave is **involuntary churn**. Set this up before the first renewal:

1. **Smart Retries.** New accounts get up to 8 tries within 2 weeks. Hard declines such as `lost_card`, `stolen_card` and `authentication_required` need a new payment method ([docs](https://docs.stripe.com/billing/revenue-recovery/smart-retries)).
2. **Card updates.** Stripe tries to refresh replaced cards automatically. Coverage is wide in the US and [varies elsewhere](https://docs.stripe.com/payments/cards/overview#automatic-card-updates), so don't rely on it in Europe.
3. **Emails.** Turn on failed-payment, expiring-card and confirmation emails; they are [Dashboard settings](https://docs.stripe.com/billing/revenue-recovery/customer-emails). Add a banner in the app: day 0 "payment failed", day 3 reminder, day 7 read-only, last retry final notice.
4. **The end.** Choose cancel, unpaid or pause after the last retry. Leaving it `past_due` keeps creating invoices.

Save a new card where the old one failed. If the subscription has its own default payment method, changing only the customer's default [keeps retrying the old card](https://docs.stripe.com/billing/revenue-recovery/smart-retries).

**Customer portal.** Use Stripe's portal before building your own. Create each session on the server, for the customer ID of the signed-in account, never one sent by the browser. Sessions [expire after 5 minutes](https://docs.stripe.com/customer-management) if unused. By default downgrades [apply immediately](https://docs.stripe.com/customer-management/configure-portal), and changing plan [ends a trial](https://docs.stripe.com/customer-management). Customers can cancel, but not change, usage-based or multi-product subscriptions there.

### 8. Card testing, Radar and 3D Secure

Bots prefer **saving a card** to paying, because it often leaves no trace on the statement ([Stripe](https://docs.stripe.com/risk/fraud/card-testing)). So protect "add card" and no-charge trials like checkout: login, bot check, limits per account and IP ([chapter 07](07-forms-and-abuse.md)). Signal: a jump in declines or 402 errors. Response: turn off the entry point, refund what succeeded, delete the fake customers so retries don't repeat the attack.

[Radar Lite](https://stripe.com/gr/radar/pricing) is included with standard pricing and covers card testing. Custom rules start at [Radar Plus](https://docs.stripe.com/radar/how-radar-works); free-trial abuse controls need Radar Pro.

In the EEA, a customer must authenticate the first payment of a series with the same amount and payee; later ones can be exempt ([Regulation (EU) 2018/389, Art. 14](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32018R0389)). Variable charges you start yourself rely on an authenticated card and a customer mandate, and the bank [can still ask](https://stripe.com/guides/strong-customer-authentication). So "authenticated once" doesn't mean "never again": handle `invoice.payment_action_required`.

### 9. Usage you can defend

Your database is the record. Stripe's meter is a copy for invoicing.

```sql
create table usage_exports (
  id uuid primary key, account_id uuid not null, metric text not null,
  quantity bigint, sent_at timestamptz
);
create table usage_events (             -- append only; corrections are new negative rows
  id text primary key,                  -- request id: the same request counts once
  account_id uuid not null, metric text not null, quantity bigint not null,
  cost_micros bigint not null, occurred_at timestamptz not null,
  export_id uuid references usage_exports
);
-- One transaction. $1 new id, $2 account, $3 metric, $4/$5 range inside one billing period.
insert into usage_exports (id, account_id, metric) values ($1, $2, $3);
with claimed as (
  update usage_events set export_id = $1
  where account_id = $2 and metric = $3 and export_id is null
    and occurred_at >= $4 and occurred_at < $5
  returning quantity)
update usage_exports set quantity = (select coalesce(sum(quantity), 0) from claimed)
where id = $1;
```

Send each non-zero export with its `id` as the meter event `identifier`. Limits that matter:

- Stripe guarantees that identifiers are unique only for [at least 24 hours](https://docs.stripe.com/api/billing/meter-event/create). For an older unsent export, check the meter summary before resending.
- Events must be under 35 days old, and errors arrive later as [`v1.billing.meter.error_report_triggered`](https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage-api). A successful API call isn't proof of billing.
- Usage that arrives after the invoice's grace period (1 hour by default, up to 72) is [not added to that invoice or the next](https://docs.stripe.com/billing/subscriptions/usage-based/configure-grace-period).

Compare your totals with Stripe's before invoices finalize. Enforce limits from your own counter, since the meter is asynchronous. Prepaid credits are a ledger of grants, reservations and settlements with an atomic balance check ([pattern](feature-threats/payments.md)). Stripe's billing credits apply only to [metered prices](https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits).

### 10. Invoices, currencies and tax pointers

- **More than one currency:** wait until customers ask or a market is clearly lost without it. Then set a price for each currency yourself, instead of converting on the fly. A Stripe customer's default currency [is fixed after the first invoice](https://docs.stripe.com/billing/customer#currency), so ask before that. Store the amount in the smallest unit together with its currency, and never add up two currencies in a report without a dated rate.
- Collect country, business name and VAT number at checkout. EU VAT, reverse charge and the €10,000 threshold: [tax basics](legal/international-clients-tax-basics.md).
- Greek sellers have myDATA duties: [Greece](legal/greece.md). A Stripe PDF alone doesn't prove you met them. With an MoR, ask your accountant how to book its payouts.
- Correct a finalized invoice with a credit note. Decide whether prices include VAT, and show it.
- Refunds cost money: Stripe [doesn't return](https://support.stripe.com/questions/understanding-fees-for-refunded-payments) its original processing fee.

### 11. Test time, not only checkout

[Test clocks](https://docs.stripe.com/billing/testing) move a sandbox customer through months in minutes, up to two billing intervals per step.

| Scenario | Expect |
|---|---|
| Subscribe; close the tab before the redirect | Access granted by webhook |
| Card `4000002760003184`: pass, then fail 3D Secure | `active`; `incomplete` with no access |
| Trial ends with card / without card / with `4000000000000341` | `active` / paused or canceled / `past_due` |
| Renewal fails: day 1, day 8, last retry, then new card | Grace, read-only, final state, full |
| Upgrade with a failing card | Old plan stays |
| Downgrade and cancel mid-period | Access until period end, then changes once |
| Same event twice; events reversed; webhook off for a day | Same final state; reconciliation repairs it |
| Full refund, partial refund, dispute opened and won | Hold, no hold, hold then release |
| Same usage request twice; export retried | Counted once |
| Yearly plan from 31 January or 29 February | Dates you expect |

### 12. Metrics

| Metric | Formula |
|---|---|
| MRR | Sum of recurring prices per month, net of tax and lasting discounts; yearly ÷ 12 |
| Customer churn | Customers at start who left in the month ÷ customers at start |
| Gross revenue retention | (start MRR − contraction − churn) ÷ start MRR |
| Net revenue retention | (start MRR + expansion − contraction − churn) ÷ start MRR, same customers only |
| ARPA | MRR ÷ paying accounts |
| LTV | ARPA × gross margin % ÷ monthly churn |
| CAC | All sales and marketing cost, your time included ÷ new customers |
| CAC payback (months) | CAC ÷ (ARPA × gross margin %) |

Example: ARPA €20, margin 66%, churn 5%, CAC €60. LTV = 20 × 0.66 ÷ 0.05 = €264; payback = 60 ÷ 13.2 = 4.5 months. Start MRR €1,000, expansion €80, contraction €30, churn €70: net retention 98%, gross 90%.

Traps:

- **Definitions differ.** [Stripe's MRR](https://docs.stripe.com/billing/subscriptions/analytics) includes `past_due` subscriptions and leaves out metered usage. Its LTV uses revenue, not margin, and its churn divides by starting **plus new** subscribers, which looks lower. Write your definition down.
- **MRR isn't cash.** One-off sales, trials and unused credits aren't MRR. Report usage revenue separately.
- **5% monthly churn is 46% a year** (1 − 0.95¹²).
- **LTV with few customers is a guess.** Under about 100 customers (our rule of thumb), or with a few months of history, read cohorts and talk to leavers instead.
- **Net retention hides leaks.** A few upgrades can cover many departures. Always show gross next to it.
- **Split churn** into voluntary and failed payment. They need different fixes.

## Common mistakes

- `if (user.plan === "pro")` in twenty places.
- Trusting the event payload or its `created` time as the latest state.
- Assuming a refund ends the subscription, or that a dispute does.
- One product, two checkouts: a double click creates two subscriptions. Check for a live one first and use idempotency keys.
- Deleting data the day a card fails.
- Changing a price ID in code and forgetting customers on the old one.

## Checklist

- [ ] Processor or MoR chosen, with who files VAT written down
- [ ] Cost per customer measured; the 95th percentile user is not loss-making; hard cost cap on every plan
- [ ] Free users share their own daily budget, so abuse can't switch AI off for paying customers
- [ ] One trial per card or company; sign-up needs a verified email and a bot check
- [ ] One function decides access; every status, refund and dispute has a defined result
- [ ] Webhooks refetch state; stale fetches can't overwrite newer ones
- [ ] Nightly reconciliation runs and reports drift
- [ ] Upgrades don't apply when payment fails; downgrades wait for period end
- [ ] Retries, card emails, grace period and final state configured
- [ ] Subscriptions cancel on dispute; card saving is protected like checkout
- [ ] Usage is idempotent, append-only and compared with invoices
- [ ] Test-clock matrix passed in a sandbox
- [ ] Metric definitions written; gross and net retention shown together

The D1 version in [`billing.ts`](../examples/worker/src/billing.ts) is tested in this repo. The Postgres SQL and the Stripe TypeScript on this page are illustrative: they are not run by our tests, so write your own.

## Sources

Checked 2026-12-29.

[Stripe pricing, Greece](https://stripe.com/gr/pricing) · [Managed Payments](https://docs.stripe.com/payments/managed-payments) · [Subscription lifecycle](https://docs.stripe.com/billing/subscriptions/overview) · [Subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks) · [Webhooks](https://docs.stripe.com/webhooks) · [Prorations](https://docs.stripe.com/billing/subscriptions/prorations) · [Smart Retries](https://docs.stripe.com/billing/revenue-recovery/smart-retries) · [Card testing](https://docs.stripe.com/risk/fraud/card-testing) · [Recording usage](https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage-api) · [Testing Billing](https://docs.stripe.com/billing/testing) · [Billing analytics](https://docs.stripe.com/billing/subscriptions/analytics) · [Paddle pricing](https://www.paddle.com/pricing) · [Polar fees](https://polar.sh/docs/merchant-of-record/fees) · [Lemon Squeezy closure](https://www.lemonsqueezy.com/blog/saying-goodbye-to-lemon-squeezy) · [Regulation (EU) 2018/389](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32018R0389)

---

[← Reliability and spending limits](32-reliability-and-spending-limits.md) · [Contents](../README.md#contents) · [Consumer law and honest UX →](34-consumer-law-and-honest-ux.md)
