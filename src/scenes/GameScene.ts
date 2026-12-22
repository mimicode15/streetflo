import { Scene } from "phaser";
import { sfx } from "../game/audio";
import {
    CAMERA_LERP,
    CAMERA_ZOOM,
    MAP_H,
    MAP_PIXEL_H,
    MAP_PIXEL_W,
    MAP_W,
    REACH,
    SIGHT,
    SOLID_TILES,
    SPEED,
    SPOTS,
    TILE,
    TILE_ID,
    buildMap,
    type Spot,
} from "../game/level1";
import { debugEnabled } from "../game/debug";
import { FONT, INK } from "../game/theme";
import { dropStreetForDebug, getState, pushToast, session, type NetState } from "../net/session";

interface Remote {
    sprite: Phaser.GameObjects.Sprite;
    tag: Phaser.GameObjects.Text;
    shadow: Phaser.GameObjects.Image;
}

interface Wasd {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
}

// Top-down park. This scene owns the tilemap, the local walker, and the
// remote partner. The HUD is a second scene so the camera can zoom and
// follow without scaling the text.
export class GameScene extends Scene {
    private local!: Phaser.Physics.Arcade.Sprite;
    private localTag!: Phaser.GameObjects.Text;
    private localShadow!: Phaser.GameObjects.Image;
    private remotes = new Map<string, Remote>();
    private labels = new Map<string, Phaser.GameObjects.Text>();
    private icons = new Map<string, Phaser.GameObjects.Sprite>();
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    private wasd!: Wasd;
    private facing = "down";
    private nextSend = 0;
    private nextStep = 0;
    private sentX = Number.NaN;
    private sentY = Number.NaN;
    private sentFacing = "";
    private seen = { wood: false, wheels: false, cooler: false, ingredients: false, cart: false, cash: -1 };
    private pollen!: Phaser.GameObjects.Particles.ParticleEmitter;
    private leaving = false;

    constructor() {
        super("Game");
    }

