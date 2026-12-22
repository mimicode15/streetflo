import {
  defineServer,
  defineRoom,
  monitor,
  playground,
  createRouter,
  createEndpoint,
  matchMaker,
} from "colyseus";
import { normalizeParkCode } from "./rooms/parkCode.js";

/**
 * Import your Room files
 */
import { MyRoom } from "./rooms/MyRoom.js";
import { StreetRoom } from "./rooms/StreetRoom.js";

const server = defineServer({

  /**
   * Define your room handlers:
   */
  rooms: {
    my_room: defineRoom(MyRoom),
    street_level1: defineRoom(StreetRoom).filterBy(["roomCode"]),
  },

  /**
   * Experimental: Define API routes. Built-in integration with the "playground" and SDK.
   *
   * Usage from SDK:
   *   client.http.get("/api/hello").then((response) => {})
   *
   */
  routes: createRouter({
    api_hello: createEndpoint("/api/hello", { method: "GET" }, async (ctx) => {
      return { message: "Hello World" };
    }),
  }),

  /**
   * Bind your custom express routes here:
   * Read more: https://expressjs.com/en/starter/basic-routing.html
   */
  express: (app) => {

    app.get("/hi", (req, res) => {
      res.send("It's time to kick ass and chew bubblegum!");
    });

    // Browser lobby lookup. Join-by-code uses this so a full park can say
    // "Room Full" instead of the generic matchmaking miss.
    app.get("/api/park/:code", async (req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      const roomCode = normalizeParkCode(String(req.params.code ?? ""));
      if (roomCode.length !== 4) {
        res.status(400).json({ error: "invalid", roomCode });
        return;
      }
      const rooms = await matchMaker.query({ name: "street_level1" });
      const room = rooms.find((entry) => entry.metadata?.roomCode === roomCode);
      if (!room) {
        res.status(404).json({ error: "missing", roomCode });
        return;
      }
      res.json({
        roomId: room.roomId,
        roomCode,
        clients: room.clients,
        locked: room.locked,
        phase: room.metadata?.phase ?? "waiting",
      });
    });

    /**
     * Use @colyseus/monitor
     * If you expose it in production, make sure to protect it with a password:
     * https://docs.colyseus.io/tools/monitoring#password-protection
     */
    if (process.env.NODE_ENV !== "production") {
      app.use("/monitor", monitor());
    }

    /**
     * Use @colyseus/playground
     * (It is not recommended to expose this route in a production environment)
     */
    if (process.env.NODE_ENV !== "production") {
      app.use("/", playground());
    }
  }
});

export default server;

