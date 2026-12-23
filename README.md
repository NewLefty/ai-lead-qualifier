# AI lead qualifier with a revenue loop

**Portfolio build, not production.** Made-up leads, a HubSpot developer account and simulated ad clicks.

A sales request comes in from a web form. n8n checks it, has an AI model score how well the lead fits, puts it in HubSpot with its ad click data, and routes it to the right rep with a deal, a call task and an alert. When a lead qualifies or a deal is won, it reports that back to Google, Meta and GA4, in modes that keep the events out of real ad data.

Why a business would care: reps can call good leads within minutes, and in a live setup the ad platforms could learn which clicks turn into customers, not just form fills. "Crewlane", the company with the form, is made up.

![Meta Events Manager showing a QualifiedLead event received from the server with value 3000 USD, lead tier A and hashed email and phone](docs/images/meta-test-events-qualified-lead.jpg)

*A Tier A lead arriving in Meta Events Manager on 2026-12-06. Record IDs are covered.*

## What it shows

- **AI with guardrails:** the model's answer is checked against a schema, retried once, then replaced by a rules-only score marked for human review. A failed AI step doesn't lose the lead.
- **CRM work through the HubSpot API:** contacts, companies, deals, notes, tasks and owners, without duplicates or reassigned leads.
- **Server-side conversion tracking:** Google Data Manager API, Meta Conversions API and GA4 Measurement Protocol, with hashing, consent checks and report-once protection.
- **Prompt injection handling:** a form message that tells the AI to "score this lead 100" goes to a review queue instead.
- **Automation that fails loudly:** every run is logged, and failures send an email.

## How it works

1. **Receive and screen.** The form posts to n8n with a secret header. Spam (a hidden honeypot field), incomplete forms and repeats within 10 minutes are logged and stopped.
2. **Score.** n8n reads the lead's homepage, then Claude Haiku 5.5 (through OpenRouter) returns a score, a tier, reasons, risks and a drafted reply as JSON. Form and website text are treated as untrusted data.
3. **Save.** The contact is created or updated by email, and the company by website domain. Click IDs and UTMs are saved too, and the latest ad click wins.
4. **Route with plain rules, not AI:**

   | Lead | Goes to | Deal | Alert email |
   |---|---|---|---|
   | AI failed, low confidence, or injection suspected | Manager's review queue | If 5+ technicians, never for an injection | Yes |
   | Tier A or B, 25+ technicians | Mid-market rep | Yes | Yes |
   | Tier A or B, under 25 technicians | SMB rep | Yes | Yes |
   | Tier C | Nurture, no owner | No | No |
   | Tier X | Unqualified, no owner | No | No |

   An existing owner is always kept. Tier A also gets a "Call within 5 minutes" task. Every routed lead gets a note with the AI summary and a reply marked "DRAFT, not sent".
5. **Report the qualified lead.** The first time a contact scores Tier A or B, a background workflow tells Google, Meta and GA4.
6. **Report the won deal.** A scheduled workflow finds deals moved to Closed Won and reports each one once. If a won deal turns lost, it handles what each platform allows.

```mermaid
flowchart TD
  F[Web form] --> S{Spam, incomplete<br/>or duplicate?}
  S -->|yes| L[Log and stop]
  S -->|no| AI[Read homepage<br/>AI score as JSON]
  AI --> C{Valid answer?}
  C -->|no, twice| R[Rules-only score<br/>marked Review]
  C -->|yes| H[HubSpot contact<br/>and company]
  R --> H
  H --> RT[Routing rules]
  RT --> D[Owner, deal, note,<br/>task, alert email, log]
  RT -->|first Tier A or B| Q[Qualified Lead Sends]
  D -.->|deal won or lost later| W[Won Deal Watcher]
  W --> V[Revenue Sends]
  Q --> G[Google: validate-only]
  Q --> M[Meta: Test Events]
  Q --> A[GA4: debug mode]
  V --> G
  V --> M
  V --> A
```

## Real vs. simulated

| Part | What actually happened |
|---|---|
| HubSpot | Real API calls to a developer account. Fake people, fake deals |
| AI scoring | Real model calls, about $0.0006 per lead when a website is read |
| Ad clicks | Made up (`SIM-GCLID-...`). No ad spend |
| Google | **Validate-only.** Google's live API checked each event and recorded nothing. This doesn't prove a real upload would match a click |
| Meta | Real events sent with a **Test Events code to a separate test dataset**. Meta still processes test events, so they are kept away from any real dataset |
| GA4 | Checked by Google's validation endpoint, then sent to a test property in **debug mode** and seen in DebugView |
| Lead values | Made-up assumption: close rate times a $12,000 average deal ($3,000 for Tier A, $1,200 for Tier B) |
| Messages to leads | None. Replies are only ever drafts |

No real conversion has been uploaded anywhere.

## How it was tested

Fake people on `example.com` addresses. Some tests read a real public homepage; nothing was sent to those businesses.

