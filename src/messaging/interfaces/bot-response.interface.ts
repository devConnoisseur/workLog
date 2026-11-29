export interface BotResponseInterface {
    text: string;
    buttons?: { id: string; label: string }[];
    flow?: { id: string; token: string; cta?: string };
}
