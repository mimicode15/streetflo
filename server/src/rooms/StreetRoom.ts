import { CloseCode, Room, Client } from "colyseus";
import { ChatLine, Player, StreetState } from "./schema/StreetState.js";
import { uniqueParkCode } from "./parkCode.js";
import {
    MAP_PIXEL_H,
    MAP_PIXEL_W,
    PRICE_COOLER,
    PRICE_INGREDIENTS,
    PRICE_STICKERS,
    PRICE_WHEELS,
    REACH,
    ROUND_SECONDS,
    SALE_PRICE,
    SPAWN,
    SPOTS,
    START_CASH,
    type Role,
    type SpotId,
    isSpotId,
} from "./level1.js";

const FACING = new Set(["up", "down", "left", "right"]);
const DEFAULT_RECONNECT_SECONDS = 30;

type Slot = "mia" | "sam";

// The room is the referee. Each browser walks its own character against the
// tilemap (so controls feel instant) and reports where it ended up. Spending,
// collecting, and the clock only change here, then both screens render that.
export class StreetRoom extends Room<{ state: StreetState; metadata: { roomCode: string; phase: string } }> {
    maxClients = 2;
    state = new StreetState();

    private lastChat = new Map<string, number>();
    private reconnectSeconds = DEFAULT_RECONNECT_SECONDS;

    messages = {
        move: (client: Client, message: { x?: number; y?: number; facing?: string } = {}) => {
            if (!this.roundOpen()) return;
            const player = this.state.players.get(client.sessionId);
            if (!player || !player.connected) return;
            if (typeof message.x !== "number" || typeof message.y !== "number") return;
            if (!Number.isFinite(message.x) || !Number.isFinite(message.y)) return;
            // Trust the point if it is still inside the park. Full collision
            // stays on the client because that is where the tilemap lives.
            player.x = Math.min(MAP_PIXEL_W, Math.max(0, message.x));
            player.y = Math.min(MAP_PIXEL_H, Math.max(0, message.y));
            if (message.facing && FACING.has(message.facing)) player.facing = message.facing;
        },

        interact: (client: Client, message: { target?: string } = {}) => {
            this.interact(client, message.target ?? "");
        },

        decide: (client: Client, message: { yes?: boolean } = {}) => {
            this.decide(client, message.yes === true);
        },

        chat: (client: Client, message: { text?: string } = {}) => {
            this.chat(client, message.text ?? "");
        },

        ready: (client: Client) => {
            const player = this.state.players.get(client.sessionId);
            if (!player) return;
            player.ready = true;
            this.tryStart();
        },

        playAgain: (client: Client) => {
            this.playAgain(client);
        },

        debugSkip: (client: Client) => {
            if (process.env.NODE_ENV === "production") return;
            if (!this.state.players.get(client.sessionId)) return;
            if (this.state.phase !== "playing") return;
            this.state.timeLeft = 5;
            this.state.notice = "Debug: five seconds left on the clock.";
        },
    };

    async onCreate(options: { reconnectSeconds?: number } = {}) {
        if (typeof options.reconnectSeconds === "number" && options.reconnectSeconds > 0) {
            this.reconnectSeconds = options.reconnectSeconds;
        }

        this.resetEconomy();
        this.state.phase = "waiting";
        this.state.clockPaused = true;
        this.state.roomCode = await uniqueParkCode();
        await this.setMetadata({ roomCode: this.state.roomCode, phase: "waiting" });

        this.clock.setInterval(() => this.tick(), 1000);
        console.log(`[street] park ${this.state.roomCode} opened as ${this.roomId}`);
    }

    async onJoin(client: Client) {
        if (this.state.phase !== "waiting") {
            client.leave();
            return;
        }

        const role = this.openRole();
        if (!role) {
            client.leave();
            return;
        }

        const slot: Slot = role === "builder" ? "mia" : "sam";
        const player = new Player();
        player.role = role;
        player.slot = slot;
        player.connected = true;
        player.ready = false;
        player.name = role === "builder" ? "Mia" : "Sam";
        player.x = SPAWN[role].x;
        player.y = SPAWN[role].y;
        player.facing = role === "builder" ? "right" : "left";
        this.state.players.set(client.sessionId, player);
        console.log(`[street] ${player.name} joined park ${this.state.roomCode} as ${slot}`);

        if (this.claimedSlots() >= 2) {
            await this.lock();
            this.state.notice = "Both kids are here. Finish the story, then the clock starts.";
        } else {
            this.state.notice = "Waiting for partner to arrive at the park...";
        }
        this.refreshClockGate();
    }

