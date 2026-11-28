
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

import { WhatsappModule } from './integrations/whatsapp/whatsapp.module.js';

@Module({
    imports: [

        // Loads environment variables from .env.
        // isGlobal means other modules can inject ConfigService.
        ConfigModule.forRoot({
            isGlobal: true,
        }),

        // Registers our WhatsApp integration.
        WhatsappModule,
    ],

    controllers: [
        AppController,
    ],

    providers: [
        AppService,
    ],
})
export class AppModule {}
