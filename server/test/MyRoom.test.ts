import assert from "assert";
import { ColyseusTestServer, boot } from "@colyseus/testing";

import appConfig from "../src/app.config.js";
import { SPOTS } from "../src/rooms/level1.js";
import { MyRoomState } from "../src/rooms/schema/MyRoomState.js";
import type { StreetState } from "../src/rooms/schema/StreetState.js";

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
    await waitUntil(() => state.phase === "playing", "both players");
    return { state, mia, sam };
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
});

async function waitUntil(check: () => boolean, label: string) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > 1500) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}
