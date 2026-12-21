// Level 1 world layout.
//
// Tile coordinates here are mirrored in server/src/rooms/level1.ts.
// The server owns money and quest flags. This file owns the tilemap the
// builder and finance kid walk on, plus how close they must stand to see
// each other. Prices are NOT duplicated here — the room state is the source
// of truth, so both screens always show the same dollar amounts.

export const TILE = 16;
export const MAP_W = 40;
export const MAP_H = 28;

// World pixels. The camera zooms this small map up so the pixels stay chunky.
export const MAP_PIXEL_W = MAP_W * TILE;
export const MAP_PIXEL_H = MAP_H * TILE;

export const TILE_ID = {
    grass: 0,
    path: 1,
    water: 2,
    tree: 3,
    pad: 4,
    flower: 5,
} as const;

// Water and trees block walking. The build pad, path, grass, and flowers do not.
export const SOLID_TILES = [TILE_ID.water, TILE_ID.tree];

// How close (in world pixels) a partner sprite fades in.
// The status panel and chat stay up even when this hides the sprite.
export const SIGHT = 120;

// Must match REACH in server/src/rooms/level1.ts.
export const REACH = 42;

export const SPEED = 72;
export const CAMERA_ZOOM = 3;
export const CAMERA_LERP = 0.1;

export interface Spot {
    id: string;
    role: "builder" | "finance";
    name: string;
    texture: string;
    x: number;
    y: number;
}

function at(tx: number, ty: number): { x: number; y: number } {
    return { x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2 };
}

type RawSpot = Omit<Spot, "x" | "y"> & { tx: number; ty: number };

// Spots sit on open grass or the build plaza, never on water or trees.
const RAW_SPOTS: RawSpot[] = [
    { id: "wood", tx: 8, ty: 9, role: "builder", name: "Wood", texture: "icon-wood" },
    { id: "wheels", tx: 8, ty: 19, role: "builder", name: "Wheels", texture: "icon-wheels" },
    { id: "cooler", tx: 31, ty: 9, role: "builder", name: "Cooler", texture: "icon-cooler" },
    { id: "ingredients", tx: 31, ty: 18, role: "builder", name: "Ingredients", texture: "icon-ingredients" },
    { id: "rival", tx: 26, ty: 8, role: "finance", name: "Rival", texture: "icon-rival" },
    { id: "stickers", tx: 16, ty: 11, role: "finance", name: "Stickers", texture: "icon-stickers" },
    { id: "pad", tx: 20, ty: 21, role: "builder", name: "Build spot", texture: "icon-pad" },
];

export const SPOTS: Spot[] = RAW_SPOTS.map((spot) => {
    const { tx, ty, ...rest } = spot;
    return { ...rest, ...at(tx, ty) };
});

export const SPAWN = {
    builder: at(6, 14),
    finance: at(33, 14),
};

// Named corners of the park. The partner panel uses this when the other
// kid is too far away to see.
export function zoneName(x: number, y: number): string {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    if (tx >= 17 && tx <= 22 && ty >= 18) return "Central Plaza";
    if (tx <= 12 && ty >= 16) return "Lumber & Parts";
    if (tx >= 28 && ty >= 15) return "Wholesale Grocery";
    if (tx >= 22 && ty <= 12) return "Rival Corner";
    if (tx <= 12 && ty <= 12) return "Wood Yard";
    return "Park Path";
}

export function buildMap(): number[][] {
    const grid: number[][] = [];

    for (let y = 0; y < MAP_H; y++) {
        const row: number[] = [];
        for (let x = 0; x < MAP_W; x++) {
            const border = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1;
            row.push(border ? TILE_ID.water : TILE_ID.grass);
        }
        grid.push(row);
    }

    const set = (x: number, y: number, id: number) => {
        if (x <= 0 || y <= 0 || x >= MAP_W - 1 || y >= MAP_H - 1) return;
        grid[y][x] = id;
    };

    // Pond in the north-west. It is the main thing you cannot walk through.
    for (let y = 2; y <= 6; y++) {
        for (let x = 2; x <= 7; x++) set(x, y, TILE_ID.water);
    }

    // A cross of path so the two kids can find each other by walking toward the middle.
    for (let x = 1; x <= MAP_W - 2; x++) {
        set(x, 13, TILE_ID.path);
        set(x, 14, TILE_ID.path);
    }
    for (let y = 1; y <= MAP_H - 2; y++) {
        set(19, y, TILE_ID.path);
        set(20, y, TILE_ID.path);
    }

    // Gold plaza at the south end of the road. This is where the cart gets built.
    for (let y = 18; y <= 24; y++) {
        for (let x = 17; x <= 22; x++) set(x, y, TILE_ID.pad);
    }

    const flowers = [
        [10, 6],
        [15, 8],
        [27, 16],
        [6, 22],
        [36, 11],
    ];
    for (const [x, y] of flowers) {
        if (grid[y][x] === TILE_ID.grass) set(x, y, TILE_ID.flower);
    }

    const trees = [
        [3, 10], [4, 10], [3, 11], [4, 11],
        [12, 4], [13, 4], [12, 5], [13, 5],
        [22, 4], [23, 4], [22, 5], [23, 5],
        [12, 21], [13, 21], [12, 22],
        [35, 20], [36, 20], [35, 21], [36, 21],
        [15, 16],
    ];
    for (const [x, y] of trees) {
        if (grid[y][x] === TILE_ID.grass) set(x, y, TILE_ID.tree);
    }

    return grid;
}
