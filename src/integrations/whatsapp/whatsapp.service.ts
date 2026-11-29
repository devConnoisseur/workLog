import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

import type { WhatsAppWebhookPayload } from './interfaces/whatsapp-webhook.interface.js';
import { MessagingService } from '../../messaging/messaging.service.js';
import { OrganisationRegistrationService } from '../../organisations/organisation-registration.service.js';
import type { BotResponseInterface } from '../../messaging/interfaces/bot-response.interface.js';

@Injectable()
export class WhatsappWebhookService {
    private readonly logger = new Logger(WhatsappWebhookService.name);

    constructor(
        private readonly httpService: HttpService,
        private readonly configService: ConfigService,
        private readonly messagingService: MessagingService,
        private readonly registrationService: OrganisationRegistrationService,
    ) {}

    async handleWebhook(data: WhatsAppWebhookPayload): Promise<void> {
        for (const entry of data.entry ?? []) {
            for (const change of entry.changes ?? []) {
                if (change.field !== 'messages') continue;

                const phoneNumberId = change.value.metadata?.phone_number_id;
                if (!phoneNumberId) continue;

                for (const message of change.value.messages ?? []) {
                    if (message.interactive?.nfm_reply?.response_json && message.from) {
                        let submitted: Record<string, unknown>;
                        try {
                            submitted = JSON.parse(message.interactive.nfm_reply.response_json);
                        } catch {
                            this.logger.warn('Ignoring WhatsApp Flow reply with invalid JSON');
                            continue;
                        }
                        const flowToken = String(submitted.flow_token ?? message.interactive.nfm_reply.flow_token ?? '');
                        const response = await this.registrationService.handleFlowSubmission(message.from, flowToken, submitted);
                        await this.sendMessage(message.from, response, phoneNumberId);
                        continue;
                    }

                    const messageBody =
                        message.text?.body ??
                        message.interactive?.button_reply?.id ??
                        message.interactive?.list_reply?.id;

                    if (!messageBody || !message.from) continue;

                    this.logger.log(`Incoming WhatsApp message: ${message.type}`);

                    const registrationResponse = await this.registrationService.handleMessage(
                        message.from,
                        messageBody,
                    );
                    const response = registrationResponse ?? this.messagingService.processMessage(messageBody);

                    if (!response) continue;

                    await this.sendMessage(message.from, response, phoneNumberId);
                }
            }
        }
    }

    async sendMessage(
        recipient: string,
        response: BotResponseInterface,
        phoneNumberId: string,
    ): Promise<void> {
        const token = this.configService.getOrThrow<string>('WHATSAPP_ACCESS_TOKEN');
        const version = this.configService.get<string>('WHATSAPP_API_VERSION', 'v27.0');
        const url = `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;

        const payload = response.flow
            ? {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: recipient,
                type: 'interactive',
                interactive: {
                    type: 'flow',
                    body: { text: response.text },
                    action: {
                        name: 'flow',
                        parameters: {
                            flow_message_version: '3',
                            mode: this.configService.get<'draft' | 'published'>(
                                'WHATSAPP_REGISTRATION_FLOW_MODE',
                                'draft',
                            ),
                            flow_token: response.flow.token,
                            flow_id: response.flow.id,
                            flow_cta: response.flow.cta ?? 'Continue',
                            flow_action: 'navigate',
                            flow_action_payload: { screen: 'REGISTRATION' },
                        },
                    },
                },
            }
            : response.buttons?.length
            ? {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: recipient,
                type: 'interactive',
                interactive: {
                    type: 'button',
                    body: { text: response.text },
                    action: {
                        buttons: response.buttons.slice(0, 3).map((button) => ({
                            type: 'reply',
                            reply: {
                                id: button.id,
                                title: button.label.slice(0, 20),
                            },
                        })),
                    },
                },
            }
            : {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: recipient,
                type: 'text',
                text: { body: response.text },
            };

        try {
            const result = await firstValueFrom(
                this.httpService.post(url, payload, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                }),
            );

            this.logger.log(`WhatsApp message accepted: ${result.data.messages?.[0]?.id ?? 'unknown'}`);
        } catch (error) {
            this.logger.error('Failed to send WhatsApp message', error instanceof Error ? error.stack : String(error));
            throw error;
        }
    }
}
