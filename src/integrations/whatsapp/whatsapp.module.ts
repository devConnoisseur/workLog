
import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { WhatsappWebhookController } from './whatsapp.controller.js';
import { WhatsappWebhookService } from './whatsapp.service.js';
import { MessagingModule } from '../../messaging/messaging.module.js';

@Module({
    imports: [
        HttpModule,
        MessagingModule,
    ],

    controllers: [
        WhatsappWebhookController,
    ],

    providers: [
        WhatsappWebhookService,
    ],
})
export class WhatsappModule {}
