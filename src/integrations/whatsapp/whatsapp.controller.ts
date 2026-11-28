
import {
    Body,
    Controller,
    ForbiddenException,
    Get,
    HttpCode,
    HttpStatus,
    Logger,
    Post,
    Query,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

import { WhatsappWebhookService } from './whatsapp.service.js';

import type { WhatsAppWebhookPayload  } from './interfaces/whatsapp-webhook.interface.js';

@Controller('webhooks')
export class WhatsappWebhookController {

    private readonly logger = new Logger(WhatsappWebhookController.name);

    constructor(
        private readonly whatsappWebhookService: WhatsappWebhookService,
        private readonly configService: ConfigService,
    ) {}


    // Meta calls this GET endpoint when verifying our callback URL.
    @Get('whatsapp')
    verifyWebhook(
        @Query('hub.mode') mode: string,
        @Query('hub.verify_token') verifyToken: string,
        @Query('hub.challenge') challenge: string,
    ) {

        const myVerifyToken = this.configService.getOrThrow<string>(
            'WHATSAPP_VERIFY_TOKEN',
        );

        // Confirm that the request is a valid subscription verification.
        if (
            mode === 'subscribe' &&
            verifyToken === myVerifyToken
        ) {
            return challenge;
        }

        throw new ForbiddenException('Webhook verification failed');
    }


    // Meta sends incoming WhatsApp events to this POST endpoint.
    @Post('whatsapp')
    @HttpCode(HttpStatus.OK)
    async receiveMessage(
        @Body() data: WhatsAppWebhookPayload,
    ) {

        this.logger.log('WhatsApp webhook received');

        // Delegate all processing to WhatsAppService.
        await this.whatsappWebhookService.handleWebhook(data);

        // Acknowledge receipt to Meta.
        return {
            received: true,
        };
    }
}