    create() {
        if (!session.room) {
            this.scene.start("Lobby");
            return;
        }

        const state = getState();
        const me = state?.players.get(session.sessionId);
        if (!state || !me) {
            this.scene.start("Lobby");
            return;
        }
        if (me.role === "builder" || me.role === "finance") session.role = me.role;
        this.facing = me.facing || "down";
        this.leaving = false;
        session.paused = false;
        this.seen = {
            wood: state.wood,
            wheels: state.wheels,
            cooler: state.cooler,
            ingredients: state.ingredients,
            cart: state.cartBuilt,
            cash: state.cash,
        };

        const grid = buildMap();
        // Trees collide, but the ground under them is grass. The canopy is a
        // separate sprite so kids can walk behind the leaves.
        const ground = grid.map((row) => row.map((id) => (id === TILE_ID.tree ? TILE_ID.grass : id)));

        const map = this.make.tilemap({
            data: ground,
            tileWidth: TILE,
            tileHeight: TILE,
        });
        const tiles = map.addTilesetImage("tileset", "tileset", TILE, TILE, 0, 0);
        const layer = tiles ? map.createLayer(0, tiles, 0, 0) : null;
        if (!layer || !("setCollision" in layer)) {
            throw new Error("StreetFlo could not build the park tilemap.");
        }

        const block = this.make.tilemap({
            data: grid.map((row) => row.map((id) => (SOLID_TILES.includes(id as 2 | 3) ? id : -1))),
            tileWidth: TILE,
            tileHeight: TILE,
        });
        const blockTiles = block.addTilesetImage("tileset", "tileset", TILE, TILE, 0, 0);
        const walls = blockTiles ? block.createLayer(0, blockTiles, 0, 0) : null;
        if (!walls || !("setCollision" in walls)) {
            throw new Error("StreetFlo could not build the park walls.");
        }
        walls.setCollision(SOLID_TILES);
        walls.setVisible(false);

        this.plantTrees(grid);
        this.plantPeople();

        this.physics.world.setBounds(0, 0, MAP_PIXEL_W, MAP_PIXEL_H);

        const texture = this.kidTexture(session.role === "finance" ? "sam" : "mia", this.facing);
        this.localShadow = this.add.image(me.x, me.y + 2, "shadow");
        this.local = this.physics.add.sprite(me.x, me.y, texture);
        // Feet are the anchor, so the kid sorts in front of whatever is below them.
        this.local.setOrigin(0.5, 1);
        this.local.setCollideWorldBounds(true);
        const body = this.local.body as Phaser.Physics.Arcade.Body;
        body.setSize(12, 10);
        body.setOffset(8, 26);
        this.physics.add.collider(this.local, walls);

        this.localTag = this.makeTag(me.x, me.y, me.name || "You");

        for (const spot of SPOTS) {
            const key = spot.id === "pad" ? "cart-blueprint" : spot.texture;
            const icon = this.add.sprite(spot.x, spot.y, key).setDepth(spot.y);
            this.tweens.add({
                targets: icon,
                y: spot.y - 2,
                duration: 900,
                yoyo: true,
                repeat: -1,
                ease: "Sine.easeInOut",
            });
            const label = this.makeTag(spot.x, spot.y - 18, spot.name);
            this.icons.set(spot.id, icon);
            this.labels.set(spot.id, label);
        }

        this.pollen = this.add.particles(0, 0, "pollen", {
            lifespan: 2400,
            speedY: { min: -8, max: -18 },
            speedX: { min: -10, max: 10 },
            scale: { start: 1, end: 0 },
            alpha: { start: 0.7, end: 0 },
            frequency: 180,
            quantity: 1,
        });
        this.pollen.setDepth(9000);

        const camera = this.cameras.main;
        camera.setBackgroundColor("#5c8d5a");
        camera.roundPixels = true;
        camera.setZoom(CAMERA_ZOOM);
        camera.setBounds(0, 0, map.widthInPixels, map.heightInPixels);
        // Positive Y offset sits the kid above the bottom panels, so shop
        // labels in front of them stay in the open part of the screen.
        // Keep the kid in the open band between the money bar and the chat bar.
        camera.startFollow(this.local, true, CAMERA_LERP, CAMERA_LERP, 0, 8);
        camera.fadeIn(280, 42, 32, 22);
        try {
            camera.filters.internal.addVignette(0.5, 0.5, 0.85, 0.28);
        } catch {
            // A canvas fallback still plays. The vignette is decoration.
        }

        const keyboard = this.input.keyboard;
        if (keyboard) {
            this.cursors = keyboard.createCursorKeys();
            this.wasd = keyboard.addKeys("W,A,S,D") as Wasd;
            keyboard.addCapture(["UP", "DOWN", "LEFT", "RIGHT", "SPACE", "W", "A", "S", "D"]);
            keyboard.on("keydown", this.onKey);
        }
        this.events.once("shutdown", () => {
            this.input.keyboard?.off("keydown", this.onKey);
        });

        this.scene.launch("UI");
        this.scene.bringToTop("UI");
    }

    update(time: number) {
        if (!this.local) return;
        const state = getState();
        if (!state) return;

        if ((state.phase === "success" || state.phase === "fail" || state.phase === "aborted") && !this.leaving) {
            this.leaving = true;
            this.scene.stop("UI");
            this.cameras.main.fadeOut(240, 42, 32, 22);
            this.cameras.main.once("camerafadeoutcomplete", () => this.scene.start("Result"));
            return;
        }

        const playing = state.phase === "playing" && !state.clockPaused && !session.paused;
        if (!playing || session.chatting) this.local.setVelocity(0, 0);
        else this.applyMove(time);

        const moving = Math.abs(this.local.body?.velocity.x ?? 0) + Math.abs(this.local.body?.velocity.y ?? 0) > 1;
        this.local.setTexture(this.kidTexture(session.role === "finance" ? "sam" : "mia", this.facing));
        this.local.setDepth(this.local.y);
        this.local.setScale(1, moving ? 1 + Math.sin(time / 90) * 0.04 : 1);
        this.localShadow.setPosition(this.local.x, this.local.y + 2);
        this.localShadow.setDepth(this.local.y - 1);
        this.localTag.setPosition(this.local.x, this.local.y - 28);
        this.pollen.setPosition(this.local.x, this.local.y - 10);

        this.syncRemotes(state);
        this.updateSpots(state);
        this.noteChanges(state);
        session.hint = state.phase === "playing" && !state.clockPaused ? this.makeHint(state) : "";
        this.sendPosition(time, state.phase === "playing" && !state.clockPaused && !session.paused);
    }

