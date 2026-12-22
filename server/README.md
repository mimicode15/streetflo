# StreetFlo server

This folder runs the Colyseus room for StreetFlo Level 1.

```bash
npm install
npm start
```

The server listens on port 2567. Start the Phaser client from the repo root, then open two browser windows at [http://localhost:8080](http://localhost:8080). One window creates a park. The other joins with the 4-letter park code.

```bash
npm test
```

Room rules live in `src/rooms/StreetRoom.ts` and `src/rooms/level1.ts`. The client never decides cash, prices, or cart progress on its own.
