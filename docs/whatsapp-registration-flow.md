# WorkLog WhatsApp registration Flow

WorkLog uses a static WhatsApp Flow for organisation registration. The form opens inside WhatsApp and collects the organisation name and owner's full name. It does not use a Flow data-exchange endpoint, so no Flow RSA key pair or encrypted endpoint is required.

## Configure Meta

1. Ensure the Meta access token has `whatsapp_business_management` and `whatsapp_business_messaging` permissions for the target WhatsApp Business Account.
2. Set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, and `WHATSAPP_API_VERSION` in your local `.env`.
3. Run `npm run whatsapp:flow:create`. The script creates and publishes the Flow using `flows/organisation-registration.flow.json`.
4. Copy the returned `WHATSAPP_REGISTRATION_FLOW_ID` into `.env`.
5. Restart the backend.

The create script intentionally does not create another Flow when `WHATSAPP_REGISTRATION_FLOW_ID` is already set. To create a replacement, remove that variable locally and run the script again. A published Flow is immutable; create a new Flow when its definition needs to change.

Meta may require the WABA to meet its current eligibility, quality and business-verification requirements before publishing or sending Flows.

## Registration conversation

1. The user sends `/start` and taps Register.
2. WorkLog creates a short-lived registration session and sends the published Flow with a unique, random flow token.
3. The user fills in the two fields and submits the form inside WhatsApp.
4. Meta sends an `interactive.nfm_reply` webhook. WorkLog parses `response_json` and checks the sender, flow token, session state and expiry.
5. WorkLog shows the existing Confirm / Edit / Cancel confirmation message.
6. Confirm creates or reuses the user, creates the organisation and creates the OWNER membership in a MongoDB transaction.

The flow token is bound to the WhatsApp sender and the persisted registration session. A submitted token is retained until the registration is completed so a retried webhook can safely receive the same confirmation response. Registration sessions expire after 30 minutes.

## Environment variables

```env
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_REGISTRATION_FLOW_ID=
WHATSAPP_REGISTRATION_FLOW_NAME=worklog_organisation_registration
WHATSAPP_API_VERSION=v27.0
```

Do not commit `.env` or access tokens.

## Local checks

```bash
npm install
npx vitest run src/organisations/organisation-registration.service.spec.ts src/integrations/whatsapp/whatsapp.service.spec.ts
npm test
npm run build
```
