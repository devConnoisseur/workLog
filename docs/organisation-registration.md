# WorkLog organisation registration

## WhatsApp flow

1. The user sends /start and selects Register.
2. WorkLog asks for the organisation name.
3. For a new WhatsApp number, WorkLog asks for the owner's full name. Existing users reuse the name on their WorkLog account.
4. WorkLog shows a confirmation screen.
5. The user confirms, edits either detail, or cancels.
6. WorkLog creates or reuses the user, creates the organisation and OWNER membership in one MongoDB transaction.
7. The user receives a success message and can return to the main menu.

The WhatsApp phone number is the user's identity. A user can own or join multiple organisations because organisation roles are stored in a separate memberships collection. Registering another organisation does not create a second user account for the same phone number.

Registration conversations are persisted for 30 minutes. A user can send /cancel to stop or /start to return to the main menu. The confirmation step prevents organisation creation until the user confirms. The CREATING state prevents a second confirmation from creating a duplicate organisation while the first transaction is running.

## Collections

- users: one record per WhatsApp phone number.
- organisations: organisation workspaces.
- memberships: user-to-organisation relationship and role.
- registration_sessions: temporary registration state, automatically expired by a MongoDB TTL index.

## Database setup

Install the packages:

```bash
npm install
```

Create a MongoDB Atlas cluster, create a database user, allow your development IP address in Network Access, and copy the Node.js connection string. Use a replica-set Atlas cluster because the final registration writes are committed in a transaction.

Copy .env.example to .env and set MONGODB_URI. Do not commit .env.

## Local verification

```bash
npm install
npm test
npm run build
npm run start:dev
```

The signup flow can be tested with a real WhatsApp message after the webhook is pointed at the running local server through ngrok.
