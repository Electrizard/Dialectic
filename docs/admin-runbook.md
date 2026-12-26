# Admin runbook

How to handle the requests and incidents the Terms of Service and Privacy Policy promise to handle.
Everything here uses the Supabase dashboard (SQL editor), the Stripe dashboard, or the
`admin-account` Edge Function. There is no admin screen in the app.

**Before anything that changes a real account, payment or the live database, check it's the right
account twice.** Answer from the support address, keep the email thread, and note what you did.

## Tools

- **SQL editor** (Supabase dashboard): runs as an admin, so the `admin_*` functions work there. They
  can't be called from the app.
- **`admin-account`**: needs the service role key (Project settings, API). Never paste the key into
  an email, chat or the repository.

  ```sh
  curl -X POST "https://<project-ref>.supabase.co/functions/v1/admin-account" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -H "Content-Type: application/json" \
    -d '{"action":"export_user","user_id":"<uuid>"}'
  ```

- **Find a user**: `select id, email, created_at from auth.users where email = '<email>';` or, by
  username, `select user_id, username, deleted_at from public.profiles where username ilike '<name>';`

## Alerts

The every-minute job posts new problems to a private Discord channel (`_shared/alerts.ts`), each once: open reports and
automatic flags, billing alerts, deletions unfinished after a day, debates the judge gave up on, and verdicts more than 10
minutes late. The two about the judge come at most once every half hour each, with OpenAI's error code. Messages hold an ID
and a reason only; look the ID up here:

- Report: `select * from public.reports where id = '<id>';`
- Billing alert: `select * from public.billing_alerts where id = <id>;`
- Account: `select * from public.account_deletions where user_id = '<id>';`
- Debate: `select * from public.adjudications where debate_id = '<id>';` `OpenAI 429 insufficient_quota` means no credit,
  `OpenAI 401` a bad key, `OpenAI 404` a retired model.

Silence isn't proof that all is well: if Supabase or the job itself is down, nothing can be sent. Alerts are off without the
function secret `DISCORD_ALERT_WEBHOOK_URL`. Its address works like a password. If it leaks, delete the webhook in Discord,
make a new one and set the secret again. To see the "alerts are on" message again:
`delete from public.admin_alerts where kind = 'alerts_on';`

## Daily

1. **Reports**: `select * from public.reports where status = 'open' order by created_at;`
   Safety reasons first (`minor_safety`, `threat`, `self_harm`, `sexual`), then the rest.
   Automatic flags have `source = 'automatic'` and categories from OpenAI's moderation check.
2. **Billing alerts**: `select * from public.billing_alerts where resolved_at is null order by created_at;`
   Mark each one handled with `update public.billing_alerts set resolved_at = now() where id = <id>;`
3. **Stuck closures**: `select * from public.account_deletions where completed_at is null;`
   When a player asked for it (`requested_by = 'user'`) and Stripe failed, it is tried again every 5 minutes: act only if it's
   more than a day old. One an admin started needs a retry by hand (see "Closing an account").
