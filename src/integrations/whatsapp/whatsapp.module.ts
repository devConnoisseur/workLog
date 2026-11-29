import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { WhatsappWebhookController } from './whatsapp.controller.js';
import { WhatsappWebhookService } from './whatsapp.service.js';
import { MessagingModule } from '../../messaging/messaging.module.js';
import { OrganisationRegistrationModule } from '../../organisations/organisation-registration.module.js';

@Module({
    imports: [
        HttpModule,
        MessagingModule,
        OrganisationRegistrationModule,
    ],
    controllers: [WhatsappWebhookController],
    providers: [WhatsappWebhookService],
})
export class WhatsappModule {}
