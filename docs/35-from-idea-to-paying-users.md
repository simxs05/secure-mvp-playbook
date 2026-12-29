# 35 · From idea to paying users

Not legal advice. The outreach and analytics rules below depend on where you and your recipients are.

Evidence labels: **[data]** is a dataset or study, **[case]** is one company's own account, **[opinion]** is experienced judgement. Cases come mostly from winners: they show something can work, not why it did. "Our default" marks a starting point to adjust, not research.

## What goes wrong

- **The product works and nobody needs it.** CB Insights studied 431 VC-backed companies that shut down since 2023. Of the 385 with an identifiable reason, 70% ran out of capital, which the authors call the final cause of death and not the root problem. Poor product-market fit was cited by 43%, bad timing by 29% and unsustainable unit economics by 19% ([CB Insights, March 2026](https://www.cbinsights.com/research/report/startup-failure-reasons-top/)) **[data]**.
- **Revenue takes longer than planned.** In a field experiment with 250 early-stage founders in a pre-acceleration programme, only 33 of the startups made any revenue during the 14 months observed ([Camuffo, Gambardella and Spina, 2020 draft](https://eller.arizona.edu/sites/default/files/Small%20changes%20with%20big%20impact-%20experimental%20evidence%20of%20a%20scientific%20approach%20to%20the%20decision-making%20of%20entrepreneurial%20firms.pdf)) **[data]**.
- **People pay once and leave.** RevenueCat reports that 21.1% of annual subscriptions to AI-powered mobile apps were retained at 12 months, against 30.7% for other apps. On monthly plans it was 6.1% against 9.5% ([State of Subscription Apps 2026](https://www.revenuecat.com/state-of-subscription-apps/)) **[data]**. This is mobile only, not B2B web SaaS.

### How far to trust failure statistics

The popular "42% fail because there is no market need" comes from an older CB Insights reading of [101 founder post-mortems, reported in 2014](https://fortune.com/2014/09/25/why-startups-fail-according-to-their-founders/). It is not a failure rate, and it is not current. The newer sample has limits too: venture-backed companies only, reasons from public statements, several reasons per company, no comparison with survivors. Use it as questions, not odds.

## The decisions

### 1. Check demand before you build

Ask what people already did, not what they think of your idea. Rob Fitzpatrick's [*The Mom Test*](https://www.momtestbook.com/) is a good short book on this.

Ask: "When did this last happen? Walk me through it." "What did it cost you?" "What do you use or pay for now?" Do not ask: "Would you use this?" or "How much would you pay?"

Interview people in **one** narrow group. Our default is 10 to 15, then stop and count: how many described the problem before you named it, and how many already spend money or hours on it? Under half on the second means the group or the problem is wrong.

A commitment is stronger than a view:

| Signal | What it proves | Strength |
|---|---|---|
| Waitlist email | Curiosity about a headline | Weak |
| Landing test with a real price and a buy button | The message and price get clicks from that traffic | Medium |
| Intro to the budget holder, sample data, a booked setup call | They spend time or reputation | Medium |
| Paid pilot or pre-order | They spend money before the product is finished | Strong |
| Second payment, or use in week 4 | It solved the problem | Strongest |

These prove nothing: compliments, friends signing up, upvotes, an AI praising the idea, a big market-size number, competitors raising money.

**Landing test.** One page, one promise, one price, visitors from the exact group, and a pass mark written down first. If the product is not ready, say so on the click.

**Paid pilot.** Fix the outcome, length, price and what happens at the end in one page ([statement of work](legal/sow-and-change-requests.md)). For pre-orders, state the delivery date and refund in full if you miss it. EU consumers may have a [withdrawal right](17-privacy-policy-and-terms.md).

One founder's account: Jason Cohen dropped an idea after 20 interviews. For WP Engine, 40 people agreed to an interview, 30 of them became customers, and it launched with those 30 paying ([A Smart Bear](https://longform.asmartbear.com/product-market-fit-formula/)) **[case]**. He was an experienced founder; do not expect that rate.

### 2. Cut the scope to one job

Write: "When [situation], [person] uses this to [result], instead of [current workaround]." Version one does only that, start to finish.

- Keep: the path to the result, login, payment, a way to contact you, and the security basics in the [launch checklist](../checklists/launch-checklist.md).
- Do by hand at first: imports, setup, reports, odd cases. Paul Graham suggests doing by hand what you plan to automate later ([Do Things that Don't Scale](https://paulgraham.com/ds.html)) **[opinion]**.
- Leave out: a second user type, and settings or integrations no paying customer needs.

### 3. Charge early

- Start with one plan and one price. Anchor it to the cost of the workaround, not to your hosting bill.
- Check the floor: price minus payment fees, model or API usage and support time must be positive for a **heavy** user, not the average one. Cap usage ([chapter 02](02-scope-and-stack.md)).
- Do not sell "lifetime" access to a product with running costs.
- If nobody objects to the price, try a higher one with the next five prospects.

Sean Ellis disagrees for consumer products: he argued they should stay free until users call them a must-have, because a price filters people out too early ([Venture Hacks interview](https://venturehacks.com/sean-ellis-interview)) **[opinion]**. If you have usage costs or sell to businesses, our default is to charge from the first pilot.

Early money is still the exception: 20% of companies incorporated through Stripe Atlas in 2025 charged a customer within 30 days ([Stripe](https://stripe.com/blog/stripe-atlas-startups-in-2025-year-in-review)) **[data, vendor]**.

### 4. First 10 customers, then 100

**The first 10 come one at a time.** Graham describes founders recruiting users by hand and installing the product for them on the spot **[opinion, with cases]**. List 100 named prospects, write to each about something specific, and set the product up with them on a call.

**From 10 to 100, find one channel that repeats.** Ask the first 10 where they looked before they found you. Test one or two channels at a time, four weeks each unless the table says longer.

| Channel | Works when | Stop when (our default) |
|---|---|---|
| Direct outreach | You can name the buyers and the price pays for your time | 100 good-fit contacts, no serious call |
| Communities | Buyers already ask about the problem there | Threads get replies but no trials |
| Content and search | People search for the problem in words you know | 3 months, no impressions on relevant queries |
| Directories | Buyers browse a store for a tool they already use | Visits, but no activation |
| Partnerships | A small firm already serves your buyers | No introduction in 30 days |

- Read each community's promotion rules and say you are the maker. [Show HN](https://news.ycombinator.com/showhn.html) wants something people can try. It excludes landing pages, quickly generated one-offs and asking friends to upvote.
- Do not publish hundreds of generated pages. Google's [spam policies](https://developers.google.com/search/docs/essentials/spam-policies) name AI-made pages without added value as scaled content abuse.
- Prefer a consultant with ten clients to a corporation with a partner programme. Graham's view is that big partnerships rarely start growth **[opinion]**.

#### Legal limits on direct outreach

Only these jurisdictions were checked. Start from the rules where the **recipient** is.

| Where | Rule for unsolicited marketing email |
|---|---|
| US | No prior consent needed, and [no exception for B2B](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business). Needs honest headers and subject, an ad label, a postal address and an opt-out honoured within [10 business days](https://www.law.cornell.edu/uscode/text/15/7704). The FTC lists penalties up to $53,088 per email |
| EU baseline | Prior consent for natural persons, with an exception for your own customers and similar products. Protection for companies is left to each state ([Directive 2002/58/EC, Art. 13](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02002L0058-20091219)) |
| Germany | Prior express consent from the addressee, and the email rule makes no B2B exception ([UWG, section 7](https://www.gesetze-im-internet.de/englisch_uwg/englisch_uwg.html)). Narrow exception for existing customers |
| France | B2B email may rely on legitimate interest if it relates to the person's job, they were informed and they can object. Consumers must opt in ([CNIL, June 2026](https://www.cnil.fr/fr/la-prospection-commerciale-par-courrier-electronique)) |
| UK | Consent, or the existing-customer exception, for [individual subscribers](https://www.legislation.gov.uk/uksi/2003/2426/regulation/22). ["Individual"](https://www.legislation.gov.uk/uksi/2003/2426/regulation/2) includes unincorporated groups, so do not assume every business address is exempt. Companies fall outside this rule |

Where the GDPR applies, a named work address is still personal data. If you got it elsewhere, tell the person who you are and where you got it, at the latest in the first message (Art. 14). Mention the right to object too, and stop for good when they use it (Art. 21) ([GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj)). Keep a [suppression record](10-privacy-and-gdpr.md#why-the-suppression-list-survives-an-unsubscribe).

A direct message is not a safe way around this. The EU definition of "electronic mail" covers text messages stored until the recipient collects them (Art. 2(h) of the same directive). When unsure, ask for an introduction or answer people who asked for help in public. Set up sending domains as in [chapter 18](18-domains-dns-and-email.md) first.

### 5. Launch day is not the strategy

Graham calls the Big Launch a tactic that usually does not work, and says results months later depend more on how happy the first users are than on how many there were **[opinion]**.

Launch publicly once five people outside your network have reached the result without help. Judge it on week-4 use, not visits. The technical ramp is in [chapter 14](14-launch.md).

### 6. Onboarding and activation

**Activation event:** the first moment a user gets the result they came for. "Created an account" is never it. "Sent the first invoice" might be.

List three to five candidate actions. For each, compare week-4 use between accounts that did it in week one and those that did not, and pick a clear gap that also makes sense as value. Keen users do more of everything, so this is only correlation. Test it: help new users reach the action and see whether retention moves. Under about 50 accounts, skip the statistics and watch five people use the product.

**Cut the time to value:**

- Ask only for what the first result needs.
- Every empty state says what will appear there and offers one button to create it.
- Sample data is labelled, deletable in one click and excluded from your metrics. Never use a real customer's data.
- Invites and settings come after the first result.

### 7. Measure retention with your own database

A retention curve that flattens means some people keep needing the product. One that falls to zero means marketing only fills a leaking bucket. Pick the interval that matches the job: an annual tax tool is not failing because nobody opens it in week 3.

Compare your newest cohort with your own previous one before any published benchmark.

**Five to eight events are enough.** Name them `object_verb` in the past tense, in one list in code. The SQL below uses six for a reporting tool: `account_created` (who started), `source_connected` (did setup work), `report_created` (activation and the return event), `report_shared` (does it spread), `subscription_started` and `subscription_canceled`. Send IDs and event names only: no emails, names, prompts, file names or free text.

These snippets are for Postgres. They ran on PostgreSQL 17 with a small sample but are not covered by the repo's tests. D1 is SQLite and needs different date functions.

```sql
create table product_events (
  id          bigint generated always as identity primary key,
  account_id  uuid not null references orgs(id) on delete cascade,
  event       text not null check (event in (
    'account_created','source_connected','report_created','report_shared',
    'subscription_started','subscription_canceled')),
  occurred_at timestamptz not null default now()
);
create index on product_events (event, account_id, occurred_at);
alter table product_events enable row level security;
-- Supabase roles: no browser access. Insert from trusted server code only.
revoke all on product_events from anon, authenticated;
```

Activation within 7 days and median time to value, by sign-up week:

```sql
with s as (
  select account_id, min(occurred_at) as signed_up
  from product_events where event = 'account_created' group by 1
), a as (
  select s.account_id, s.signed_up, min(e.occurred_at) as activated
  from s left join product_events e
    on e.account_id = s.account_id and e.event = 'report_created'
   and e.occurred_at >= s.signed_up
   and e.occurred_at <  s.signed_up + interval '7 days'
  group by 1, 2
)
select date_trunc('week', signed_up, 'UTC')::date as cohort_week,
       count(*) as signups,
       round(100.0 * count(activated) / count(*), 1) as activated_pct,
       percentile_cont(0.5) within group (order by activated - signed_up)
         as median_time_to_value   -- activated accounts only
from a
where signed_up < now() - interval '7 days'   -- only accounts with a full week
group by 1 order by 1;
```

Weekly retention cohorts, one row per cohort and week. Week 1 is days 7 to 13 after sign-up:

```sql
with s as (
  select account_id, min(occurred_at) as signed_up
  from product_events where event = 'account_created' group by 1
), sized as (
  select *, date_trunc('week', signed_up, 'UTC')::date as cohort_week,
         count(*) over (partition by date_trunc('week', signed_up, 'UTC')) as cohort_size,
         max(signed_up) over (partition by date_trunc('week', signed_up, 'UTC')) as last_signup
  from s
)
select c.cohort_week, c.cohort_size, w.week_no,
       round(100.0 * count(*) filter (where exists (
         select 1 from product_events e
         where e.account_id = c.account_id and e.event = 'report_created'
           and e.occurred_at >= c.signed_up + w.week_no * interval '7 days'
           and e.occurred_at <  c.signed_up + (w.week_no + 1) * interval '7 days'
       )) / c.cohort_size, 1) as retained_pct
from sized c cross join generate_series(1, 12) as w(week_no)
where c.last_signup + (w.week_no + 1) * interval '7 days' <= now()  -- finished weeks only
group by 1, 2, 3 order by 1, 3;
```

Three traps:

- Unfinished weeks look like churn. The last filter removes them.
- Deleting a churned account also deletes its events, so past cohorts look better. Save the weekly totals, without IDs, before accounts are erased.
- In a cohort of 8, one customer is 12.5 points. Show counts too.

#### Analytics tools and EU consent

"Cookieless" does not automatically mean "no consent needed". Article 5(3) of the ePrivacy Directive covers storing or reading information on a device, not only cookies. The EDPB says it can also cover tracking links and pixels, and IP addresses that originate from the user's device, unless an exemption applies ([Guidelines 2/2023, v2.0](https://www.edpb.europa.eu/system/files/2024-10/edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf)). National regulators differ:

- **France:** audience measurement can be exempt if it serves only the publisher, produces anonymous statistics, and is not combined with other data or used across sites. Users should be informed ([CNIL](https://www.cnil.fr/fr/cookies-solutions-pour-les-outils-de-mesure-daudience)).
- **UK:** since 5 February 2026 an exception covers statistics used to improve your own service, if you give clear information and a free way to object ([PECR, Schedule A1](https://www.legislation.gov.uk/uksi/2003/2426/schedule/A1)).
- **Elsewhere:** check your regulator. "No banner needed" is the vendor's opinion.

What the cookieless tools can and cannot do for retention:

- [Plausible](https://plausible.io/data-policy) hashes visitors with a salt deleted every 24 hours, so it cannot follow one across days.
- [Umami](https://docs.umami.is/docs/metric-definitions) does the same with a salt that rotates monthly by default.
- [PostHog](https://posthog.com/tutorials/cookieless-tracking) with `cookieless_mode: 'always'` uses a daily salt, so people look new each day. Calling `identify()` undoes the privacy benefit.

A practical split: a cookieless tool for the marketing site, and `product_events` for the product. Our reading is that recording on your server what a signed-in customer did does not itself read their device. It is still personal data, so you need a legal basis, a retention period and a line in the privacy policy ([chapter 10](10-privacy-and-gdpr.md)). Settings and prices: [provider guide](privacy-by-default-providers.md).

### 8. Feedback and support

- One support address, visible in the app and on the pricing page.
- Our default targets: a human reply within one working day, or two working hours for "cannot log in", "cannot pay" or "data is wrong". Security reports go to [the incident process](13-monitoring-and-incidents.md).
- Log who asked, whether they pay, and the problem behind the request.
- Contact everyone who cancels in the first months. Ask "What was happening when you decided to cancel?" and "What do you use now?" Never make cancelling depend on the call.

### 9. The Sean Ellis test

Ask recent, real users: "How would you feel if you could no longer use it?" Very, somewhat, or not disappointed. Ellis treats 40% "very disappointed" as fit, from at least 30 or so responses. He cites around 150 companies and says the line could be 35% or 45% ([interview](https://venturehacks.com/sean-ellis-interview)) **[opinion based on his client data]**.

Limits: we found no published dataset behind the 40%. It measures a feeling, not payment. It skips people who already left, so it flatters a leaking product. And with 30 answers, a measured 40% has a 95% interval of roughly 25% to 58%.

Its best use is the follow-up: who are those people, and what do they value? Superhuman did this and reports moving from 22% to 58% ([First Round Review](https://review.firstround.com/how-superhuman-built-an-engine-to-find-product-market-fit/)) **[case]**. Part of the gain, from 22% to about 33%, came from counting only the best-fit segment. If retention and the survey disagree, believe retention.

### 10. Fix or add?

Stop at the first "yes":

1. Is there a security, data-loss or billing bug? Fix it now.
2. Do under half of the right new users reach activation? Fix onboarding.
3. Do activated users leave? Improve the core job, or narrow who you sell to.
4. Do paying, retained customers hit the same wall, at least three of them? Build the smallest version.
5. Otherwise, sell.

### 11. Stop or pivot, with criteria set in advance

> By [date], if fewer than [N] customers pay and fewer than [X]% are active in week 4, I will [stop / change one thing: customer, problem, price or channel]. Maximum spend until then: [amount].

- **Continue:** a small group keeps using it and paying.
- **Pivot:** one segment or feature works and the rest does not. A study of 49 software startups found that a "customer need" pivot, solving a different problem, was the most common type ([Bajwa et al., 2017](https://arxiv.org/abs/1710.04037)) **[data, secondary sources]**.
- **Stop:** two honest attempts missed the gate, or the money or health limit is reached.

In the 250-founder experiment above, founders trained to state and test their assumptions closed their projects **more** often **[data]**. Stopping on evidence is a result.

If you stop: give notice, offer a data export, refund unused time, cancel subscriptions, then delete the data on schedule.

### 12. A 12-week plan

The gates are our defaults for a small B2B tool. If you miss one, repeat the stage once, then apply the stop rule. Given the 14-month figures above, count on an answer by week 12, not an income.

| Weeks | Work | Gate to move on |
|---|---|---|
| 1 to 2 | 10 to 15 interviews in one group | At least half already spend time or money on the problem |
| 3 | One-page offer with a price, asked for in person | 3 paid pilots or pre-orders |
| 4 to 5 | Build the one job, do the rest by hand | One customer gets the result with real data, launch checklist done |
| 6 to 7 | Set up each pilot on a call, fix what blocks them | Every pilot active, median time to value under one day |
| 8 to 9 | Outreach to strangers, public sign-up | 10 paying customers, at least 5 from outside your network |
| 10 | Public launch in one place where buyers are | At least 40% of new right-fit accounts activate |
| 11 | Survey, churn interviews, first cohort table | At least 30% of the first cohort active in week 4 |
| 12 | Decide with the written criteria | Continue, pivot or stop, recorded with a date |

## Common mistakes

Distribution mistakes we expect most in AI-built apps **[opinion]**:

- Building a fifth feature instead of having a fifth conversation.
- Selling "AI-powered" instead of the result.
- Launching only to other builders.
- Starting a new app after a quiet launch, before any channel had four weeks.
- Automated messages at scale, which risk bans and spam complaints.
- Invented testimonials, user counts or logos in the generated landing page. Remove them.

Also: counting sign-ups as traction, and averaging all users together.

## Checklist

- [ ] Interviews about past behaviour done in one narrow group, results counted
- [ ] One job in one sentence; everything else cut or manual
- [ ] Price covers a heavy user, and someone outside your network has paid
- [ ] Outreach rules checked for the recipient's country, opt-out and suppression list working
- [ ] Activation event defined and time to value measured
- [ ] Five to eight events recorded on the server, no personal content in them
- [ ] Cohort table reviewed weekly; analytics checked against consent rules
- [ ] Support address visible, reply target set, cancellations followed up
- [ ] Stop and pivot criteria written down with a date and a spending limit

## Sources

Checked 2026-12-29. Each source is linked next to the claim it supports.

RevenueCat and Stripe Atlas report on their own customers. The Camuffo paper is a preliminary draft. The German UWG link is an English translation, so the German text decides.

---

[← Consumer law and honest UX](34-consumer-law-and-honest-ux.md) · [Contents](../README.md#contents) · [Accessibility and search →](36-accessibility-and-search.md)
