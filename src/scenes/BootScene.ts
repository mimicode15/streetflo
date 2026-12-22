import { Scene } from "phaser";
import { FONT, INK } from "../game/theme";
import { getState, sceneForPhase, tryRestoreSession } from "../net/session";

const IMAGES = [
    "tileset",
    "tree",
    "backdrop",
    "shadow",
    "pollen",
    "mia-down", "mia-up", "mia-left", "mia-right",
    "sam-down", "sam-up", "sam-left", "sam-right",
    "icon-wood", "icon-wheels", "icon-cooler", "icon-ingredients",
    "icon-rival", "icon-stickers", "cart-blueprint", "cart-done",
    "npc-rival", "npc-rival2", "npc-shop",
];

// Loads the painted sprites, then waits for the kid-facing fonts so the
// first screen never flashes a fallback face.
export class BootScene extends Scene {
    constructor() {
        super("Boot");
    }

    preload() {
        this.cameras.main.setBackgroundColor("#5c8d5a");

        const label = this.add.text(480, 230, "StreetFlo", {
            fontFamily: FONT,
            fontSize: "42px",
            color: "#fff6d8",
            stroke: "#2b2118",
            strokeThickness: 6,
        }).setOrigin(0.5);

        const track = this.add.rectangle(480, 300, 360, 22, 0xfff6d8).setStrokeStyle(3, 0x2b2118);
        const fill = this.add.rectangle(306, 300, 8, 12, 0xe0a23a).setOrigin(0, 0.5);
        const status = this.add.text(480, 332, "Packing the cart…", {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
        }).setOrigin(0.5);

        this.load.on("progress", (value: number) => {
            fill.width = Math.max(8, 348 * value);
            status.setText(value < 1 ? "Packing the cart…" : "Ready");
        });

        for (const key of IMAGES) {
            this.load.image(key, `assets/${key}.png`);
        }

        // Keep the title on screen while the bar fills.
        label.setDepth(1);
        track.setDepth(1);
    }

    create() {
        const go = async () => {
            const restored = await tryRestoreSession();
            if (restored) {
                const phase = getState()?.phase ?? "waiting";
                this.scene.start(sceneForPhase(phase));
                return;
            }
            this.scene.start("Lobby");
        };
        const fonts = document.fonts;
        if (!fonts) {
            void go();
            return;
        }
        const ready = Promise.all([
            fonts.load("700 32px Fredoka"),
            fonts.load("12px 'Press Start 2P'"),
        ]);
        const timeout = new Promise((resolve) => window.setTimeout(resolve, 2500));
        Promise.race([ready, timeout]).then(() => go()).catch(() => go());
    }
}
