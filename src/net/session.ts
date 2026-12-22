import { Client, type Room } from "@colyseus/sdk";
import { debugEnabled } from "../game/debug";

// The server is Colyseus 0.18 with schema v5. The preinstalled colyseus.js
// 0.16 package speaks schema v3, so the browser uses @colyseus/sdk 0.18.
// State still arrives by reflection — the client does not import the server classes.

const SAVE_KEY = "streetflo-session";

export interface NetPlayer {
    name: string;
    role: string;
    slot: string;
    connected: boolean;
    ready: boolean;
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
    roomCode: string;
    clockPaused: boolean;
}

interface Toast {
    text: string;
    until: number;
}

interface SavedSession {
    roomId: string;
    reconnectionToken: string;
    roomCode: string;
    role: string;
}

interface ParkLookup {
    roomId: string;
    roomCode: string;
    clients: number;
    locked: boolean;
    phase: string;
}

// One shared bag for both scenes. The world scene writes the hint and the
// chat draft. The UI scene only reads. Keeping the room here means the HUD
// does not need a Phaser event bus for a two-scene prototype.
export const session = {
    room: null as Room | null,
    sessionId: "",
    role: "" as "" | "builder" | "finance",
    roomCode: "",
    chatting: false,
    chatDraft: "",
    hint: "",
    paused: false,
    pingMs: 0,
    toasts: [] as Toast[],
};

let client: Client | null = null;
let pingTimer = 0;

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

export function sceneForPhase(phase: string): string {
    if (phase === "playing") return "Game";
    if (phase === "success" || phase === "fail" || phase === "aborted") return "Result";
    return "Intro";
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

export function normalizeParkCode(value: string): string {
    return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}

export async function createStreet(): Promise<void> {
    if (session.room) return;
    const room = await getClient().create("street_level1");
    bindRoom(room);
    await waitForPark(room);
}

export async function joinStreetByCode(rawCode: string): Promise<void> {
    if (session.room) return;
    const roomCode = normalizeParkCode(rawCode);
    if (roomCode.length !== 4) {
        throw new Error("Type the 4-letter park code.");
    }

    const lookup = await lookupPark(roomCode);
    if (lookup.locked || lookup.clients >= 2) {
        throw new Error("Room Full");
    }
    if (lookup.phase !== "waiting") {
        throw new Error("That park is already playing.");
    }

    try {
        const room = await getClient().joinById(lookup.roomId);
        bindRoom(room);
        await waitForPark(room);
    } catch (error) {
        const detail = error instanceof Error ? error.message.toLowerCase() : "";
        if (detail.includes("locked") || detail.includes("full") || detail.includes("max")) {
            throw new Error("Room Full");
        }
        throw new Error("That park code did not work. Check the letters and try again.");
    }
}

export async function tryRestoreSession(): Promise<boolean> {
    const saved = readSavedSession();
    if (!saved?.reconnectionToken) return false;
    try {
        const room = await getClient().reconnect(saved.reconnectionToken);
        bindRoom(room);
        await waitForPark(room);
        if (saved.role === "builder" || saved.role === "finance") session.role = saved.role;
        if (saved.roomCode) session.roomCode = saved.roomCode;
        return true;
    } catch {
        clearSavedSession();
        return false;
    }
}

export async function dropStreetForDebug(): Promise<void> {
    const room = session.room;
    if (!room) return;
    saveSession(room);
    session.room = null;
    try {
        await room.leave(false);
    } catch {
        // The socket is already closing.
    }
    const saved = readSavedSession();
    if (!saved) return;
    const next = await getClient().reconnect(saved.reconnectionToken);
    bindRoom(next);
    await waitForPark(next);
}

export async function leaveStreet(): Promise<void> {
    const room = session.room;
    session.room = null;
    session.sessionId = "";
    session.role = "";
    session.roomCode = "";
    session.chatting = false;
    session.chatDraft = "";
    session.hint = "";
    session.paused = false;
    session.pingMs = 0;
    stopPing();
    clearSavedSession();
    if (!room) return;
    try {
        await room.leave();
    } catch {
        // The socket may already be closed.
    }
}

function getClient(): Client {
    if (!client) {
        const protocol = location.protocol === "https:" ? "wss" : "ws";
        client = new Client(`${protocol}://${location.hostname}:2567`);
    }
    return client;
}

function bindRoom(room: Room) {
    session.room = room;
    session.sessionId = room.sessionId;
    const state = room.state as NetState | undefined;
    if (state?.roomCode) session.roomCode = state.roomCode;
    const me = state?.players?.get(room.sessionId);
    if (me?.role === "builder" || me?.role === "finance") session.role = me.role;
    saveSession(room);

    room.onMessage("toast", (message: { text?: string }) => {
        if (message?.text) pushToast(message.text);
    });

    room.onStateChange(() => {
        const next = room.state as NetState | undefined;
        if (next?.roomCode) session.roomCode = next.roomCode;
        const mine = next?.players?.get(room.sessionId);
        if (mine?.role === "builder" || mine?.role === "finance") session.role = mine.role;
        saveSession(room);
    });

    room.onLeave(() => {
        // Ignore the leave we asked for ourselves. A surprise close keeps the
        // saved token so a refresh can still reclaim the same Mia or Sam seat.
        if (session.room !== room) return;
        session.room = null;
        session.role = "";
        pushToast("Disconnected from the park.");
    });

    room.onError((code, message) => {
        pushToast(message || `Connection problem (${code}).`);
    });

    startPing();
}

async function lookupPark(roomCode: string): Promise<ParkLookup> {
    const protocol = location.protocol === "https:" ? "https" : "http";
    let response: Response;
    try {
        response = await fetch(`${protocol}://${location.hostname}:2567/api/park/${roomCode}`);
    } catch {
        throw new Error("Can't reach the server. In the server folder, run npm start.");
    }
    if (response.status === 404 || response.status === 400) {
        throw new Error("No park uses that code.");
    }
    if (!response.ok) {
        throw new Error("Could not look up that park code.");
    }
    return await response.json() as ParkLookup;
}

function saveSession(room: Room) {
    const state = room.state as NetState | undefined;
    const me = state?.players?.get(room.sessionId);
    const payload: SavedSession = {
        roomId: room.roomId,
        reconnectionToken: room.reconnectionToken,
        roomCode: state?.roomCode || session.roomCode,
        role: me?.role || session.role,
    };
    sessionStorage.setItem(SAVE_KEY, JSON.stringify(payload));
}

function readSavedSession(): SavedSession | null {
    try {
        const raw = sessionStorage.getItem(SAVE_KEY);
        if (!raw) return null;
        return JSON.parse(raw) as SavedSession;
    } catch {
        return null;
    }
}

function clearSavedSession() {
    sessionStorage.removeItem(SAVE_KEY);
}

async function waitForPark(room: Room) {
    const start = Date.now();
    while (Date.now() - start < 2500) {
        const state = room.state as NetState | undefined;
        if (state?.roomCode && state.players?.get(room.sessionId)) {
            session.roomCode = state.roomCode;
            const me = state.players.get(room.sessionId);
            if (me?.role === "builder" || me?.role === "finance") session.role = me.role;
            saveSession(room);
            return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 30));
    }
}

function startPing() {
    stopPing();
    if (!debugEnabled()) return;
    const tick = () => {
        session.room?.ping((ms) => {
            session.pingMs = Math.round(ms);
        });
    };
    tick();
    pingTimer = window.setInterval(tick, 1000);
}

function stopPing() {
    if (!pingTimer) return;
    window.clearInterval(pingTimer);
    pingTimer = 0;
}
