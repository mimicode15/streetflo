import assert from "assert";
import { ColyseusTestServer, boot } from "@colyseus/testing";

import appConfig from "../src/app.config.js";
import { SPOTS } from "../src/rooms/level1.js";
import { MyRoomState } from "../src/rooms/schema/MyRoomState.js";
import type { StreetState } from "../src/rooms/schema/StreetState.js";

const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;

describe("testing your Colyseus app", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;

  before(async () => colyseus = await boot(appConfig));
  after(async () => colyseus.shutdown());

  beforeEach(async () => {
    await colyseus.cleanup();
  });

  it("connecting into a room", async () => {
    // `room` is the server-side Room instance reference.
    const room = await colyseus.createRoom<MyRoomState>("my_room", {});

    // `client1` is the client-side `Room` instance reference (same as JavaScript SDK)
    const client1 = await colyseus.connectTo(room);

    // make your assertions
    assert.strictEqual(client1.sessionId, room.clients[0].sessionId);

    assert.deepStrictEqual(client1.state.toJSON(), { mySynchronizedProperty: "Hello world" });
  });

  // Same server process as the sample test. Booting a second Colyseus
  // test server in this process breaks matchmaking, so Level 1 stays here.
  async function pair() {
    const serverRoom = await colyseus.createRoom("street_level1", {});
    const mia = await colyseus.connectTo(serverRoom);
    const sam = await colyseus.connectTo(serverRoom);
    const state = serverRoom.state as StreetState;
    mia.send("ready", {});
    sam.send("ready", {});
    await waitUntil(() => state.phase === "playing", "both players");
    return { state, mia, sam, serverRoom };
  }

  async function stand(client: { send: (type: string, payload: object) => void }, id: keyof typeof SPOTS) {
    const spot = SPOTS[id];
    client.send("move", { x: spot.x, y: spot.y, facing: "down" });
  }

  it("lets the builder collect and the finance kid approve a purchase", async () => {
    const { state, mia, sam } = await pair();
    assert.equal(state.players.get(mia.sessionId)?.role, "builder");
    assert.equal(state.players.get(sam.sessionId)?.role, "finance");
    assert.equal(state.cash, 24);

    await stand(mia, "wood");
    mia.send("interact", { target: "wood" });
    await waitUntil(() => state.wood === true, "wood");

    await stand(mia, "wheels");
    mia.send("interact", { target: "wheels" });
    await waitUntil(() => state.pendingItem === "wheels", "wheels request");
    assert.equal(state.pendingCost, 6);

    sam.send("decide", { yes: false });
    await waitUntil(() => state.pendingItem === "", "deny");
    assert.equal(state.wheels, false);
    assert.equal(state.cash, 24);

    mia.send("interact", { target: "wheels" });
    await waitUntil(() => state.pendingItem === "wheels", "wheels again");
    sam.send("decide", { yes: true });
    await waitUntil(() => state.wheels === true, "wheels bought");
    assert.equal(state.cash, 18);

    await stand(sam, "rival");
    sam.send("interact", { target: "rival" });
    await waitUntil(() => state.rivalIntel === true, "sale");
    assert.equal(state.ingredientPrice, 4);
  });

  it("fails the budget when stickers make the cart impossible", async () => {
    const { state, sam } = await pair();
    await stand(sam, "stickers");
    sam.send("interact", { target: "stickers" });
    await waitUntil(() => state.pendingItem === "stickers", "sticker request");
    sam.send("decide", { yes: true });
    await waitUntil(() => state.phase === "fail", "broke");
    assert.equal(state.cash, 14);
    assert.ok(state.failReason.includes("14"));
  });

  it("fails when the clock runs out with parts missing", async () => {
    const { state } = await pair();
    state.timeLeft = 1;
    await waitUntil(() => state.phase === "fail", "timeout");
    assert.ok(state.failReason.toLowerCase().includes("missing"));
  });

  it("creates a park code and seats the first client as Mia", async () => {
    const serverRoom = await colyseus.createRoom("street_level1", {});
    const mia = await colyseus.connectTo(serverRoom);
    const state = serverRoom.state as StreetState;
    await waitUntil(() => Boolean(state.players.get(mia.sessionId)), "mia join");

    assert.match(state.roomCode, CODE);
    assert.equal(serverRoom.metadata?.roomCode, state.roomCode);
    assert.equal(state.players.get(mia.sessionId)?.slot, "mia");
    assert.equal(state.players.get(mia.sessionId)?.role, "builder");
    assert.equal(state.players.get(mia.sessionId)?.connected, true);
    assert.equal(state.phase, "waiting");
    assert.equal(state.clockPaused, true);

    const before = state.timeLeft;
    await delay(1100);
    assert.equal(state.timeLeft, before);
    assert.equal(state.phase, "waiting");
  });

  it("lets Sam join by park code, starts the round, and rejects a third client", async () => {
    const mia = await colyseus.sdk.create("street_level1");
    await waitUntil(() => (mia.state as StreetState).roomCode?.length === 4, "park code");
    const roomCode = (mia.state as StreetState).roomCode;
    assert.match(roomCode, CODE);
    assert.equal((mia.state as StreetState).players.get(mia.sessionId)?.slot, "mia");

    const sam = await colyseus.sdk.join("street_level1", { roomCode });
    await sam.waitForInitialState?.();
    const serverRoom = colyseus.getRoomById(mia.roomId);
    const state = serverRoom.state as StreetState;
    await waitUntil(() => state.players.get(sam.sessionId)?.slot === "sam", "sam join");
    assert.equal(state.players.get(sam.sessionId)?.role, "finance");
    assert.equal(state.phase, "waiting");

    mia.send("ready", {});
    sam.send("ready", {});
    await waitUntil(() => state.phase === "playing", "playing");
    assert.equal(state.clockPaused, false);
    assert.equal(serverRoom.locked, true);

    await assert.rejects(() => colyseus.sdk.join("street_level1", { roomCode }));
    await assert.rejects(() => colyseus.sdk.joinById(mia.roomId));
  });

  it("pauses on an unconsented drop and restores the same seat on reconnect", async () => {
    const { state, mia, sam } = await pair();
    const token = sam.reconnectionToken;
    const samId = sam.sessionId;
    const before = state.timeLeft;

    await sam.leave(false);
    await waitUntil(() => state.players.get(samId)?.connected === false, "sam dropped");
    assert.equal(state.clockPaused, true);
    assert.equal(state.phase, "playing");
    assert.equal(state.players.get(mia.sessionId)?.connected, true);

    await delay(1100);
    assert.equal(state.timeLeft, before);

    const back = await colyseus.sdk.reconnect(token);
    await waitUntil(() => state.players.get(samId)?.connected === true, "sam back");
    assert.equal(back.sessionId, samId);
    assert.equal(state.players.get(samId)?.slot, "sam");
    assert.equal(state.players.get(samId)?.role, "finance");
    assert.equal(state.clockPaused, false);
    assert.equal(state.cash, 24);
  });

  it("aborts cleanly when a player leaves or the reconnect window expires", async () => {
    const first = await pair();
    await first.sam.leave();
    await waitUntil(() => first.state.phase === "aborted", "consented abort");
    assert.ok(first.state.failReason.includes("partner left"));
    assert.equal(first.state.clockPaused, true);

    const serverRoom = await colyseus.createRoom("street_level1", { reconnectSeconds: 1 });
    const mia = await colyseus.connectTo(serverRoom);
    const sam = await colyseus.connectTo(serverRoom);
    const state = serverRoom.state as StreetState;
    mia.send("ready", {});
    sam.send("ready", {});
    await waitUntil(() => state.phase === "playing", "second round");

    await sam.leave(false);
    await waitUntil(() => state.players.get(sam.sessionId)?.connected === false, "drop before timeout");
    await waitUntil(() => state.phase === "aborted", "reconnect timeout", 4000);
    assert.ok(state.failReason.includes("partner left"));
  });

  it("resets cash, cart progress, and the clock when both play again", async () => {
    const { state, mia, sam } = await pair();
    await stand(sam, "stickers");
    sam.send("interact", { target: "stickers" });
    await waitUntil(() => state.pendingItem === "stickers", "sticker request");
    sam.send("decide", { yes: true });
    await waitUntil(() => state.phase === "fail", "broke");
    assert.equal(state.cash, 14);

    mia.send("playAgain", {});
    await waitUntil(() => state.phase === "playing" && state.cash === 24, "play again");
    assert.equal(state.timeLeft, 240);
    assert.equal(state.wood, false);
    assert.equal(state.wheels, false);
    assert.equal(state.cooler, false);
    assert.equal(state.ingredients, false);
    assert.equal(state.cartBuilt, false);
    assert.equal(state.rivalIntel, false);
    assert.equal(state.stickers, false);
    assert.equal(state.clockPaused, false);
    assert.equal(state.players.get(mia.sessionId)?.connected, true);
    assert.equal(state.players.get(sam.sessionId)?.connected, true);
  });
});

async function waitUntil(check: () => boolean, label: string, timeout = 1500) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
