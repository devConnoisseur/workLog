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
                'Create a WorkLog workspace for your company. The person who registers it becomes its owner and can invite the team.',
                '',
                'Organisation registration will be available here soon.',
            ].join('\n'),
            buttons: [{ id: 'main_menu', label: 'Main menu' }],
        };
    }

    private joinResponse(): BotResponseInterface {
        return {
            text: [
                '👥 *Join an organisation*',
                '',
                'Use the WhatsApp number linked to your WorkLog account to access your organisations.',
                '',
                'If your account belongs to more than one organisation, you will be able to choose which one to open.',
                '',
                'If you do not have access yet, ask an organisation administrator to invite you.',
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
                '*Join* — access the organisations linked to your WorkLog account.',
                '',
                'Send /start at any time to return to the main menu.',
            ].join('\n'),
            buttons: [{ id: 'main_menu', label: 'Main menu' }],
        };
    }
}