    private plantTrees(grid: number[][]) {
        for (let y = 1; y < MAP_H - 1; y++) {
            for (let x = 1; x < MAP_W - 1; x++) {
                if (grid[y][x] !== TILE_ID.tree) continue;
                // One canopy per clump, so four blocked tiles read as one oak.
                if (grid[y][x - 1] === TILE_ID.tree || grid[y - 1][x] === TILE_ID.tree) continue;
                const tree = this.add.image(x * TILE + 16, y * TILE + 28, "tree");
                tree.setOrigin(0.5, 1);
                tree.setDepth(tree.y);
            }
        }
    }

    private plantPeople() {
        const folk: { key: string; x: number; y: number }[] = [
            { key: "npc-shop", x: 8 * TILE + 8, y: 17 * TILE },
            { key: "npc-rival", x: 26 * TILE + 8, y: 7 * TILE },
            { key: "npc-rival2", x: 28 * TILE, y: 9 * TILE },
        ];
        for (const person of folk) {
            const sprite = this.add.sprite(person.x, person.y, person.key).setOrigin(0.5, 1);
            sprite.setDepth(sprite.y);
            this.tweens.add({
                targets: sprite,
                scaleY: 1.03,
                duration: 800,
                yoyo: true,
                repeat: -1,
                ease: "Sine.easeInOut",
            });
        }
    }

    private kidTexture(who: "mia" | "sam", facing: string) {
        const dir = facing === "up" || facing === "left" || facing === "right" ? facing : "down";
        return `${who}-${dir}`;
    }

    private makeTag(x: number, y: number, label: string): Phaser.GameObjects.Text {
        return this.add.text(x, y, label, {
            fontFamily: FONT,
            fontSize: "16px",
            color: INK,
            backgroundColor: "#fff6d8",
            padding: { x: 4, y: 2 },
        }).setOrigin(0.5, 1).setScale(0.5).setDepth(10000);
    }

    private applyMove(time: number) {
        if (!this.wasd || !this.cursors) return;
        let x = 0;
        let y = 0;
        if (this.wasd.A.isDown || this.cursors.left.isDown) x -= 1;
        if (this.wasd.D.isDown || this.cursors.right.isDown) x += 1;
        if (this.wasd.W.isDown || this.cursors.up.isDown) y -= 1;
        if (this.wasd.S.isDown || this.cursors.down.isDown) y += 1;
        if (x === 0 && y === 0) {
            this.local.setVelocity(0, 0);
            return;
        }
        const length = Math.hypot(x, y);
        this.local.setVelocity((x / length) * SPEED, (y / length) * SPEED);
        if (Math.abs(x) > Math.abs(y)) this.facing = x > 0 ? "right" : "left";
        else this.facing = y > 0 ? "down" : "up";
        if (time >= this.nextStep) {
            this.nextStep = time + 280;
            sfx.step();
        }
    }

    private syncRemotes(state: NetState) {
        const seen = new Set<string>();
        state.players.forEach((player, id) => {
            if (id === session.sessionId) return;
            seen.add(id);
            let remote = this.remotes.get(id);
            if (!remote) {
                const who = player.role === "builder" ? "mia" : "sam";
                const sprite = this.add.sprite(player.x, player.y, this.kidTexture(who, player.facing)).setOrigin(0.5, 1);
                const tag = this.makeTag(player.x, player.y - 28, player.name || "Partner");
                const shadow = this.add.image(player.x, player.y + 2, "shadow");
                remote = { sprite, tag, shadow };
                this.remotes.set(id, remote);
            }

            const distance = Math.hypot(player.x - this.local.x, player.y - this.local.y);
            const fade = player.connected === false ? 0 : Math.min(1, Math.max(0, (SIGHT - distance) / 24));
            const who = player.role === "builder" ? "mia" : "sam";
            remote.sprite.setTexture(this.kidTexture(who, player.facing || "down"));
            if (fade <= 0) {
                remote.sprite.setPosition(player.x, player.y);
                remote.sprite.setVisible(false);
                remote.tag.setVisible(false);
                remote.shadow.setVisible(false);
            } else {
                remote.sprite.x += (player.x - remote.sprite.x) * 0.35;
                remote.sprite.y += (player.y - remote.sprite.y) * 0.35;
                remote.sprite.setVisible(true);
                remote.sprite.setAlpha(fade);
                remote.sprite.setDepth(remote.sprite.y);
                remote.shadow.setVisible(true);
                remote.shadow.setAlpha(fade);
                remote.shadow.setPosition(remote.sprite.x, remote.sprite.y + 2);
                remote.shadow.setDepth(remote.sprite.y - 1);
                remote.tag.setVisible(true);
                remote.tag.setAlpha(fade);
                remote.tag.setPosition(remote.sprite.x, remote.sprite.y - 28);
            }
        });

        for (const [id, remote] of this.remotes) {
            if (seen.has(id)) continue;
            remote.sprite.destroy();
            remote.tag.destroy();
            remote.shadow.destroy();
            this.remotes.delete(id);
        }
    }

