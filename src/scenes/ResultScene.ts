import { Scene } from "phaser";
import { sfx } from "../game/audio";
import { fadeTo } from "../game/flow";
import { FONT, INK } from "../game/theme";
import { getState, leaveStreet } from "../net/session";

const BEST_KEY = "streetflo-best-cash";

// Shown after the server ends the round. Stats come from room state, so both
// windows report the same jar, spend, and rival check.
export class ResultScene extends Scene {
    private leaving = false;

    constructor() {
        super("Result");
    }

    create() {
        this.leaving = false;
        this.cameras.main.fadeIn(280, 42, 32, 22);
        this.add.image(480, 270, "backdrop").setDisplaySize(960, 540);
        this.add.rectangle(480, 270, 960, 540, 0x1b140f, 0.45);

        const state = getState();
        const won = state?.phase === "success";
        if (won) sfx.win();
        else sfx.lose();

        const cash = state?.cash ?? 0;
        const spent = Math.max(0, 24 - cash);
        const best = Math.max(cash, Number(localStorage.getItem(BEST_KEY) || "0"));
        if (won) localStorage.setItem(BEST_KEY, String(best));

        const stars = !won ? 0 : state?.rivalIntel && cash >= 6 ? 3 : cash > 0 ? 2 : 1;
        const title = won ? "You did it!" : "Not this time";
        const body = won
            ? (state?.notice || "The cart is ready.")
            : (state?.failReason || "The cart was not finished.");

        this.add.rectangle(480, 280, 680, 400, 0xfff6d8).setStrokeStyle(4, 0x2b2118);
        this.add.text(480, 110, title, {
            fontFamily: FONT,
            fontSize: "42px",
            color: INK,
        }).setOrigin(0.5);

        this.add.text(480, 168, body, {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
            align: "center",
            wordWrap: { width: 600 },
        }).setOrigin(0.5, 0);

        const lines = [
            `Starting cash   $24`,
            `Total spent     $${spent}`,
            `Cash left       $${cash}`,
            `Rival prices    ${state?.rivalIntel ? "checked" : "not checked"}`,
            `Time left       ${formatTime(state?.timeLeft ?? 0)}`,
            won ? `Best cash left  $${best}` : "Try the price check next time.",
            won ? `Stars  ${"*".repeat(stars)}${"-".repeat(3 - stars)}` : "",
        ].filter(Boolean);

        this.add.text(480, 250, lines.join("\n"), {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
            align: "center",
            lineSpacing: 6,
        }).setOrigin(0.5, 0);

        const again = this.button(360, 470, "Play Again", "#245c32");
        const menu = this.button(600, 470, "Main Menu", "#6b4634");
        again.on("pointerdown", () => this.finish());
        menu.on("pointerdown", () => this.finish());
    }

    private button(x: number, y: number, text: string, color: string) {
        return this.add.text(x, y, text, {
            fontFamily: FONT,
            fontSize: "22px",
            color: "#fffaf0",
            backgroundColor: color,
            padding: { x: 16, y: 8 },
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    }

    private finish() {
        if (this.leaving) return;
        this.leaving = true;
        sfx.click();
        void leaveStreet();
        fadeTo(this, "Lobby");
    }
}

function formatTime(total: number): string {
    const seconds = Math.max(0, Math.ceil(total));
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return `${minutes}:${rest.toString().padStart(2, "0")}`;
}
