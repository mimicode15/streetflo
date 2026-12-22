import { Scene } from "phaser";
import { sfx } from "../game/audio";
import { debugEnabled } from "../game/debug";
import { SIGHT, zoneName } from "../game/level1";
import { CREAM, CREAM_DIM, CORAL, FONT, GOLD, INK, PIXEL_FONT } from "../game/theme";
import {
    findPlayers,
    getState,
    latestToast,
    leaveStreet,
    session,
    type NetPlayer,
    type NetState,
} from "../net/session";

const QUICK = [
    "Need the wheels!",
    "Checking rival prices",
    "Meet at the cart!",
    "Save cash for the cooler!",
];

// Screen-space HUD. It always shows the money jar, the shopping list, the
// partner, and chat — even when the partner sprite is hidden by distance.
export class UIScene extends Scene {
    private money!: Phaser.GameObjects.Text;
    private clockText!: Phaser.GameObjects.Text;
    private you!: Phaser.GameObjects.Text;
    private supplies!: Phaser.GameObjects.Text;
    private partnerName!: Phaser.GameObjects.Text;
    private partnerWhere!: Phaser.GameObjects.Text;
    private parkCode!: Phaser.GameObjects.Text;
    private portrait!: Phaser.GameObjects.Sprite;
    private chatLog!: Phaser.GameObjects.Text;
    private chatDraft!: Phaser.GameObjects.Text;
    private action!: Phaser.GameObjects.Text;
    private detail!: Phaser.GameObjects.Text;
    private yes!: Phaser.GameObjects.Text;
    private no!: Phaser.GameObjects.Text;
    private delta!: Phaser.GameObjects.Text;
    private waitBanner!: Phaser.GameObjects.Text;
    private debugBadge!: Phaser.GameObjects.Text;
    private pauseBits: Phaser.GameObjects.GameObject[] = [];
    private lastCash = -1;
    private leaving = false;

    constructor() {
        super("UI");
    }

    create() {
        this.cameras.main.setBackgroundColor("rgba(0,0,0,0)");
        this.leaving = false;
        this.lastCash = -1;

        // Short bars leave the middle of the park open, so kids can see spots
        // without the money jar or chat covering the path.
        this.panel(8, 6, 628, 86, 0x3a2a1c);
        this.panel(644, 6, 308, 86, 0x1d4a4a);

        this.money = this.label(20, 10, 24, GOLD);
        this.clockText = this.label(168, 14, 22, CREAM);
        this.you = this.label(20, 38, 15, CREAM);
        this.supplies = this.label(20, 58, 14, CREAM);
        this.supplies.setWordWrapWidth(600);

        this.portrait = this.add.sprite(668, 50, "sam-down").setScale(1.15);
        this.partnerName = this.label(692, 12, 16, CREAM);
        this.partnerWhere = this.label(692, 34, 14, CREAM_DIM);
        this.partnerWhere.setWordWrapWidth(244);
        this.parkCode = this.label(692, 64, 13, "#b7d8d4");

        this.delta = this.pixel(92, 16, 12, "#ffb4a2").setAlpha(0);
        this.waitBanner = this.add.text(480, 118, "", {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
            align: "center",
            backgroundColor: "#fff6d8",
            padding: { x: 14, y: 8 },
            wordWrap: { width: 620 },
        }).setOrigin(0.5, 0).setVisible(false);
        this.debugBadge = this.add.text(8, 96, "", {
            fontFamily: PIXEL_FONT,
            fontSize: "10px",
            color: "#fff6d8",
            backgroundColor: "#1b140f",
            padding: { x: 6, y: 4 },
        }).setVisible(debugEnabled());

        this.panel(8, 418, 500, 116, 0x3a2a1c);
        this.panel(516, 418, 436, 116, 0x243044);
        this.label(20, 422, 13, GOLD).setText("Chat");
        this.label(528, 422, 13, GOLD).setText("What to do");

        this.chatLog = this.label(20, 440, 13, CREAM);
        this.chatLog.setWordWrapWidth(476);
        this.chatDraft = this.label(20, 462, 13, GOLD);

        QUICK.forEach((line, index) => {
            const button = this.add.text(20 + (index % 2) * 240, index < 2 ? 486 : 508, line, {
                fontFamily: FONT,
                fontSize: "12px",
                color: INK,
                backgroundColor: "#ffe08a",
                padding: { x: 6, y: 1 },
            }).setInteractive({ useHandCursor: true });
            button.on("pointerdown", () => {
                sfx.click();
                session.room?.send("chat", { text: line });
            });
        });

        this.action = this.label(528, 442, 14, CREAM);
        this.action.setWordWrapWidth(408);
        this.detail = this.label(528, 492, 13, CREAM_DIM);
        this.detail.setWordWrapWidth(408);

        this.yes = this.button(700, 508, "Yes, buy it", "#245c32");
        this.no = this.button(848, 508, "No, save it", "#8a4630");
        this.yes.on("pointerdown", () => {
            sfx.click();
            session.room?.send("decide", { yes: true });
        });
        this.no.on("pointerdown", () => {
            sfx.click();
            session.room?.send("decide", { yes: false });
        });

        const pause = this.button(910, 108, "Pause", "#6b4634");
        pause.on("pointerdown", () => {
            sfx.click();
            session.paused = !session.paused;
        });

        this.buildPause();
    }