    private updateSpots(state: NetState) {
        for (const spot of SPOTS) {
            const label = this.labels.get(spot.id);
            const icon = this.icons.get(spot.id);
            if (!label || !icon) continue;
            const text = spotCaption(spot, state);
            if (label.text !== text) label.setText(text);
            if (spot.id === "pad") {
                const key = state.cartBuilt ? "cart-done" : "cart-blueprint";
                if (icon.texture.key !== key) icon.setTexture(key);
            }
            const done = spotDone(spot.id, state);
            icon.setAlpha(done && spot.id !== "pad" ? 0.45 : 1);
            label.setAlpha(done ? 0.7 : 1);
        }
    }

    private noteChanges(state: NetState) {
        const popped = (flag: "wood" | "wheels" | "cooler" | "ingredients", now: boolean, x: number, y: number) => {
            if (now && !this.seen[flag]) {
                this.seen[flag] = true;
                sfx.pickup();
                this.burst(x, y);
            }
        };
        popped("wood", state.wood, SPOTS[0].x, SPOTS[0].y);
        popped("wheels", state.wheels, SPOTS[1].x, SPOTS[1].y);
        popped("cooler", state.cooler, SPOTS[2].x, SPOTS[2].y);
        popped("ingredients", state.ingredients, SPOTS[3].x, SPOTS[3].y);
        if (state.cartBuilt && !this.seen.cart) {
            this.seen.cart = true;
            sfx.hammer();
            this.cameras.main.shake(120, 0.004);
            this.burst(SPOTS[6].x, SPOTS[6].y);
        }
        if (this.seen.cash >= 0 && state.cash < this.seen.cash) sfx.coin();
        this.seen.cash = state.cash;
    }

    private burst(x: number, y: number) {
        const bits = this.add.particles(x, y, "pollen", {
            speed: { min: 20, max: 50 },
            lifespan: 400,
            quantity: 8,
            scale: { start: 1.4, end: 0 },
            emitting: false,
        });
        bits.explode(8);
        this.time.delayedCall(500, () => bits.destroy());
    }

    private nearest(): Spot | null {
        let best: Spot | null = null;
        let bestDistance = REACH;
        for (const spot of SPOTS) {
            const distance = Math.hypot(this.local.x - spot.x, this.local.y - spot.y);
            if (distance <= bestDistance) {
                best = spot;
                bestDistance = distance;
            }
        }
        return best;
    }

    private makeHint(state: NetState): string {
        const spot = this.nearest();
        if (!spot) return "";
        if (spot.role !== session.role) {
            return spot.role === "builder" ? "This is Mia's job." : "This is Sam's job.";
        }
        if (spot.id === "wood") {
            return state.wood ? "Wood is already collected." : "Press E to pick up free wood.";
        }
        if (spot.id === "wheels") {
            return state.wheels ? "Wheels are packed." : `Press E to ask Sam about wheels ($${state.priceWheels}).`;
        }
        if (spot.id === "cooler") {
            return state.cooler ? "The cooler is packed." : `Press E to ask Sam about the cooler ($${state.priceCooler}).`;
        }
        if (spot.id === "ingredients") {
            return state.ingredients
                ? "Ingredients are packed."
                : `Press E to ask Sam about ingredients ($${state.ingredientPrice}).`;
        }
        if (spot.id === "rival") {
            return state.rivalIntel ? "You already compared prices." : "Press E to compare the rival's prices.";
        }
        if (spot.id === "stickers") {
            return state.stickers
                ? "Stickers bought."
                : `Press E to look at stickers ($${state.priceStickers}). The cart does not need them.`;
        }
        if (spot.id === "pad") {
            return state.cartBuilt ? "The cart is ready." : "Press E to build the cart if every part is here.";
        }
        return "";
    }

