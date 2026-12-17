// Copy this file to config.local.js (which git ignores) and fill in the values.
// The webhook key is a test-build key only. A browser form can't truly hide a secret;
// a production form would post from a server or the CRM's own form.
window.CREWLANE_CONFIG = {
  webhookUrl: "https://YOUR-N8N-HOST/webhook/crewlane-lead",
  webhookKey: "paste-the-test-key-here",
  gaMeasurementId: "" // optional: your GA4 test property, for example G-XXXXXXXXXX. Without it, GA4 sends are skipped
};
