import { readFile } from 'node:fs/promises';

const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
const businessAccountId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
const apiVersion = process.env.WHATSAPP_API_VERSION || 'v27.0';
const configuredFlowId = process.env.WHATSAPP_REGISTRATION_FLOW_ID;
const flowName = process.env.WHATSAPP_REGISTRATION_FLOW_NAME || 'worklog_organisation_registration';

if (!accessToken || !businessAccountId) {
    throw new Error(
        'Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_BUSINESS_ACCOUNT_ID in your .env file first.',
    );
}

if (configuredFlowId) {
    console.log(
        `A registration Flow is already configured (WHATSAPP_REGISTRATION_FLOW_ID=${configuredFlowId}). ` +
        'Remove that value from .env only if you intentionally want to create a replacement Flow.',
    );
    process.exit(0);
}

const flowJson = JSON.parse(
    await readFile(new URL('../flows/organisation-registration.flow.json', import.meta.url), 'utf8'),
);

const response = await fetch(
    `https://graph.facebook.com/${apiVersion}/${businessAccountId}/flows`,
    {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            name: flowName,
            categories: ['SIGN_UP'],
            flow_json: JSON.stringify(flowJson),
            publish: false,
        }),
    },
);

const result = await response.json();

if (!response.ok) {
    throw new Error(
        `Meta could not create the WorkLog registration Flow (HTTP ${response.status}): ${JSON.stringify(result)}`,
    );
}

if (result.validation_errors?.length) {
    throw new Error(
        `Meta rejected the Flow JSON: ${JSON.stringify(result.validation_errors, null, 2)}`,
    );
}

if (!result.id) {
    throw new Error(`Meta did not return a Flow ID: ${JSON.stringify(result)}`);
}

console.log('WorkLog registration Flow created successfully.');
console.log('');
console.log('Add this line to your local .env file:');
console.log(`WHATSAPP_REGISTRATION_FLOW_ID=${result.id}`);
console.log('');
console.log('Then restart the backend. Keep this Flow ID private to your configuration; do not commit .env.');