    private sendPosition(time: number, playing: boolean) {
        if (!playing || !session.room) return;
        if (time < this.nextSend) return;
        this.nextSend = time + 50;
        const moved = Math.abs(this.local.x - this.sentX) > 0.5
            || Math.abs(this.local.y - this.sentY) > 0.5
            || this.facing !== this.sentFacing;
        if (!moved) return;
        this.sentX = this.local.x;
        this.sentY = this.local.y;
        this.sentFacing = this.facing;
        session.room.send("move", { x: this.local.x, y: this.local.y, facing: this.facing });
    }

    private readonly onKey = (event: KeyboardEvent) => {
        if (session.chatting) {
            if (event.key === "Enter") {
                const text = session.chatDraft.trim();
                session.chatDraft = "";
                session.chatting = false;
                if (text) session.room?.send("chat", { text });
                return;
            }
            if (event.key === "Escape") {
                session.chatDraft = "";
                session.chatting = false;
                return;
            }
            if (event.key === "Backspace") {
                session.chatDraft = session.chatDraft.slice(0, -1);
                return;
            }
            if (!event.repeat && event.key.length === 1 && session.chatDraft.length < 80) {
                session.chatDraft += event.key;
            }
            return;
        }

        if (event.repeat) return;
        if (event.key === "p" || event.key === "P" || event.key === "Escape") {
            session.paused = !session.paused;
            sfx.click();
            return;
        }
        if (debugEnabled() && (event.key === "t" || event.key === "T")) {
            session.room?.send("debugSkip", {});
            return;
        }
        if (debugEnabled() && (event.key === "x" || event.key === "X")) {
            void dropStreetForDebug();
            return;
        }
        if (session.paused) return;

        if (event.key === "Enter") {
            session.chatting = true;
            return;
        }

        const state = getState();
        if (!state || state.phase !== "playing" || state.clockPaused) return;

        if (event.key === "e" || event.key === "E" || event.key === " ") {
            this.tryInteract();
            return;
        }
        if (session.role !== "finance" || !state.pendingItem) return;
        if (event.key === "y" || event.key === "Y") session.room?.send("decide", { yes: true });
        if (event.key === "n" || event.key === "N") session.room?.send("decide", { yes: false });
    };

    private tryInteract() {
        const spot = this.nearest();
        if (!spot || !session.room) {
            pushToast("Nothing here. Walk up to a spot and press E.");
            return;
        }
        session.room.send("move", { x: this.local.x, y: this.local.y, facing: this.facing });
        this.sentX = this.local.x;
        this.sentY = this.local.y;
        this.sentFacing = this.facing;
        session.room.send("interact", { target: spot.id });
    }
}

function spotCaption(spot: Spot, state: NetState): string {
    if (spot.id === "wood") return state.wood ? "Wood (got it)" : "Free wood";
    if (spot.id === "wheels") return state.wheels ? "Wheels (got it)" : `Wheels $${state.priceWheels}`;
    if (spot.id === "cooler") return state.cooler ? "Cooler (got it)" : `Cooler $${state.priceCooler}`;
    if (spot.id === "ingredients") {
        return state.ingredients ? "Ingredients (got it)" : `Ingredients $${state.ingredientPrice}`;
    }
    if (spot.id === "rival") return state.rivalIntel ? "Prices checked" : "Rival stand";
    if (spot.id === "stickers") {
        return state.stickers ? "Stickers (bought)" : `Stickers $${state.priceStickers}`;
    }
    return state.cartBuilt ? "Cart ready" : "Build the cart";
}

function spotDone(id: string, state: NetState): boolean {
    if (id === "wood") return state.wood;
    if (id === "wheels") return state.wheels;
    if (id === "cooler") return state.cooler;
    if (id === "ingredients") return state.ingredients;
    if (id === "rival") return state.rivalIntel;
    if (id === "stickers") return state.stickers;
    if (id === "pad") return state.cartBuilt;
    return false;
}