    async onDrop(client: Client) {
        const player = this.state.players.get(client.sessionId);
        if (!player) return;

        player.connected = false;
        this.refreshClockGate();
        this.state.notice = `${player.name} disconnected — waiting to reconnect...`;
        console.log(`[street] ${player.name} dropped from ${this.state.roomCode}`);

        try {
            await this.allowReconnection(client, this.reconnectSeconds);
        } catch {
            // The grace window expired. onLeave finishes the seat.
        }
    }

    onReconnect(client: Client) {
        const player = this.state.players.get(client.sessionId);
        if (!player) return;
        player.connected = true;
        this.state.notice = `${player.name} is back at the park.`;
        this.refreshClockGate();
        this.tryStart();
        console.log(`[street] ${player.name} reconnected to ${this.state.roomCode}`);
    }

    async onLeave(client: Client, code?: number) {
        const player = this.state.players.get(client.sessionId);
        this.lastChat.delete(client.sessionId);
        if (!player) return;

        // A drop that later times out already marked the player disconnected.
        // A consented leave still has connected === true here.
        const consented = code === CloseCode.CONSENTED;
        if (player.connected && !consented) {
            player.connected = false;
        }

        if (this.state.phase === "waiting") {
            this.state.players.delete(client.sessionId);
            if (this.claimedSlots() < 2 && this.locked) await this.unlock();
            this.state.notice = "Waiting for partner to arrive at the park...";
            this.refreshClockGate();
            return;
        }

        if (this.state.phase === "playing") {
            player.connected = false;
            this.abort("Your partner left the park — return to lobby or start a new room");
            return;
        }

        player.connected = false;
        this.refreshClockGate();
    }

    onDispose() {
        console.log(`[street] park ${this.state.roomCode || this.roomId} closed`);
    }

    private playAgain(client: Client) {
        if (!this.state.players.get(client.sessionId)) return;
        if (this.state.phase !== "success" && this.state.phase !== "fail") return;
        if (!this.bothConnected()) {
            this.state.notice = "Play Again needs both Mia and Sam in the park.";
            return;
        }

        this.resetEconomy();
        while (this.state.chat.length > 0) this.state.chat.shift();
        this.state.players.forEach((player) => {
            const role = player.role === "finance" ? "finance" : "builder";
            player.x = SPAWN[role].x;
            player.y = SPAWN[role].y;
            player.facing = role === "builder" ? "right" : "left";
            player.ready = true;
            player.connected = true;
        });
        this.state.phase = "playing";
        this.state.clockPaused = false;
        this.state.notice = "New round. Mia builds the cart. Sam watches the money.";
        void this.setMetadata({ roomCode: this.state.roomCode, phase: "playing" });
    }

    private tryStart() {
        if (this.state.phase !== "waiting") return;
        if (!this.bothConnected() || !this.bothReady()) return;
        this.state.phase = "playing";
        this.state.timeLeft = ROUND_SECONDS;
        this.state.clockPaused = false;
        this.state.notice = "Mia builds the cart. Sam watches the money. Walk close to see each other, or use chat.";
        void this.setMetadata({ roomCode: this.state.roomCode, phase: "playing" });
    }

    private abort(reason: string) {
        if (this.state.phase !== "playing" && this.state.phase !== "waiting") return;
        this.state.phase = "aborted";
        this.state.clockPaused = true;
        this.state.pendingItem = "";
        this.state.pendingCost = 0;
        this.state.failReason = reason;
        this.state.notice = reason;
        void this.lock();
        void this.setMetadata({ roomCode: this.state.roomCode, phase: "aborted" });
    }

    private resetEconomy() {
        this.state.cash = START_CASH;
        this.state.timeLeft = ROUND_SECONDS;
        this.state.priceWheels = PRICE_WHEELS;
        this.state.priceCooler = PRICE_COOLER;
        this.state.priceStickers = PRICE_STICKERS;
        this.state.ingredientPrice = PRICE_INGREDIENTS;
        this.state.salePrice = SALE_PRICE;
        this.state.wood = false;
        this.state.wheels = false;
        this.state.cooler = false;
        this.state.ingredients = false;
        this.state.cartBuilt = false;
        this.state.rivalIntel = false;
        this.state.stickers = false;
        this.state.pendingItem = "";
        this.state.pendingCost = 0;
        this.state.failReason = "";
        this.state.notice = "";
    }

