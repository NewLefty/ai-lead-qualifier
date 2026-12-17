# Design decisions

Platform facts below were checked on the dates shown. They change, so recheck before relying on them.

## Lead flow

| Decision | Why |
|---|---|
| Logic lives in n8n, not HubSpot workflows | HubSpot workflows need a paid plan or a trial. It also means another CRM would only replace the CRM steps |
| Poll for won deals instead of using webhooks | HubSpot webhooks need an app built with its command-line tool. A service key is simpler and can't receive webhooks (HubSpot docs, 2026-11-22) |
| Search companies by domain, then create | Company domain isn't a unique field in HubSpot by default, so create-or-update by domain isn't available |
| Creates don't retry, updates do | If a reply is lost, retrying a create could make a second deal, note or task |
| Model thinking turned off | In testing, the model spent its whole token allowance on thinking and returned no answer. The fallback caught it |
| Own click fields in HubSpot | HubSpot has built-in fields for the Google and Facebook click IDs, but none for gbraid, wbraid or UTMs |

## Sending conversions

| Decision | Why |
|---|---|
| Separate Meta dataset and GA4 property for testing | Meta says events sent with a Test Events code are not dropped and still feed targeting and measurement ([Meta docs](https://developers.facebook.com/docs/marketing-api/conversions-api/using-the-api), 2026-11-23) |
| `validateOnly: true` forced in the Google send step itself | A real upload can't happen by changing the payload alone |
| Google Data Manager API | Since 2026-06-15, new offline conversion integrations must use it instead of the Google Ads API ([Google docs](https://developers.google.com/google-ads/api/docs/conversions/upload-offline), 2026-11-23) |
| One Google conversion action per funnel stage, with "Qualified lead" set as secondary | Google recommends separate actions per stage ([help page](https://support.google.com/google-ads/answer/10029210), 2026-12-06). Secondary keeps it out of bidding |
| Meta custom event `QualifiedLead`, sent as a website event | Meta's CRM lead integration only supports its own lead forms ([Meta docs](https://developers.facebook.com/documentation/ads-commerce/conversions-api/conversion-leads-integration/payload-specification), 2026-12-06) |
| Won deals go to Meta as `physical_store` | Test Events offered only Website and Offline channels. `system_generated` events were accepted but hidden there |
| GA4 gets no hashed email or phone | It accepts them only with user-provided data collection on and a Google Ads link ([Google docs](https://developers.google.com/analytics/devguides/collection/ga4/uid-data), 2026-11-23) |
| Hashes are never saved to HubSpot | They are built inside the run, used and dropped |
| Wins older than 72 hours are skipped | GA4 only accepts events backdated up to 72 hours ([Google docs](https://developers.google.com/analytics/devguides/collection/protocol/ga4/sending-events), 2026-11-23) |

## When a won deal turns lost

| Platform | What's possible | What this build does |
|---|---|---|
| Google | The Data Manager API has no retraction. The Google Ads API does, but not for wbraid clicks, and whether it matches a Data Manager upload isn't documented (2026-11-23) | Builds the retraction, doesn't send it |
| Meta | No documented way to delete or adjust a sent event | Logs "no retraction possible" |
| GA4 | Events can't be deleted | Sends `close_unconvert_lead`. The first event stays |

## Things testing turned up

- The HubSpot node rejects ISO dates for custom date-time fields. It needs epoch milliseconds.
- A wrong Meta Test Events code isn't an error. Meta answers 200 with a warning, so the workflow reads the warning. The code also differs per channel (Website, Offline).
- A brand-new Google conversion action returned "Resource not found" for a few minutes, then worked.
- n8n runs error workflows only for live runs, not manual tests. The alert had to be proven with a real form submission.
- GA4 DebugView showed three `close_convert_lead` events where four had been sent. One deal was sent twice during testing, so it may have been treated as a duplicate. That wasn't confirmed.

## What HubSpot could do on its own

Checked against HubSpot's help pages on 2026-12-08. No native version was built.

| This build | Native in HubSpot? |
|---|---|
| Form, spam protection, dedupe, company linking | Yes |
| Owner, deal, task, note and alert | Yes, with workflow actions. The plan needed wasn't confirmed |
| AI fit score | Mostly, through a [workflow AI action](https://knowledge.hubspot.com/workflows/use-ai-to-manage-data-in-workflows) that uses paid credits, can't reach the internet, and returns a blank when credits run out |
| Conversions to Google and Meta | Partly. Plan and stage coverage weren't confirmed |
| Conversions to GA4 | Not as far as I know (not confirmed) |

For a company already paying for HubSpot Professional, I would start with the native tools and use n8n only for the gaps: reading the lead's website, logging AI cost per lead, and GA4.

The test account also has a 7-report dashboard made in HubSpot's own report builder (leads by tier and ad source, speed to lead, deals by stage and so on), showing test data only.