    update() {
        const state = getState();
        if (!state) {
            this.showPause(false);
            return;
        }

        const { me, partner } = findPlayers(state);
        this.paintHud(state, me, partner);
        this.showPause(session.paused && state.phase === "playing");
    }

    private paintHud(state: NetState, me: NetPlayer | undefined, partner: NetPlayer | undefined) {
        setLine(this.money, `$${state.cash}`);
        this.money.setColor(state.cash < 10 ? "#ffb4a2" : GOLD);
        if (this.lastCash >= 0 && state.cash !== this.lastCash) {
            const diff = state.cash - this.lastCash;
            this.delta.setText(diff > 0 ? `+$${diff}` : `-$${Math.abs(diff)}`);
            this.delta.setAlpha(1);
            this.delta.setY(40);
            this.tweens.add({ targets: this.delta, y: 24, alpha: 0, duration: 700 });
        }
        this.lastCash = state.cash;

        const time = formatTime(state.timeLeft);
        setLine(this.clockText, state.clockPaused ? `${time}  paused` : time);
        this.clockText.setColor(state.timeLeft <= 30 ? CORAL : CREAM);

        const role = session.role === "finance" ? "Sam, finance" : "Mia, builder";
        setLine(this.you, `You are ${role}`);
        setLine(this.supplies, `Wood ${mark(state.wood)}   Wheels ${mark(state.wheels)}   Cooler ${mark(state.cooler)}   Food ${mark(state.ingredients)}   Cart ${state.cartBuilt ? "ready" : "open"}   Prices ${state.rivalIntel ? "checked" : "open"}`);

        if (partner && me) {
            const dx = partner.x - me.x;
            const dy = partner.y - me.y;
            const distance = Math.hypot(dx, dy);
            const job = partner.role === "builder" ? "Builder" : "Finance";
            setLine(this.partnerName, `${partner.name}, ${job}${partner.connected ? "" : " · away"}`);
            if (!partner.connected) {
                setLine(this.partnerWhere, `${partner.name} disconnected — waiting to reconnect...`);
            } else {
                const zone = zoneName(partner.x, partner.y);
                if (distance <= SIGHT) {
                    setLine(this.partnerWhere, `Nearby in ${zone}`);
                } else {
                    const horizontal = Math.abs(dx) >= Math.abs(dy);
                    const way = horizontal ? (dx > 0 ? "east" : "west") : (dy > 0 ? "south" : "north");
                    setLine(this.partnerWhere, `${zone}, far to the ${way}`);
                }
            }
            const texture = `${partner.role === "builder" ? "mia" : "sam"}-down`;
            if (this.portrait.texture.key !== texture) this.portrait.setTexture(texture);
            this.portrait.setVisible(true);
            this.portrait.setAlpha(partner.connected ? 1 : 0.4);
        } else {
            setLine(this.partnerName, "Partner");
            setLine(this.partnerWhere, "Waiting for partner to arrive at the park...");
            this.portrait.setVisible(false);
        }
        setLine(this.parkCode, `Park code  ${state.roomCode || session.roomCode}`);

        const waiting = state.phase === "playing" && (state.clockPaused || !partner?.connected);
        if (waiting) {
            const code = state.roomCode || session.roomCode;
            const miaOn = slotConnected(state, "mia");
            const samOn = slotConnected(state, "sam");
            const line = partner && !partner.connected
                ? `${partner.name} disconnected — waiting to reconnect...`
                : "Waiting for partner to arrive at the park...";
            setLine(this.waitBanner, `Park ${code}   Mia ${miaOn ? "here" : "away"}   Sam ${samOn ? "here" : "away"}\n${line}`);
            this.waitBanner.setVisible(true);
        } else {
            this.waitBanner.setVisible(false);
        }

        if (debugEnabled()) {
            const slot = (session.role === "finance" ? "SAM" : "MIA");
            setLine(this.debugBadge, `PING: ${session.pingMs}ms | ROOM: ${state.roomCode || session.roomCode} | SLOT: ${slot}`);
            this.debugBadge.setVisible(true);
        }

        const lines: string[] = [];
        for (let i = 0; i < state.chat.length; i++) {
            const line = state.chat[i];
            if (line?.text) lines.push(`${line.from}: ${line.text}`);
        }
        setLine(this.chatLog, lines.length ? lines.slice(-2).join("\n") : "Say hi when you are ready.");
        setLine(this.chatDraft, session.chatting ? `> ${session.chatDraft}` : "Press Enter to chat");

        const toast = latestToast();
        const choosing = state.phase === "playing" && state.pendingItem !== "";
        if (choosing) {
            setLine(this.action, state.notice);
            setLine(this.detail, session.role === "finance" ? "" : "Waiting for Sam to choose.");
        } else if (toast) {
            setLine(this.action, toast);
            setLine(this.detail, session.hint && session.hint !== toast ? session.hint : state.notice);
        } else if (session.hint) {
            setLine(this.action, session.hint);
            setLine(this.detail, state.notice);
        } else {
            setLine(this.action, state.notice || "Explore the park.");
            setLine(this.detail, "");
        }

        const showChoice = choosing && session.role === "finance" && !session.paused;
        this.setButton(this.yes, showChoice);
        this.setButton(this.no, showChoice);
    }

