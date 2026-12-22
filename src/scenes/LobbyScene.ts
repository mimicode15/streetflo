import { Scene } from "phaser";
import { isMuted, setMuted, sfx, unlockAudio } from "../game/audio";
import { fadeTo } from "../game/flow";
import { CREAM, FONT, INK } from "../game/theme";
import { createStreet, joinStreetByCode, normalizeParkCode, session } from "../net/session";

// Title screen over the neighborhood painting. Create makes a new park and
// seats the first kid as Mia. Join uses the 4-letter park code and seats Sam.
export class LobbyScene extends Scene {
    private help!: Phaser.GameObjects.Container;
    private muteLabel!: Phaser.GameObjects.Text;
    private menuButtons: Phaser.GameObjects.Text[] = [];
    private status!: Phaser.GameObjects.Text;
    private codeLabel!: Phaser.GameObjects.Text;
    private copyButton!: Phaser.GameObjects.Text;
    private continueButton!: Phaser.GameObjects.Text;
    private busy = false;
    private created = false;

    constructor() {
        super("Lobby");
    }

    create() {
        this.busy = false;
        this.created = false;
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

        this.add.text(480, 72, "StreetFlo", {
            fontFamily: FONT,
            fontSize: "64px",
            color: "#fff6d8",
            stroke: "#2b2118",
            strokeThickness: 10,
        }).setOrigin(0.5);

        this.add.text(480, 128, "Build the cart. Watch the money.", {
            fontFamily: FONT,
            fontSize: "22px",
            color: CREAM,
            stroke: "#2b2118",
            strokeThickness: 5,
        }).setOrigin(0.5);

        const create = this.button(480, 196, "Create Park Room", "#245c32");
        create.on("pointerdown", () => {
            unlockAudio();
            sfx.click();
            void this.createPark();
        });

        const join = this.button(480, 256, "Join with Park Code", "#1d4a4a");
        join.on("pointerdown", () => {
            unlockAudio();
            sfx.click();
            this.showJoinForm(true);
        });

        const how = this.button(480, 316, "How to Play", "#6b4634");
        how.on("pointerdown", () => {
            unlockAudio();
            sfx.click();
            this.help.setVisible(true);
        });

        this.muteLabel = this.button(480, 376, isMuted() ? "Sound: Off" : "Sound: On", "#1d4a4a");
        this.muteLabel.on("pointerdown", () => {
            unlockAudio();
            setMuted(!isMuted());
            this.muteLabel.setText(isMuted() ? "Sound: Off" : "Sound: On");
            sfx.click();
        });
        this.menuButtons = [create, join, how, this.muteLabel];

        this.status = this.add.text(480, 430, "One kid creates a park. The other kid types the 4-letter code.", {
            fontFamily: FONT,
            fontSize: "18px",
            color: CREAM,
            align: "center",
            stroke: "#2b2118",
            strokeThickness: 4,
            wordWrap: { width: 760 },
        }).setOrigin(0.5);

        this.codeLabel = this.add.text(480, 210, "", {
            fontFamily: FONT,
            fontSize: "64px",
            color: "#fff6d8",
            stroke: "#2b2118",
            strokeThickness: 10,
        }).setOrigin(0.5).setVisible(false);

        this.copyButton = this.button(480, 290, "Copy Code", "#1d4a4a").setVisible(false);
        this.copyButton.disableInteractive();
        this.copyButton.on("pointerdown", () => {
            sfx.click();
            void this.copyCode();
        });

        this.continueButton = this.button(480, 350, "Go to the park", "#245c32").setVisible(false);
        this.continueButton.disableInteractive();
        this.continueButton.on("pointerdown", () => {
            sfx.click();
            fadeTo(this, "Intro");
        });

        this.help = this.makeHelp();
        this.help.setVisible(false);

        this.wireJoinForm();
        this.events.once("shutdown", () => this.showJoinForm(false));
    }

    private async createPark() {
        if (this.busy || this.created) return;
        this.busy = true;
        this.status.setText("Opening a new park…");
        try {
            await createStreet();
            this.created = true;
            this.showCreatedPark();
        } catch (error) {
            this.busy = false;
            const detail = error instanceof Error ? error.message : "";
            this.status.setText(detail
                ? `Can't open a park right now.\n(${detail})`
                : "Can't open a park right now. In the server folder, run npm start.");
        }
    }

    private showCreatedPark() {
        const code = session.roomCode || "----";
        this.codeLabel.setText(code).setVisible(true);
        this.copyButton.setVisible(true).setInteractive({ useHandCursor: true });
        this.continueButton.setVisible(true).setInteractive({ useHandCursor: true });
        this.status.setText("You are Mia, the builder. Share this park code with Sam.\nWaiting for partner to arrive at the park...");
        for (const button of this.menuButtons) {
            button.setVisible(false);
            button.disableInteractive();
        }
    }

    private async copyCode() {
        const code = session.roomCode;
        if (!code) return;
        try {
            await navigator.clipboard.writeText(code);
            this.status.setText(`Copied ${code}. Sam can type that code in the other window.`);
        } catch {
            this.status.setText(`Park code ${code}. Copy it from the big letters.`);
        }
    }

    private wireJoinForm() {
        const form = document.getElementById("join-panel");
        const input = document.getElementById("park-code") as HTMLInputElement | null;
        const submit = document.getElementById("join-park");
        const cancel = document.getElementById("join-cancel");
        const error = document.getElementById("join-error");
        if (!form || !input || !submit || !cancel || !error) return;

        input.oninput = () => {
            input.value = normalizeParkCode(input.value);
            error.textContent = "";
        };
        submit.onclick = () => {
            void this.joinPark(input.value, error);
        };
        cancel.onclick = () => this.showJoinForm(false);
        input.onkeydown = (event) => {
            if (event.key === "Enter") void this.joinPark(input.value, error);
            if (event.key === "Escape") this.showJoinForm(false);
        };
    }

    private showJoinForm(on: boolean) {
        const form = document.getElementById("join-panel");
        const input = document.getElementById("park-code") as HTMLInputElement | null;
        const error = document.getElementById("join-error");
        if (!form || !input || !error) return;
        form.hidden = !on;
        error.textContent = "";
        if (on) {
            input.value = "";
            input.focus();
        }
    }

    private async joinPark(raw: string, error: HTMLElement) {
        if (this.busy) return;
        this.busy = true;
        error.textContent = "Looking for that park…";
        try {
            await joinStreetByCode(raw);
            this.showJoinForm(false);
            fadeTo(this, "Intro");
        } catch (caught) {
            this.busy = false;
            error.textContent = caught instanceof Error ? caught.message : "Could not join that park.";
        }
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
        const card = this.add.rectangle(480, 270, 640, 360, 0xfff6d8).setStrokeStyle(4, 0x2b2118);
        const body = this.add.text(480, 250, [
            "Create a park, then share the 4-letter code.",
            "Walk with arrows or W A S D.",
            "Press E or Space to use a spot.",
            "Mia collects parts. Sam says yes or no to spending.",
            "Compare rival prices before buying ingredients.",
            "You only see your partner when you stand close.",
            "Enter chats. P or Esc pauses your screen.",
            "If a window refreshes, the park waits 30 seconds.",
        ].join("\n"), {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
            align: "center",
            lineSpacing: 8,
        }).setOrigin(0.5);
        const close = this.button(480, 410, "Close", "#245c32");
        close.on("pointerdown", () => {
            sfx.click();
            this.help.setVisible(false);
        });
        shade.on("pointerdown", () => this.help.setVisible(false));
        return this.add.container(0, 0, [shade, card, body, close]);
    }
}
