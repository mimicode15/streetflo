import { Scene } from "phaser";
import { isMuted, setMuted, sfx, unlockAudio } from "../game/audio";
import { fadeTo } from "../game/flow";
import { CREAM, FONT, INK } from "../game/theme";

// Title screen over the neighborhood painting. Roles are assigned when the
// two windows join: the first kid is Mia, the second is Sam. That keeps the
// shared room rules the same as the server tests.
export class LobbyScene extends Scene {
    private help!: Phaser.GameObjects.Container;
    private muteLabel!: Phaser.GameObjects.Text;

    constructor() {
        super("Lobby");
    }

    create() {
        this.cameras.main.fadeIn(280, 42, 32, 22);
        this.cameras.main.setBackgroundColor("#5c8d5a");

        const bg = this.add.image(480, 270, "backdrop").setDisplaySize(1100, 620);
        this.tweens.add({
            targets: bg,
            x: 430,
            duration: 14000,
            yoyo: true,
            repeat: -1,
            ease: "Sine.easeInOut",
        });

        this.add.rectangle(480, 270, 960, 540, 0x2b2118, 0.28);

        this.add.text(480, 92, "StreetFlo", {
            fontFamily: FONT,
            fontSize: "72px",
            color: "#fff6d8",
            stroke: "#2b2118",
            strokeThickness: 10,
        }).setOrigin(0.5);

        this.add.text(480, 158, "Build the cart. Watch the money.", {
            fontFamily: FONT,
            fontSize: "24px",
            color: CREAM,
            stroke: "#2b2118",
            strokeThickness: 5,
        }).setOrigin(0.5);

        const start = this.button(480, 250, "Start Game", "#245c32");
        this.tweens.add({
            targets: start,
            scale: 1.06,
            duration: 700,
            yoyo: true,
            repeat: -1,
            ease: "Sine.easeInOut",
        });
        start.on("pointerdown", () => {
            unlockAudio();
            sfx.click();
            fadeTo(this, "Intro");
        });

        const how = this.button(480, 320, "How to Play", "#6b4634");
        how.on("pointerdown", () => {
            unlockAudio();
            sfx.click();
            this.help.setVisible(true);
        });

        this.muteLabel = this.button(480, 390, isMuted() ? "Sound: Off" : "Sound: On", "#1d4a4a");
        this.muteLabel.on("pointerdown", () => {
            unlockAudio();
            setMuted(!isMuted());
            this.muteLabel.setText(isMuted() ? "Sound: Off" : "Sound: On");
            sfx.click();
        });

        this.add.text(480, 470, "Open two windows. The first kid is Mia, the builder.\nThe second kid is Sam, who watches the money.", {
            fontFamily: FONT,
            fontSize: "18px",
            color: CREAM,
            align: "center",
            stroke: "#2b2118",
            strokeThickness: 4,
        }).setOrigin(0.5);

        this.help = this.makeHelp();
        this.help.setVisible(false);

        this.input.keyboard?.on("keydown-ENTER", () => {
            if (this.help.visible) return;
            unlockAudio();
            sfx.click();
            fadeTo(this, "Intro");
        });
    }

    private button(x: number, y: number, text: string, color: string) {
        return this.add.text(x, y, text, {
            fontFamily: FONT,
            fontSize: "26px",
            color: "#fffaf0",
            backgroundColor: color,
            padding: { x: 22, y: 8 },
        }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    }

    private makeHelp() {
        const shade = this.add.rectangle(480, 270, 960, 540, 0x1b140f, 0.55).setInteractive();
        const card = this.add.rectangle(480, 270, 640, 340, 0xfff6d8).setStrokeStyle(4, 0x2b2118);
        const body = this.add.text(480, 250, [
            "Walk with arrows or W A S D.",
            "Press E or Space to use a spot.",
            "Mia collects parts. Sam says yes or no to spending.",
            "Compare rival prices before buying ingredients.",
            "You only see your partner when you stand close.",
            "Enter chats. P or Esc pauses your screen.",
            "The park clock keeps going, because your partner is still playing.",
        ].join("\n"), {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
            align: "center",
            lineSpacing: 8,
        }).setOrigin(0.5);
        const close = this.button(480, 400, "Close", "#245c32");
        close.on("pointerdown", () => {
            sfx.click();
            this.help.setVisible(false);
        });
        shade.on("pointerdown", () => this.help.setVisible(false));
        return this.add.container(0, 0, [shade, card, body, close]);
    }
}
