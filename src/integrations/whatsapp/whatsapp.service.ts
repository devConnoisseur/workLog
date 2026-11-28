
import { Injectable, Logger } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

import { WhatsAppWebhookPayload } from './interfaces/whatsapp-webhook.interface.js';
import { MessagingService } from '../../messaging/messaging.service.js';
import { BotResponseInterface } from '../../messaging/interfaces/bot-response.interface.js';

@Injectable()
export class WhatsappWebhookService {

    private readonly logger = new Logger(WhatsappWebhookService.name);

    constructor(
        private readonly httpService: HttpService,
        private readonly configService: ConfigService,
        private readonly messagingService: MessagingService,
    ) {}


    async handleWebhook(data: WhatsAppWebhookPayload): Promise<void> {

        const entry = data.entry?.[0];

        if (!entry) return;

        const change = entry.changes?.[0];

        if (change?.field !== 'messages') return;

        const value = change.value;

        const message = value.messages?.[0];

        if (!message) return;

        // Extract normal text messages or interactive button IDs.
        const messageBody =
            message.text?.body ??
            message.interactive?.button_reply?.id;

        if (!messageBody) return;

        const sender = message.from;

        const phoneNumberId = value.metadata.phone_number_id;

        this.logger.log(`Message received: ${messageBody}`);

        // Ask MessagingService what response to return.
        const response = this.messagingService.processMessage(messageBody);

        if (!response) return;

        // Send the response back to WhatsApp.
        await this.sendMessage(
            sender,
            response,
            phoneNumberId,
        );
    }


    async sendMessage(
        recipient: string,
        response: BotResponseInterface,
        phoneNumberId: string,
    ): Promise<void> {

        const token = this.configService.getOrThrow<string>(
            'WHATSAPP_ACCESS_TOKEN',
        );

        const version = this.configService.get<string>(
            'WHATSAPP_API_VERSION',
            'v27.0',
        );

        const url =
            `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;

        // If buttons exist, send an interactive WhatsApp message.
        // Otherwise, send an ordinary text message.
        const payload = response.buttons?.length
            ? {
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: recipient,
                type: 'interactive',

                interactive: {
                    type: 'button',

                    body: {
                        text: response.text,
                    },

                    action: {
                        buttons: response.buttons.map(button => ({
                            type: 'reply',

                            reply: {
                                id: button.id,
                                title: button.label,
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

                text: {
                    body: response.text,
                },
            };

        const result = await firstValueFrom(
            this.httpService.post(
                url,
                payload,
                {
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json',
                    },
                },
            ),
        );

        this.logger.log(
            `WhatsApp message accepted: ${result.data.messages?.[0]?.id}`,
        );
    }
}
