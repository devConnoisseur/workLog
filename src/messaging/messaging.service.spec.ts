import { MessagingService } from './messaging.service.js';

describe('MessagingService', () => {
    let service: MessagingService;

    beforeEach(() => {
        service = new MessagingService();
    });

    it('returns the welcome menu for /start', () => {
        const response = service.processMessage('/start');

        expect(response?.text).toContain('Welcome to WorkLog');
        expect(response?.buttons).toEqual([
            { id: 'register_organisation', label: 'Register' },
            { id: 'join_organisation', label: 'Join' },
            { id: 'help', label: 'Help' },
        ]);
    });

    it('handles button selections', () => {
        expect(service.processMessage('register_organisation')?.text).toContain('Register an organisation');
        expect(service.processMessage('join_organisation')?.text).toContain('organisations');
        expect(service.processMessage('help')?.text).toContain('WorkLog Help');
    });

    it('allows users to return to the main menu', () => {
        expect(service.processMessage('main_menu')?.buttons).toHaveLength(3);
    });

    it('ignores unknown messages', () => {
        expect(service.processMessage('hello there')).toBeNull();
    });
});
