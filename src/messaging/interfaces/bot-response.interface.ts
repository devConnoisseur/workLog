
export interface BotResponseInterface {
    text: string;

    buttons?: {
        id: string;
        label: string;
    }[];
}