4. **Support email**: `support@dialectic.online` (Porkbun forwards it to the owner's inbox; replies come from that inbox).
   Expect refund, privacy, copyright, parent and appeal requests. Before acting on an account, check that the message comes
   from its email address (a sender can be faked, so for anything that can't be undone, reply and wait for an answer), or
   that the writer is the player's parent or guardian. Some players still use **Report**, "Something else", for this: read
   `details` before acting on any `other` report.

## The judge

- **Cost, disputes and speed**: `select public.admin_judge_report(30);` for the last 30 days: cost per debate (and
  by route: `single` is one judge), failed and corrected answers (`calls`), time taken (and the median of each step, in
  milliseconds, under `median_ms_by_step`) and a monthly projection. The escalation and disagreement figures are about
  the panel only, and null while one judge decides.
- **One debate**: `select * from public.adjudications where debate_id = '<uuid>';` and
  `select role, model, valid, problems, error, cost_usd, latency_ms from public.adjudication_calls where debate_id = '<uuid>' order by id;`
  Text is kept for 90 days. `problems` on a valid call lists what was repaired or looked odd, such as a dropped example.
- **A debate that won't finish**: `last_error` says why. The job tries five times, about five minutes apart, then closes
  it as a no contest. Nothing needs doing by hand, and a tie is never a reason to step in.
- **Bringing back the panel** (two judges, and a third for disputes): set the function secret `JUDGE_MODE=panel`; remove it to
  go back. It costs about three times as much per debate. Apply migration `20261221000300_single_judge.sql` before the
  functions that need it: without it, a single judge's verdict still counts but its record isn't closed.
- **Changing a model or its effort**: function secrets such as `JUDGE_PRIMARY_MODEL` (list in `docs/adjudicator.md`). Run the
  evaluation first: it is the only evidence that a cheaper or newer model judges as well.

## Moderation

Controversial positions argued in good faith are allowed (Terms, section 5). Act on conduct, not on
opinions.

| Action | SQL |
|---|---|
| Suspend (can read, can't start or join debates) | `select public.admin_set_suspension('<uuid>', now() + interval '7 days', 'reason');` |
| Lift a suspension | `select public.admin_set_suspension('<uuid>', null, 'lifted: reason');` |
| Ban / unban | `select public.admin_set_ban('<uuid>', true, 'reason');` |
| Remove an argument (keeps the debate whole) | `select public.admin_redact_message('<message id>');` |
| Remove a private proposition | `select public.admin_redact_topic('<debate id>');` |
| Remove words from a saved verdict | `select public.admin_replace_in_judgment('<debate id>', 'exact words', '[Removed]');` |
| Change an offensive username | `select public.admin_set_username('<uuid>', 'new_name');` |
| Show a verdict the moderation check held | `select public.admin_release_judgment('<debate id>');` after reading it |
| Close a report | `select public.admin_resolve_report('<report id>', 'actioned' or 'dismissed', 'what you did');` |

Suspensions and bans don't pause Premium charges (Terms, section 8). If a ban is for serious
misconduct, no refund is owed; cancel the subscription in Stripe so nothing more is charged.

**Appeals** come through Report, "Something else". Re-read the debate, decide, reply, and record it in the report's
resolution.

**Removal requests** (including from players who were under 18 when they wrote something, offered
to everyone): remove the argument or proposition with the functions above. The debate and the
opponent's arguments stay.

## Refunds (Terms, section 8)

Refund in the Stripe dashboard (Payments, the charge, Refund). Write the reason in the refund's
note.

- **Charged twice, or charged wrongly**: refund the extra charge.
- **Not authorized** (someone used a card without permission): ask for the date and amount, check
  they match a charge on that card or account, then refund and cancel the subscription. Don't refund
  on an unverified claim.
- **Charges after a closure request**: refunded automatically by the webhook (`billing_alerts`,
  kind `refund_after_deletion`). A `refund_failed` alert means do it by hand.
- **Someone under 18** asking to cancel and be refunded: case by case. Where the law gives them the
  right (a minor can generally cancel a contract), refund.
- **Disruption** (ranked play or judging down for a meaningful time): offer a free extension (preferred)
  or a prorated refund, if asked within 30 days. Extension:
  `{"action":"extend_premium","user_id":"<uuid>","days":7}` moves the next charge back 7 days at no cost.
- **Not refunded**: changing your mind, a verdict you disagree with, a no contest, few opponents
  online, the rest of a month after cancelling or closing, serious misconduct.
- **Disputes** (chargebacks) arrive as `dispute` alerts: respond in Stripe before the evidence
  deadline with the consent record (`select * from public.subscription_consents where user_id = '<uuid>';`)
  and the account's activity.
- Reply within 10 business days.

## Closing an account

Players close their own account on the account page. When someone can't (lost password, a parent's
request, an account we must close):

```json
{"action":"close_account","user_id":"<uuid>"}
```

- It cancels every Stripe subscription at once, then closes the account, or waits for the player's
  current debate to end (the 5-minute job finishes it).
- Safe to repeat. If Stripe fails, the request stays pending with `last_error` and a
  `deletion_billing_failed` alert; run it again once Stripe is reachable (a player's own request is retried for you).
- **Never delete a user from the Supabase Authentication page.** It skips Stripe and the neutral
  name in verdicts.

## Under 13

When we learn a player is under 13 (a report, a message, their own words):

1. Suspend at once: `admin_set_suspension('<uuid>', now() + interval '30 days', 'possible under 13')`.
2. Check what you can without collecting more: the report, their messages. Don't ask for ID.
3. If they're under 13: `{"action":"close_account","user_id":"<uuid>","refund_latest_payment":true}`
   (closes the account, cancels Premium and refunds the latest payment, as the Terms promise).
4. Remove their arguments and any verdict text that quotes them (Moderation table), so nothing of
   theirs stays in debates.
5. If they're not, lift the suspension.

## Parents and access requests

- **Confirming a parent**: the request should come from the child's account email or the email that
  paid for Premium, and give details only they would know (username, roughly when they joined). Ask
  for nothing more sensitive.
- **Access / copy of data**: `{"action":"export_user","user_id":"<uuid>"}`, send it to the account's
  email (or the confirmed parent).
- **Correction**: usernames with `admin_set_username`; email changes through the player's own
  sign-in (or Supabase Authentication, Users, after confirming it's them).
- **Louisiana, from 2027-01-01**: if we learn a Louisiana player is under 16, email a parent for
  consent; close the account if none is given.

## Serious incidents

- **Child sexual exploitation material, or grooming**: don't download, forward or show it to
  anyone. Ban the account, keep the debate (don't redact or delete it before reporting), and report
  it to NCMEC's CyberTipline (report.cybertip.org) as soon as reasonably possible. Keep the reported
  material and the report for one year. Register as an electronic service provider with the
  CyberTipline before launch.
- **A threat to someone's life or safety**: call 911 or the local police if the danger is
  immediate, then ban, keep the evidence, and note what you did.
- **A data breach**: work out what was exposed and who's affected, rotate any leaked key, and get
  legal advice on notice: most states require telling affected people, some within 30 to 60 days.

## Scheduled jobs and settings

- **`auto-abort-check`** (every minute: abandoned openings, clocks, judging retries) refuses callers
  without the cron secret. Set the function secret `CRON_SECRET` (a long random string), then give
  the cron job the header. Find it with `select jobid, jobname, command from cron.job;` and
  reschedule it with the same schedule and the header added, for example:

  ```sql
  select cron.schedule('auto-abort-check', '* * * * *', $$
    select net.http_post(
      url := 'https://<project-ref>.supabase.co/functions/v1/auto-abort-check',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
      body := '{}'::jsonb);
  $$);
  ```

  Deploy the function and change the job together, or maintenance stops.
- **`finalize-account-deletions`** (every 5 minutes) and **`cleanup-cron-run-details`** (daily) are
  created by migrations.
- **Function secrets**: `CRON_SECRET`, `ALLOWED_ORIGINS` (the site's addresses, main one
  first: `https://dialectic.online,https://dialectic-delta.vercel.app`), plus the existing
  Stripe and OpenAI ones.
- **Emails**: sent through Resend from `no-reply@dialectic.online` (Authentication -> Emails -> SMTP
  Settings). The texts are in `supabase/templates/`; the dashboard has its own copy, so paste a
  changed one in by hand (never `config push`). Their links need the site version that reads them
  (`src/lib/emailLink.ts`): deploy the site first.
- **Stripe**: webhook events `checkout.session.completed`, `customer.subscription.*`,
  `charge.succeeded`, `charge.dispute.created`; customer portal set to cancel at the end of the
  period; failed payments retried, then the subscription canceled; customer emails (receipts) on.
- **OpenAI**: Data controls with API call logging not enabled for all projects, and no sharing for
  training.
- **Age checks** are on for Mississippi and Tennessee since 2026-12-23, as the documents say. Players elsewhere are
  checked silently and see no question. Every new player needs `/api/region` to work. If players say their location can't be
  checked, `delete from public.age_check_states;` lets everyone play; put it right the same day, then
  `insert into public.age_check_states values ('MS'), ('TN');`.
  The secret must be the same in Vercel (`REGION_TOKEN_SECRET`, then redeploy) and in the database:
  `insert into private.app_settings (key, value) values ('region_token_secret', '<secret>') on conflict (key) do update set value = excluded.value;`