    private refreshClockGate() {
        const live = this.state.phase === "playing" && this.bothConnected();
        this.state.clockPaused = !live;
    }

    private roundOpen(): boolean {
        return this.state.phase === "playing" && !this.state.clockPaused;
    }

    private openRole(): Role | null {
        let builder = false;
        let finance = false;
        this.state.players.forEach((player) => {
            if (player.role === "builder") builder = true;
            if (player.role === "finance") finance = true;
        });
        if (!builder) return "builder";
        if (!finance) return "finance";
        return null;
    }

    private claimedSlots(): number {
        let count = 0;
        this.state.players.forEach(() => {
            count += 1;
        });
        return count;
    }

    private bothConnected(): boolean {
        let mia = false;
        let sam = false;
        this.state.players.forEach((player) => {
            if (player.slot === "mia" && player.connected) mia = true;
            if (player.slot === "sam" && player.connected) sam = true;
        });
        return mia && sam;
    }

    private bothReady(): boolean {
        let mia = false;
        let sam = false;
        this.state.players.forEach((player) => {
            if (player.slot === "mia" && player.ready) mia = true;
            if (player.slot === "sam" && player.ready) sam = true;
        });
        return mia && sam;
    }

    private tick() {
        if (!this.roundOpen()) return;
        this.state.timeLeft = Math.max(0, this.state.timeLeft - 1);
        if (this.state.timeLeft === 60) {
            this.state.notice = "One minute left. Finish the parts you still need.";
        } else if (this.state.timeLeft === 30) {
            this.state.notice = "Thirty seconds left. Head to the build spot if you have every part.";
        }
        if (this.state.timeLeft <= 0) this.timeUp();
    }

    private interact(client: Client, target: string) {
        if (!this.roundOpen()) return;
        const player = this.state.players.get(client.sessionId);
        if (!player || !player.connected || !isSpotId(target)) return;

        if (this.state.pendingItem) {
            client.send("toast", { text: "Finish the money choice first. Sam can press Yes or No." });
            return;
        }

        const spot = SPOTS[target];
        const distance = Math.hypot(player.x - spot.x, player.y - spot.y);
        if (distance > REACH) {
            client.send("toast", { text: "Step a little closer." });
            return;
        }

        if (player.role !== spot.role) {
            client.send("toast", {
                text: spot.role === "builder"
                    ? "That is Mia's job. Ask her in chat."
                    : "Sam handles the money. Ask in chat.",
            });
            return;
        }

        if (this.already(target)) {
            client.send("toast", { text: "You already took care of that." });
            return;
        }

        if (target === "wood") {
            this.state.wood = true;
            this.state.notice = "Mia found free wood. Free finds leave more money for things you must buy.";
            return;
        }

        if (target === "rival") {
            const before = this.state.ingredientPrice;
            this.state.rivalIntel = true;
            this.state.ingredientPrice = this.state.salePrice;
            this.state.notice = `Sam compared prices. Ingredients are now $${this.state.salePrice}, not $${before}.`;
            return;
        }

        if (target === "pad") {
            const missing = this.missingNames();
            if (missing.length) {
                client.send("toast", { text: `Still need: ${missing.join(", ")}.` });
                return;
            }
            this.state.cartBuilt = true;
            this.finish("success", `The cart is ready! $${this.state.cash} is still in the jar. Comparing prices made the ingredients affordable.`);
            return;
        }

        const cost = this.costOf(target);
        if (this.state.cash < cost) {
            const hint = !this.state.rivalIntel && target === "ingredients"
                ? " Ask Sam to compare prices at the rival stand."
                : "";
            client.send("toast", { text: `That costs $${cost}, and the jar has $${this.state.cash}.${hint}` });
            this.checkMoney();
            return;
        }

        this.state.pendingItem = target;
        this.state.pendingCost = cost;
        this.state.notice = this.pendingCopy(target, cost);
    }

    private decide(client: Client, yes: boolean) {
        if (!this.roundOpen()) return;
        const player = this.state.players.get(client.sessionId);
        if (!player || player.role !== "finance") {
            client.send("toast", { text: "Only Sam can say yes or no to spending." });
            return;
        }
        if (!this.state.pendingItem) return;

        const item = this.state.pendingItem;
        const cost = this.state.pendingCost;
        this.state.pendingItem = "";
        this.state.pendingCost = 0;

        if (!yes) {
            this.state.notice = "Sam said no. The money stays in the jar.";
            return;
        }

        if (this.state.cash < cost) {
            client.send("toast", { text: "The jar does not have enough for that anymore." });
            this.checkMoney();
            return;
        }

        this.state.cash -= cost;
        this.grant(item, cost);
        this.checkMoney();
    }