    private buildPause() {
        const shade = this.add.rectangle(480, 270, 960, 540, 0x1b140f, 0.55);
        const card = this.add.rectangle(480, 270, 420, 300, 0xfff6d8).setStrokeStyle(4, 0x2b2118);
        const title = this.add.text(480, 158, "Paused", {
            fontFamily: FONT,
            fontSize: "36px",
            color: INK,
        }).setOrigin(0.5);
        const note = this.add.text(480, 204, "Your partner can still walk.\nThe park clock keeps going.", {
            fontFamily: FONT,
            fontSize: "16px",
            color: INK,
            align: "center",
        }).setOrigin(0.5);
        const resume = this.button(480, 258, "Resume", "#245c32");
        const restart = this.button(480, 308, "Restart", "#6b4634");
        const quit = this.button(480, 358, "Quit to Menu", "#8a4630");
        resume.on("pointerdown", () => {
            sfx.click();
            session.paused = false;
        });
        restart.on("pointerdown", () => this.restart());
        quit.on("pointerdown", () => this.quit());
        this.pauseBits = [shade, card, title, note, resume, restart, quit];
        this.showPause(false);
    }

    private showPause(on: boolean) {
        for (const bit of this.pauseBits) {
            (bit as Phaser.GameObjects.Text).setVisible(on);
        }
        const resume = this.pauseBits[4] as Phaser.GameObjects.Text;
        const restart = this.pauseBits[5] as Phaser.GameObjects.Text;
        const quit = this.pauseBits[6] as Phaser.GameObjects.Text;
        if (on) {
            resume.setInteractive({ useHandCursor: true });
            restart.setInteractive({ useHandCursor: true });
            quit.setInteractive({ useHandCursor: true });
        } else {
            resume.disableInteractive();
            restart.disableInteractive();
            quit.disableInteractive();
        }
    }

    private restart() {
        if (this.leaving) return;
        this.leaving = true;
        session.paused = false;
        void leaveStreet();
        this.scene.stop("Game");
        this.scene.start("Lobby");
    }

    private quit() {
        if (this.leaving) return;
        this.leaving = true;
        session.paused = false;
        void leaveStreet();
        this.scene.stop("Game");
        this.scene.start("Lobby");
    }

    private panel(x: number, y: number, w: number, h: number, color: number) {
        const g = this.add.graphics();
        g.fillStyle(color, 1);
        g.fillRoundedRect(x, y, w, h, 12);
        g.lineStyle(3, 0xfff6d8, 0.35);
        g.strokeRoundedRect(x, y, w, h, 12);
        return g;
    }

    private label(x: number, y: number, size: number, color: string) {
        return this.add.text(x, y, "", {
            fontFamily: FONT,
            fontSize: `${size}px`,
            color,
            stroke: "#1b140f",
            strokeThickness: 3,
        });
    }

    private pixel(x: number, y: number, size: number, color: string) {
        return this.add.text(x, y, "", {
            fontFamily: PIXEL_FONT,
            fontSize: `${size}px`,
            color,
        });
    }

    private button(x: number, y: number, text: string, color: string) {
        return this.add.text(x, y, text, {
            fontFamily: FONT,
            fontSize: "16px",
            color: "#fffaf0",
            backgroundColor: color,
            padding: { x: 10, y: 5 },
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    }

    private setButton(button: Phaser.GameObjects.Text, on: boolean) {
        button.setVisible(on);
        if (on) {
            if (!button.input) button.setInteractive({ useHandCursor: true });
        } else {
            button.disableInteractive();
        }
    }
}

function setLine(text: Phaser.GameObjects.Text, value: string) {
    if (text.text !== value) text.setText(value);
}

function mark(got: boolean): string {
    return got ? "got" : "need";
}

function formatTime(total: number): string {
    const seconds = Math.max(0, Math.ceil(total));
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return `${minutes}:${rest.toString().padStart(2, "0")}`;
}

function slotConnected(state: NetState, slot: string): boolean {
    let found = false;
    state.players.forEach((player) => {
        if (player.slot === slot && player.connected) found = true;
    });
    return found;
}
