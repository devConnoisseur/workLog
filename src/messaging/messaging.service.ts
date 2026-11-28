
import { Injectable } from '@nestjs/common';
import { BotResponseInterface } from './interfaces/bot-response.interface.js';

@Injectable()
export class MessagingService {

    processMessage(message: string): BotResponseInterface | null {

        // Normalise incoming text or button ID.
        const command = message.trim().toLowerCase();

        // Main welcome screen.
        if (command === '/start') {
            return {
                text: [
                    '👋 *Welcome to WorkLog!*',
                    '',
                    'Your workplace assistant.',
                    '',
                    'What would you like to do?'
                ].join('\n'),

                buttons: [
                    {
                        id: 'register_organisation',
                        label: 'Register'
                    },
                    {
                        id: 'join_organisation',
                        label: 'Join'
                    },
                    {
                        id: 'help',
                        label: 'Help'
                    }
                ]
            };
        }

        // Registration selection.
        if (command === 'register_organisation') {
            return {
                text: [
                    '🏢 *Register an organisation*',
                    '',
                    'Organisation registration is coming soon.',
                    '',
                    'You will be able to create your organisation and invite your team here.'
                ].join('\n')
            };
        }

        // Join organisation selection.
        if (command === 'join_organisation') {
            return {
                text: [
                    '👥 *Join an organisation*',
                    '',
                    'To join an organisation, you will need an invitation from its administrator.',
                    '',
                    'Organisation joining will be available soon.'
                ].join('\n')
            };
        }

        // Help selection.
        if (command === 'help' || command === '/help') {
            return {
                text: [
                    '📖 *WorkLog Help*',
                    '',
                    'WorkLog helps organisations manage tasks and record daily activities.',
                    '',
                    '*Available commands:*',
                    '/start - Open the main menu',
                    '/help - Get help',
                    '',
                    'More features coming soon!'
                ].join('\n')
            };
        }

        // Ignore unknown messages.
        return null;
    }
}
