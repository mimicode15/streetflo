import { schema, t, type SchemaType } from "@colyseus/schema";

// One shared world. Positions are relayed so each kid can see the other.
// Money, the shopping list, and the clock are server fields so the two
// browsers cannot disagree about the budget.

export const Player = schema({
    name: t.string().default(""),
    role: t.string().default(""),
    slot: t.string().default(""),
    connected: t.boolean().default(true),
    ready: t.boolean().default(false),
    x: t.number().default(0),
    y: t.number().default(0),
    facing: t.string().default("down"),
}, "Player");
export type Player = SchemaType<typeof Player>;

export const ChatLine = schema({
    from: t.string().default(""),
    text: t.string().default(""),
}, "ChatLine");
export type ChatLine = SchemaType<typeof ChatLine>;

export const StreetState = schema({
    players: t.map(Player),
    chat: t.array(ChatLine),

    // Economy. StreetRoom.onCreate copies the constants from level1.ts.
    // List-price ingredients ($14) plus wheels and cooler cost more than the
    // jar. The rival sale ($4) is what makes the cart affordable. Stickers
    // are optional and can sink the plan.
    cash: t.number().default(24),
    timeLeft: t.number().default(240),
    priceWheels: t.number().default(6),
    priceCooler: t.number().default(8),
    priceStickers: t.number().default(10),
    ingredientPrice: t.number().default(14),
    salePrice: t.number().default(4),

    wood: t.boolean().default(false),
    wheels: t.boolean().default(false),
    cooler: t.boolean().default(false),
    ingredients: t.boolean().default(false),
    cartBuilt: t.boolean().default(false),
    rivalIntel: t.boolean().default(false),
    stickers: t.boolean().default(false),

    // Empty pendingItem means nobody is waiting on a yes/no.
    pendingItem: t.string().default(""),
    pendingCost: t.number().default(0),

    // waiting -> playing -> success | fail | aborted
    phase: t.string().default("waiting"),
    notice: t.string().default(""),
    failReason: t.string().default(""),
    roomCode: t.string().default(""),
    clockPaused: t.boolean().default(true),
}, "StreetState");
export type StreetState = SchemaType<typeof StreetState>;
