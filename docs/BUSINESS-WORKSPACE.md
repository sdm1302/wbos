# Business workspace

The original login and mandatory WhatsApp connection flow opens /workspace. Apply supabase/migrations/002_business_workspace.sql after 001_initial.sql in the original PostgreSQL database. Subscribe the existing signed Meta webhook to messages in addition to account_update. Serve the Next.js app with its existing server-side settings. /business-workspace.html?preview uses fictional browser-local records and does not call Meta or PostgreSQL.

Available areas are Overview, Contacts, Inbox, Campaigns, Follow-ups and Reports. Marketing templates must already be approved by Meta and take no parameters. Owners review a segment and submit a template to a selected opted-in recipient. Free-text replies require a customer message within 24 hours. Internal notes stay in the workspace. An ambiguous provider response is marked unconfirmed and is not retried automatically. Duplicate webhook deliveries use the provider message ID. Live delivery receipts update outgoing status. Counts derive from stored records. Owner labels support manual assignment; they do not invite additional team members.

The service role is used only after verifying session, workspace membership and live connection, or verifying an inbound webhook signature. All CRM rows are scoped to the mapped business. Test rollout with an approved Meta test number before sending customer messages.
