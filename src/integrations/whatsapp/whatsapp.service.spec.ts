import { of } from 'rxjs';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';

import { WhatsappWebhookService } from './whatsapp.service.js';
import { MessagingService } from '../../messaging/messaging.service.js';
import type { WhatsAppWebhookPayload } from './interfaces/whatsapp-webhook.interface.js';

describe('WhatsappWebhookService', () => {
    let service: WhatsappWebhookService;
    let httpService: { post: ReturnType<typeof vi.fn> };
    let configService: { getOrThrow: ReturnType<typeof vi.fn>; get: ReturnType<typeof vi.fn> };
    let messagingService: MessagingService;
    let registrationService: { handleMessage: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        httpService = {
            post: vi.fn().mockReturnValue(of({ data: { messages: [{ id: 'wamid.test' }] } })),
        };
        configService = {
            getOrThrow: vi.fn().mockReturnValue('test-token'),
            get: vi.fn((key: string, defaultValue?: string) => key === 'WHATSAPP_API_VERSION' ? 'v27.0' : defaultValue),
        };
        messagingService = new MessagingService();
        registrationService = {
            handleMessage: vi.fn().mockResolvedValue(null),
            handleFlowSubmission: vi.fn().mockResolvedValue({ text: 'Please confirm your organisation details.' }),
        };

        service = new WhatsappWebhookService(
            httpService as unknown as HttpService,
            configService as unknown as ConfigService,
            messagingService,
            registrationService as never,
        );
    });

    it('sends the start menu when a user sends /start', async () => {
        const payload: WhatsAppWebhookPayload = {
            object: 'whatsapp_business_account',
            entry: [{
                id: 'account-id',
                changes: [{
                    field: 'messages',
                    value: {
                        metadata: {
                            display_phone_number: '15550000000',
                            phone_number_id: 'phone-id',
                        },
                        messages: [{
                            from: '2349000000000',
                            id: 'message-id',
                            timestamp: '1',
                            type: 'text',
                            text: { body: '/start' },
                        }],
                    },
                }],
            }],
        };

        await service.handleWebhook(payload);

        expect(httpService.post).toHaveBeenCalledOnce();
        const [url, body, options] = httpService.post.mock.calls[0];

        expect(url).toBe('https://graph.facebook.com/v27.0/phone-id/messages');
        expect(body.type).toBe('interactive');
        expect(body.interactive.action.buttons).toHaveLength(3);
        expect(body.interactive.action.buttons.map((button: { reply: { id: string } }) => button.reply.id))
            .toEqual(['register_organisation', 'join_organisation', 'help']);
        expect(options.headers.Authorization).toBe('Bearer test-token');
    });

    it('routes a button reply through MessagingService and returns a main-menu button', async () => {
        const payload: WhatsAppWebhookPayload = {
            object: 'whatsapp_business_account',
            entry: [{
                id: 'account-id',
                changes: [{
                    field: 'messages',
                    value: {
                        metadata: {
                            display_phone_number: '15550000000',
                            phone_number_id: 'phone-id',
                        },
                        messages: [{
                            from: '2349000000000',
                            id: 'message-id',
                            timestamp: '1',
                            type: 'interactive',
                            interactive: {
                                type: 'button_reply',
                                button_reply: {
                                    id: 'join_organisation',
                                    title: 'Join',
                                },
                            },
                        }],
                    },
                }],
            }],
        };

        await service.handleWebhook(payload);

        expect(httpService.post).toHaveBeenCalledOnce();
        const body = httpService.post.mock.calls[0][1];

        expect(body.type).toBe('interactive');
        expect(body.interactive.body.text).toContain('Join an organisation');
        expect(body.interactive.action.buttons).toEqual([
            {
                type: 'reply',
                reply: {
                    id: 'main_menu',
                    title: 'Main menu',
                },
            },
        ]);
    });


    it('passes the Register button into the registration workflow', async () => {
        registrationService.handleMessage.mockResolvedValue({
            text: 'What is the full name of your company or organisation?',
            buttons: [{ id: 'cancel_registration', label: 'Cancel' }],
        });

        const payload: WhatsAppWebhookPayload = {
            object: 'whatsapp_business_account',
            entry: [{
                id: 'account-id',
                changes: [{
                    field: 'messages',
                    value: {
                        metadata: {
                            display_phone_number: '15550000000',
                            phone_number_id: 'phone-id',
                        },
                        messages: [{
                            from: '2349000000000',
                            id: 'message-id',
                            timestamp: '1',
                            type: 'interactive',
                            interactive: {
                                type: 'button_reply',
                                button_reply: {
                                    id: 'register_organisation',
                                    title: 'Register',
                                },
                            },
                        }],
                    },
                }],
            }],
        };

        await service.handleWebhook(payload);

        expect(registrationService.handleMessage).toHaveBeenCalledWith(
            '2349000000000',
            'register_organisation',
        );
        expect(httpService.post).toHaveBeenCalledOnce();
        expect(httpService.post.mock.calls[0][1].interactive.body.text)
            .toContain('full name of your company');
    });


    it('routes a submitted WhatsApp Flow form to registration service', async () => {
        registrationService.handleFlowSubmission.mockResolvedValue({
            text: 'Please confirm your organisation details.',
            buttons: [{ id: 'confirm_registration', label: 'Confirm' }],
        });
        const payload: WhatsAppWebhookPayload = {
            object: 'whatsapp_business_account',
            entry: [{
                id: 'account-id',
                changes: [{
                    field: 'messages',
                    value: {
                        metadata: { display_phone_number: '15550000000', phone_number_id: 'phone-id' },
                        messages: [{
                            from: '2349000000000',
                            id: 'flow-reply-id',
                            timestamp: '1',
                            type: 'interactive',
                            interactive: {
                                type: 'nfm_reply',
                                nfm_reply: {
                                    name: 'flow',
                                    body: 'Sent',
                                    response_json: JSON.stringify({
                                        flow_token: 'flow-token-test',
                                        organisation_name: 'Acme Ltd',
                                        owner_name: 'Alex Doe',
                                    }),
                                },
                            },
                        }],
                    },
                }],
            }],
        };

        await service.handleWebhook(payload);

        expect(registrationService.handleFlowSubmission).toHaveBeenCalledWith(
            '2349000000000',
            'flow-token-test',
            {
                flow_token: 'flow-token-test',
                organisation_name: 'Acme Ltd',
                owner_name: 'Alex Doe',
            },
        );
        expect(httpService.post).toHaveBeenCalledOnce();
        expect(httpService.post.mock.calls[0][1].interactive.body.text)
            .toContain('confirm your organisation details');
    });


    it('sends registration Flows in draft mode by default', async () => {
        await service.sendMessage(
            '2349000000000',
            {
                text: 'Complete the registration form.',
                flow: {
                    id: '1875400836809791',
                    token: 'flow-token-test',
                    cta: 'Register organisation',
                },
            },
            'phone-id',
        );

        const body = httpService.post.mock.calls[0][1];
        expect(body.type).toBe('interactive');
        expect(body.interactive.type).toBe('flow');
        expect(body.interactive.action.parameters.mode).toBe('draft');
        expect(body.interactive.action.parameters.flow_id).toBe('1875400836809791');
        expect(body.interactive.action.parameters.flow_token).toBe('flow-token-test');
    });

    it('ignores delivery status notifications', async () => {
        const payload: WhatsAppWebhookPayload = {
            object: 'whatsapp_business_account',
            entry: [{
                id: 'account-id',
                changes: [{
                    field: 'messages',
                    value: {
                        metadata: {
                            display_phone_number: '15550000000',
                            phone_number_id: 'phone-id',
                        },
                        statuses: [{
                            id: 'wamid.test',
                            status: 'delivered',
                            timestamp: '1',
                            recipient_id: '2349000000000',
                        }],
                    },
                }],
            }],
        };

        await service.handleWebhook(payload);

        expect(httpService.post).not.toHaveBeenCalled();
    });
});
