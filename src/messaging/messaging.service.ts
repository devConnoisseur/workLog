import { Injectable } from '@nestjs/common';
import type { BotResponseInterface } from './interfaces/bot-response.interface.js';

@Injectable()
export class MessagingService {
    processMessage(message: string): BotResponseInterface | null {
        const command = message.trim().toLowerCase();

        switch (command) {
            case '/start':
            case 'start':
            case 'main_menu':
                return this.startResponse();
            case '/register':
            case 'register':
            case 'register_organisation':
                return this.registerResponse();
            case '/join':
            case 'join':
            case 'join_organisation':
                return this.joinResponse();
            case '/help':
            case 'help':
                return this.helpResponse();
            default:
                return null;
        }
    }

    private startResponse(): BotResponseInterface {
        return {
            text: [
                '👋 *Welcome to WorkLog!*',
                '',
                'Your workplace assistant.',
                '',
                'Manage work activities and stay connected with your organisation.',
                '',
                'Choose an option to continue.',
            ].join('\n'),
            buttons: [
                { id: 'register_organisation', label: 'Register' },
                { id: 'join_organisation', label: 'Join' },
                { id: 'help', label: 'Help' },
            ],
        };
    }

    private registerResponse(): BotResponseInterface {
        return {
            text: [
                '🏢 *Register an organisation*',
                '',
                'To create a WorkLog workspace, return to the main menu and choose Register.',
                'If registration does not start, please try again in a moment.',
            ].join('\n'),
            buttons: [{ id: 'main_menu', label: 'Main menu' }],
        };
    }

    private joinResponse(): BotResponseInterface {
        return {
            text: [
                '👥 *Join an organisation*',
                '',
                'Use the WhatsApp number linked to your WorkLog account to access organisations where you have been invited.',
                '',
                'If you do not have access yet, ask an organisation administrator to invite you.',
                '',
                'Organisation selection will be available when the joining flow is enabled.',
            ].join('\n'),
            buttons: [{ id: 'main_menu', label: 'Main menu' }],
        };
    }

    private helpResponse(): BotResponseInterface {
        return {
            text: [
                '📖 *WorkLog Help*',
                '',
                'WorkLog helps teams manage work activities and stay connected.',
                '',
                '*Register* — create a new organisation.',
                '*Join* — access organisations linked to your WorkLog account.',
                '',
                'Send /start at any time to return to the main menu.',
            ].join('\n'),
            buttons: [{ id: 'main_menu', label: 'Main menu' }],
        };
    }
}
