import { Client, type Room } from "@colyseus/sdk";

// The server is Colyseus 0.18 with schema v5. The preinstalled colyseus.js
// 0.16 package speaks schema v3, so the browser uses @colyseus/sdk 0.18.
// State still arrives by reflection — the client does not import the server classes.

export interface NetPlayer {
    name: string;
    role: string;
    x: number;
    y: number;
    facing: string;
}

export interface NetChatLine {
    from: string;
    text: string;
}

export interface NetState {
    players: {
        get(id: string): NetPlayer | undefined;
        forEach(callback: (player: NetPlayer, id: string) => void): void;
        size: number;
    };
    chat: { length: number; [index: number]: NetChatLine | undefined };
    cash: number;
    timeLeft: number;
    phase: string;
    wood: boolean;
    wheels: boolean;
    cooler: boolean;
    ingredients: boolean;
    cartBuilt: boolean;
    rivalIntel: boolean;
    stickers: boolean;
    ingredientPrice: number;
    priceWheels: number;
    priceCooler: number;
    priceStickers: number;
    pendingItem: string;
    pendingCost: number;
    notice: string;
    failReason: string;
}

interface Toast {
    text: string;
    until: number;
}

// One shared bag for both scenes. The world scene writes the hint and the
// chat draft. The UI scene only reads. Keeping the room here means the HUD
// does not need a Phaser event bus for a two-scene prototype.
export const session = {
    room: null as Room | null,
    sessionId: "",
    role: "" as "" | "builder" | "finance",
    chatting: false,
    chatDraft: "",
    hint: "",
    paused: false,
    toasts: [] as Toast[],
};

let client: Client | null = null;

export function getState(): NetState | null {
    const state = session.room?.state as NetState | undefined;
    if (!state?.players) return null;
    return state;
}

export function findPlayers(state: NetState): { me?: NetPlayer; partner?: NetPlayer } {
    let me: NetPlayer | undefined;
    let partner: NetPlayer | undefined;
    state.players.forEach((player, id) => {
        if (id === session.sessionId) me = player;
        else partner = player;
    });
    return { me, partner };
}

export function pushToast(text: string) {
    session.toasts.push({ text, until: performance.now() + 3600 });
    if (session.toasts.length > 3) session.toasts.shift();
}

export function latestToast(): string {
    const now = performance.now();
    session.toasts = session.toasts.filter((toast) => toast.until > now);
    return session.toasts.length ? session.toasts[session.toasts.length - 1].text : "";
}

export async function joinStreet(): Promise<void> {
    if (session.room) return;

    // Same hostname as the page, fixed Colyseus port. Two browser windows
    // both call joinOrCreate("street_level1") and land in one room.
    if (!client) {
        const protocol = location.protocol === "https:" ? "wss" : "ws";
        client = new Client(`${protocol}://${location.hostname}:2567`);
    }

    const room = await client.joinOrCreate("street_level1");
    session.room = room;
    session.sessionId = room.sessionId;

    room.onMessage("toast", (message: { text?: string }) => {
        if (message?.text) pushToast(message.text);
    });

    room.onLeave(() => {
        // Ignore the leave we asked for ourselves. A surprise close clears
        // the session so the HUD can show "disconnected" instead of a frozen park.
        if (session.room !== room) return;
        session.room = null;
        session.role = "";
        pushToast("Disconnected from the park.");
    });

    room.onError((code, message) => {
        pushToast(message || `Connection problem (${code}).`);
    });
}

export async function leaveStreet(): Promise<void> {
    const room = session.room;
    session.room = null;
    session.sessionId = "";
    session.role = "";
    session.chatting = false;
    session.chatDraft = "";
    session.hint = "";
    session.paused = false;
    if (!room) return;
    try {
        await room.leave();
    } catch {
        // The socket may already be closed.
    }
}