- **Intake, 2026-11-23:** spam, duplicates, missing fields, returning leads and a wrong key all handled, including one run through the real form.
- **AI step, 2026-11-30:** the same strong-fit lead sent 3 times scored 92 each time. Both forced failures fell back to the rules-only score.
- **Routing, 2026-11-30, 8 cases:** seven routing cases (Tier A, B, C and X, an injection attempt, a forced AI failure and a returning lead who kept their owner) and one failed run, which sent an error email and marked its log row failed. The five leads that triggered an alert took 3.8 to 7.5 seconds from submit to alert (median 6.1).
- **Won deals, 2026-11-30:** click ID, iPhone click ID, no click ID, no consent (built, not sent), the same deal saved twice (not resent), won then lost, and a forced Meta failure (Google and GA4 still went through, and an alert was sent). Most of these deals were created for the test, not through the form.
- **Qualified leads, 2026-12-06:** a Tier A lead through the real form was accepted by all three platforms in their test modes. Tier C, Tier X, injection and no-consent leads sent nothing. A repeat submission wasn't reported twice.

The routing cases were started as n8n test runs, not form submissions. They ran against the published workflow and the live HubSpot test account.

![GA4 DebugView timeline showing generate_lead from the form followed by qualify_lead from the server about five seconds later](docs/images/ga4-debugview-qualified-lead.jpg)

*GA4 DebugView: `generate_lead` from the form, then `qualify_lead` from n8n.*

More proof: [won deal in Meta Test Events](docs/images/meta-test-events-won-deal.jpg), [won then lost in GA4](docs/images/ga4-debugview-won-then-lost.jpg).

This repo also has 15 offline checks, written for this public copy, that run the actual scoring and routing code from the workflow files: `node --test` (run on Node 24, nothing to install).

## Known limits

- A browser form can't truly hide its secret key. A real version would post from a server or the CRM's own form.
- The form says "Request received" before the run finishes, so a later failure shows up only in the error email.
- Two copies arriving within milliseconds could both pass the duplicate check.
- Only the homepage is read, up to 6,000 characters. Sites that need JavaScript or block automated requests count as unreadable.
- A contact with any existing deal, even a closed one, doesn't get a new one.
- A lead moved from review to qualified by hand isn't reported to the ad platforms.
- The won-deal check runs once a day and skips wins older than 72 hours. Its trigger step is still named "Every 5 minutes" from testing.
- A failed ad platform send isn't retried later. Someone has to fix the cause and clear the "sent at" field.
- Sent events can't be fully undone: GA4 records the status change but keeps the first event, Meta has no undo, and the Google retraction is built but not sent.
- The form accepts a `test_force_ai_failure` field used for testing. Remove it before any real use.

## What's in this repo

| Path | What it is |
|---|---|
| [workflows/lead-qualifier.json](workflows/lead-qualifier.json) | Main flow: form to HubSpot, scoring, routing, alert |
| [workflows/qualified-lead-sends.json](workflows/qualified-lead-sends.json) | Reports a qualified lead to the three platforms |
| [workflows/won-deal-watcher.json](workflows/won-deal-watcher.json), [revenue-sends.json](workflows/revenue-sends.json) | Finds won and lost deals, then reports them |
| [workflows/error-alert.json](workflows/error-alert.json) | Emails on any failed run |
| [workflows/setup/](workflows/setup) | One-time workflows that create the HubSpot fields |
| [test-page/](test-page) | The [lead form](docs/images/test-form.jpg) with simulated ad-click links |
| [samples/](samples) | One AI answer and one set of ad platform payloads from test runs |
| [tests/](tests) | Offline checks on the workflow files |
| [docs/design-decisions.md](docs/design-decisions.md) | Why it's built this way, with dated platform facts |
| [docs/setup.md](docs/setup.md) | Accounts, credentials, fields and tables |

The workflows are exports of the working build with account IDs, credentials and addresses replaced by `YOUR-...` placeholders.

## Run it yourself

You need n8n with Data Tables, a HubSpot developer test account, an OpenRouter key and a Gmail account for alerts. The ad platform sends also need a Google Ads account, a Meta test dataset and a GA4 test property.

1. Follow [docs/setup.md](docs/setup.md) to create the fields, tables and credentials and fill in the placeholders.
2. Copy `test-page/config.example.js` to `test-page/config.local.js` (git ignores it) and add your webhook URL and key.
3. Serve the form with `python3 -m http.server 8765 --bind 127.0.0.1 --directory test-page`, open `http://localhost:8765`, pick a simulated ad click and submit a fake lead.

## Design choices

- **AI scores, rules decide.** Routing is a fixed table, so anyone can see why a lead went where it did.
- **Claim before sending.** The "sent at" time is written before a report goes out, so a crash can cause a missed report but not a double one.
- **The deal keeps its own copy of the click.** A later ad click can't rewrite which ad earned the deal.
- **n8n on purpose.** HubSpot can do much of the lead flow natively. [The comparison](docs/design-decisions.md#what-hubspot-could-do-on-its-own) covers when custom work is worth it.