    private grant(item: string, cost: number) {
        if (item === "wheels") this.state.wheels = true;
        if (item === "cooler") this.state.cooler = true;
        if (item === "ingredients") this.state.ingredients = true;
        if (item === "stickers") this.state.stickers = true;

        if (item === "stickers") {
            this.state.notice = `Sam spent $${cost} on stickers. The cart does not need them.`;
            return;
        }
        this.state.notice = `Sam spent $${cost} on ${item}. The jar has $${this.state.cash} left.`;
    }

    private chat(client: Client, raw: string) {
        const player = this.state.players.get(client.sessionId);
        if (!player) return;
        const now = Date.now();
        if (now - (this.lastChat.get(client.sessionId) ?? 0) < 400) return;
        const text = raw.replace(/\s+/g, " ").trim().slice(0, 80);
        if (!text) return;
        this.lastChat.set(client.sessionId, now);

        const line = new ChatLine();
        line.from = player.name;
        line.text = text;
        this.state.chat.push(line);
        while (this.state.chat.length > 6) this.state.chat.shift();
    }

    private pendingCopy(item: string, cost: number): string {
        if (item === "stickers") {
            return `Stickers cost $${cost} and the cart does not need them. Buying them can leave you short.`;
        }
        const label = item === "ingredients" ? "ingredients" : item;
        return `Mia wants ${label} for $${cost}. Sam, choose yes or no.`;
    }

    private costOf(item: SpotId): number {
        if (item === "wheels") return this.state.priceWheels;
        if (item === "cooler") return this.state.priceCooler;
        if (item === "ingredients") return this.state.ingredientPrice;
        if (item === "stickers") return this.state.priceStickers;
        return 0;
    }

    private already(item: SpotId): boolean {
        if (item === "wood") return this.state.wood;
        if (item === "wheels") return this.state.wheels;
        if (item === "cooler") return this.state.cooler;
        if (item === "ingredients") return this.state.ingredients;
        if (item === "rival") return this.state.rivalIntel;
        if (item === "stickers") return this.state.stickers;
        if (item === "pad") return this.state.cartBuilt;
        return false;
    }

    // Cheapest legal way to finish. Ingredients can still drop to the sale
    // price if Sam has not visited the rival stand yet.
    private minCost(): number {
        let total = 0;
        if (!this.state.wheels) total += this.state.priceWheels;
        if (!this.state.cooler) total += this.state.priceCooler;
        if (!this.state.ingredients) {
            total += this.state.rivalIntel ? this.state.ingredientPrice : this.state.salePrice;
        }
        return total;
    }

    private missingNames(): string[] {
        const names: string[] = [];
        if (!this.state.wood) names.push("wood");
        if (!this.state.wheels) names.push("wheels");
        if (!this.state.cooler) names.push("cooler");
        if (!this.state.ingredients) names.push("ingredients");
        return names;
    }

    private checkMoney() {
        if (this.state.phase !== "playing") return;
        const need = this.minCost();
        if (need <= 0) return;
        if (this.state.cash <= 0) {
            this.finish("fail", "The money jar is empty, and the cart still needs parts. A plan has to leave enough for what you need.");
            return;
        }
        if (this.state.cash < need) {
            const extra = this.state.stickers
                ? " Stickers used money the cart needed."
                : "";
            this.finish("fail", `Only $${this.state.cash} is left, but the parts still need $${need}.${extra}`);
        }
    }

    private timeUp() {
        const missing = this.missingNames();
        if (!this.state.cartBuilt && missing.length === 0) {
            this.finish("fail", "Time's up before the cart was built. You had the parts. Building was the last step.");
            return;
        }
        if (missing.length) {
            this.finish("fail", `Time's up, and the cart is missing ${missing.join(", ")}.`);
            return;
        }
        this.finish("fail", "Time's up.");
    }

    private finish(phase: "success" | "fail", reason: string) {
        if (this.state.phase !== "playing") return;
        this.state.phase = phase;
        this.state.clockPaused = true;
        this.state.pendingItem = "";
        this.state.pendingCost = 0;
        if (phase === "fail") this.state.failReason = reason;
        else this.state.notice = reason;
        // Keep the park locked so a third tab cannot take a finished seat.
        // Play Again reuses this same room and park code.
        void this.lock();
        void this.setMetadata({ roomCode: this.state.roomCode, phase });
    }
}
