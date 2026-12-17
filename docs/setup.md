# Setup

These files are cleaned exports of the working build. The cleaned copies haven't been imported into a fresh n8n, so expect to reselect credentials and tables after importing.

Keep Google in validate-only mode, and use a Meta dataset and GA4 property made only for testing.

## 1. Credentials in n8n

| Placeholder | Type | What it holds |
|---|---|---|
| `YOUR-HUBSPOT-CREDENTIAL-ID` | HubSpot App Token | A HubSpot service key. Scopes: read and write for contacts, companies and deals, read and write for their schemas, and `crm.objects.owners.read` |
| `YOUR-WEBHOOK-KEY-CREDENTIAL-ID` | Header Auth | Header `X-Crewlane-Key` with a long random value |
| `YOUR-OPENROUTER-CREDENTIAL-ID` | Header Auth | Header `Authorization`, value `Bearer` plus your OpenRouter key |
| `YOUR-GMAIL-CREDENTIAL-ID` | Gmail OAuth2 | The account that sends alerts |
| `YOUR-GOOGLE-DATA-MANAGER-CREDENTIAL-ID` | Google OAuth2 | Scope `https://www.googleapis.com/auth/datamanager` |
| `YOUR-META-CAPI-CREDENTIAL-ID` | Query Auth | `access_token`, a Conversions API token for the test dataset only |
| `YOUR-GA4-SECRET-CREDENTIAL-ID` | Query Auth | `api_secret`, a Measurement Protocol secret |

## 2. HubSpot fields

Import and run the three workflows in `workflows/setup/` once, in order. They create the contact and deal fields and add a "Nurture" lead status.

Then add these deal fields by hand. Types are based on how the workflows use them.

| Deal field | Type |
|---|---|
| `rev_sent_at`, `rev_retracted_at` | Date and time |
| `rev_sent_value` | Number |
| `rev_send_status` | Single-line text |
| `rev_google_result`, `rev_meta_result`, `rev_ga4_result`, `rev_retraction_result` | Multi-line text |

You also need three HubSpot users to act as the manager, SMB rep and mid-market rep.

## 3. n8n Data Tables

Types are based on how the workflows use them.

- **`crewlane_lead_qualifier_log`** (`YOUR-LEAD-LOG-TABLE-ID`)
  - Text: `run_id`, `received_at`, `email_hash`, `email_domain`, `tier`, `confidence`, `routed_to`, `path`, `hubspot_contact_id`, `hubspot_company_id`, `ai_model`, `note`
  - Number: `score`, `seconds_to_crm`, `seconds_to_alert`, `ai_tokens`, `ai_cost_usd`
- **`revenue_send_log`** (`YOUR-SEND-LOG-TABLE-ID`)
  - Text: `deal_id`, `deal_name`, `contact_id`, `platform`, `kind`, `mode`, `result`, `detail`, `sent_at`, `watcher_run_id`
  - Number: `response_code`

## 4. Import the workflows

Import in this order, and publish each one before the next refers to it: `error-alert`, `qualified-lead-sends`, `revenue-sends`, `won-deal-watcher`, `lead-qualifier`. Set `error-alert` as the error workflow in the settings of the other four.

Then replace the remaining placeholders:

| Where | What to fill in |
|---|---|
| Lead Qualifier, "Route lead" | Three owner IDs and your portal ID |
| Lead Qualifier, "Email rep alert" | Your portal ID in the deal link |
| Lead Qualifier, "Send qualified-lead signal" | The Qualified Lead Sends workflow |
| Won Deal Watcher, "Watcher settings" | The Revenue Sends workflow ID and the alert address |
| Error Alert, "Email the admin" | The alert address |
| Both send workflows, "Test destinations" | Google Ads account and conversion action IDs, Meta dataset ID and Test Events code, GA4 measurement ID |
| Every Data Table step | Your two tables |

Meta gives a different Test Events code per channel. Use the **Website** code for qualified leads and the **Offline** code for won deals, with the Test Events tab open on that channel. Both Google conversion actions need to be the "import from clicks" type.

To search for anything missed, look for `YOUR-`, `G-XXXXXXXXXX` and `you@example.com`.
