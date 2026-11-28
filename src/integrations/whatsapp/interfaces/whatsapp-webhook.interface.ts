export interface WhatsAppWebhookPayload {
    object: string;
    entry?: {
        id: string;
        changes?: {
            field: string;
            value: {
                messaging_product?: string;
                metadata?: {
                    display_phone_number: string;
                    phone_number_id: string;
                };
                messages?: {
                    from: string;
                    id: string;
                    timestamp: string;
                    type: string;
                    text?: {
                        body: string;
                    };
                    interactive?: {
                        type: string;
                        button_reply?: {
                            id: string;
                            title: string;
                        };
                        nfm_reply?: { name?: string; body?: string; response_json?: string; flow_token?: string };
                        list_reply?: {
                            id: string;
                            title: string;
                            description?: string;
                        };
                    };
                }[];
                statuses?: {
                    id: string;
                    status: string;
                    timestamp: string;
                    recipient_id: string;
                }[];
            };
        }[];
    }[];
}
