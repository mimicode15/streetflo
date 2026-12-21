// Level 1 rules and coordinates.
// Tile coordinates are mirrored in src/game/level1.ts on the client.
// Prices live only here. The room copies them into state so both screens
// render whatever the server says, not a second hardcoded price list.

export const TILE = 16;
export const MAP_W = 40;
export const MAP_H = 28;
export const MAP_PIXEL_W = MAP_W * TILE;
export const MAP_PIXEL_H = MAP_H * TILE;

// Must match REACH in src/game/level1.ts.
export const REACH = 42;

export const START_CASH = 24;
export const ROUND_SECONDS = 240;
export const PRICE_WHEELS = 6;
export const PRICE_COOLER = 8;
export const PRICE_INGREDIENTS = 14;
export const PRICE_STICKERS = 10;
export const SALE_PRICE = 4;

export type Role = "builder" | "finance";

function center(tx: number, ty: number) {
    return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
}

export const SPOTS = {
    wood: { ...center(8, 9), role: "builder" as Role },
    wheels: { ...center(8, 19), role: "builder" as Role },
    cooler: { ...center(31, 9), role: "builder" as Role },
    ingredients: { ...center(31, 18), role: "builder" as Role },
    rival: { ...center(26, 8), role: "finance" as Role },
    stickers: { ...center(16, 11), role: "finance" as Role },
    pad: { ...center(20, 21), role: "builder" as Role },
};

export type SpotId = keyof typeof SPOTS;

export const SPAWN: Record<Role, { x: number; y: number }> = {
    builder: center(6, 14),
    finance: center(33, 14),
};

export function isSpotId(value: string): value is SpotId {
    return Object.prototype.hasOwnProperty.call(SPOTS, value);
}
