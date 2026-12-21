import { Scene } from "phaser";
import { sfx, unlockAudio } from "../game/audio";
import { fadeTo } from "../game/flow";
import { CORAL, FONT, INK, TEAL } from "../game/theme";
import { findPlayers, getState, joinStreet, session } from "../net/session";

const LINES: { who: "Mia" | "Sam"; text: string }[] = [
    { who: "Mia", text: "It is a hot day in the park. Let's sell ice cream together." },
    { who: "Sam", text: "Yes! We can share one cart. I will watch the money jar." },
    { who: "Mia", text: "I will build it. We need wood, wheels, a cooler, and ingredients." },
    { who: "Sam", text: "We only have $24. I should compare prices before we spend." },
];

// Short story, then both windows join the same room. The park starts only
// after the second kid is in, so nobody shops alone.
export class IntroScene extends Scene {
    private line = 0;
    private atEnd = false;
    private joining = false;
    private joined = false;
    private started = false;

    private speech!: Phaser.GameObjects.Text;
    private speaker!: Phaser.GameObjects.Text;
    private prompt!: Phaser.GameObjects.Text;
    private status!: Phaser.GameObjects.Text;
    private go!: Phaser.GameObjects.Text;
    private mia!: Phaser.GameObjects.Sprite;
    private sam!: Phaser.GameObjects.Sprite;

    constructor() {
        super("Intro");
    }

    create() {
        this.line = 0;
        this.atEnd = false;
        this.joining = false;
        this.joined = false;
        this.started = false;

        this.cameras.main.fadeIn(240, 42, 32, 22);
        this.cameras.main.setBackgroundColor("#8ecae6");
        this.add.image(480, 270, "backdrop").setDisplaySize(960, 540);
        this.add.rectangle(480, 270, 960, 540, 0x2b2118, 0.18);

        this.mia = this.add.sprite(250, 300, "mia-down").setScale(4);
        this.sam = this.add.sprite(710, 300, "sam-down").setScale(4);
        this.add.text(250, 390, "Mia", this.caption(CORAL)).setOrigin(0.5);
        this.add.text(710, 390, "Sam", this.caption(TEAL)).setOrigin(0.5);

        this.add.rectangle(480, 455, 860, 130, 0xfff6d8).setStrokeStyle(4, 0x2b2118);

        this.speaker = this.add.text(80, 404, "", {
            fontFamily: FONT,
            fontSize: "22px",
            color: CORAL,
        });
        this.speech = this.add.text(80, 434, "", {
            fontFamily: FONT,
            fontSize: "22px",
            color: INK,
            wordWrap: { width: 800 },
        });
        this.prompt = this.add.text(80, 492, "Click or press Space", {
            fontFamily: FONT,
            fontSize: "16px",
            color: "#7a6a58",
        });
        this.status = this.add.text(480, 56, "", {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
            align: "center",
            backgroundColor: "#fff6d8",
            padding: { x: 12, y: 6 },
            wordWrap: { width: 700 },
        }).setOrigin(0.5, 0).setVisible(false);

        this.go = this.add.text(780, 492, "Let's go", {
            fontFamily: FONT,
            fontSize: "22px",
            color: INK,
            backgroundColor: "#ffe08a",
            padding: { x: 16, y: 6 },
        }).setOrigin(0.5).setVisible(false);
        this.go.on("pointerdown", () => {
            unlockAudio();
            sfx.click();
            void this.join();
        });

        const skip = this.add.text(900, 24, "Skip", {
            fontFamily: FONT,
            fontSize: "18px",
            color: INK,
            backgroundColor: "#fff6d8",
            padding: { x: 10, y: 4 },
        }).setOrigin(1, 0).setInteractive({ useHandCursor: true });
        skip.on("pointerdown", () => this.finishDialogue());

        const zone = this.add.zone(480, 270, 960, 540).setOrigin(0.5).setInteractive();
        zone.setDepth(-1);
        zone.on("pointerdown", () => {
            if (!this.atEnd) this.advance();
            else void this.join();
        });

        const keyboard = this.input.keyboard;
        keyboard?.on("keydown", this.onKey);
        keyboard?.addCapture(["SPACE"]);
        this.events.once("shutdown", () => keyboard?.off("keydown", this.onKey));

        this.showLine();
    }

    update() {
        if (!this.joined || this.started) return;
        const state = getState();
        if (!state) return;

        const { me } = findPlayers(state);
        if (me?.role === "builder" || me?.role === "finance") session.role = me.role;

        this.prompt.setVisible(false);
        this.status.setVisible(true);
        if (state.phase === "playing") {
            this.started = true;
            this.time.delayedCall(0, () => {
                if (this.scene.isActive("Intro")) fadeTo(this, "Game");
            });
            return;
        }

        const who = session.role === "finance" ? "Sam, who watches the money" : "Mia, the builder";
        const code = session.room?.roomId ?? "";
        this.status.setText(`You are ${who}. Waiting for a partner.\nOpen a second window. Park code ${code}`);
        this.go.setVisible(false);
        this.go.disableInteractive();
    }

    private caption(color: string): Phaser.Types.GameObjects.Text.TextStyle {
        return { fontFamily: FONT, fontSize: "22px", color, stroke: "#2b2118", strokeThickness: 4 };
    }

    private readonly onKey = (event: KeyboardEvent) => {
        if (event.repeat) return;
        if (event.key !== " " && event.key !== "Enter") return;
        if (!this.atEnd) this.advance();
        else void this.join();
    };

    private showLine() {
        const current = LINES[this.line];
        const miaTalking = current.who === "Mia";
        this.speaker.setText(current.who);
        this.speaker.setColor(miaTalking ? CORAL : TEAL);
        this.speech.setText(current.text);
        this.mia.setAlpha(miaTalking ? 1 : 0.45);
        this.sam.setAlpha(miaTalking ? 0.45 : 1);
    }

    private advance() {
        if (this.atEnd) return;
        sfx.click();
        if (this.line < LINES.length - 1) {
            this.line += 1;
            this.showLine();
            return;
        }
        this.finishDialogue();
    }

    private finishDialogue() {
        this.atEnd = true;
        this.line = LINES.length - 1;
        this.showLine();
        this.prompt.setText("When you are both ready, press Let's go.");
        this.mia.setAlpha(1);
        this.sam.setAlpha(1);
        this.go.setVisible(true);
        this.go.setInteractive({ useHandCursor: true });
    }

    private async join() {
        if (!this.atEnd || this.joining || this.joined) return;
        this.joining = true;
        this.go.disableInteractive();
        this.status.setVisible(true);
        this.status.setText("Looking for your partner…");
        try {
            await joinStreet();
            this.joined = true;
        } catch (error) {
            this.joining = false;
            this.go.setVisible(true);
            this.go.setInteractive({ useHandCursor: true });
            const detail = error instanceof Error ? error.message : "";
            this.status.setText(detail
                ? `Can't reach the server. In the server folder, run npm start.\n(${detail})`
                : "Can't reach the server. In the server folder, run npm start.");
        }
    }
}
