# WorkLog organisation registration

## WhatsApp flow

1. The user sends /start and selects Register.
2. WorkLog asks for the organisation name.
3. WorkLog asks for the owner's full name.
4. WorkLog shows a confirmation screen.
5. The user confirms, edits the organisation name, or cancels.
6. WorkLog creates the user, organisation and OWNER membership in one MongoDB transaction.
7. The user receives a success message and can return to the main menu.

The WhatsApp phone number is the user's identity. A user can own or join multiple organisations because organisation roles are stored in a separate memberships collection.

Registration conversations are persisted for 30 minutes. A user can send /cancel to stop or /start to return to the main menu.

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

Copy .env.example to .env and set MONGODB_URI:

```bash
cp .env.example .env
```

Then fill in your MongoDB Atlas connection string and WhatsApp credentials. Do not commit .env.

## Local verification

```bash
npm test
npm run build
npm run start:dev
```

The signup flow can be tested with a real WhatsApp message after the webhook is pointed at the running local server through ngrok.
