import { Scene } from "phaser";

// Placeholder pixel art, drawn once at boot. Real tileset art can replace
// these texture keys later without changing the scenes.
// pixelArt mode keeps the scaled pixels crisp (nearest-neighbor, no blur).

type Gfx = Phaser.GameObjects.Graphics;

function px(g: Gfx, x: number, y: number, w: number, h: number, color: number) {
    g.fillStyle(color, 1);
    g.fillRect(x, y, w, h);
}

function paintTileset(g: Gfx) {
    const tiles: { base: number; specks: number }[] = [
        { base: 0x6fbf4a, specks: 0x4e9a32 }, // grass
        { base: 0xe0c48a, specks: 0xc4a46c }, // path
        { base: 0x3d8fd1, specks: 0x7ec8ea }, // water
        { base: 0x3f7a32, specks: 0x6b4634 }, // tree
        { base: 0xf0d78c, specks: 0xd2b56a }, // build pad
        { base: 0x6fbf4a, specks: 0xe07a9a }, // flower
    ];

    tiles.forEach((tile, index) => {
        const x = index * 16;
        px(g, x, 0, 16, 16, tile.base);
        px(g, x + 2, 3, 2, 2, tile.specks);
        px(g, x + 10, 8, 2, 2, tile.specks);
        px(g, x + 6, 12, 2, 2, tile.specks);
        if (index === 2) {
            px(g, x + 4, 5, 6, 2, 0xb7e4f8);
        }
        if (index === 3) {
            px(g, x + 7, 10, 2, 6, 0x6b4634);
            px(g, x + 3, 2, 10, 8, 0x2f6a28);
        }
        if (index === 4) {
            px(g, x, 5, 16, 1, 0xd2b56a);
            px(g, x, 11, 16, 1, 0xd2b56a);
        }
        if (index === 5) {
            px(g, x + 7, 6, 2, 2, 0xffe08a);
        }
    });

    g.generateTexture("tileset", tiles.length * 16, 16);
    g.clear();
}

function paintKid(g: Gfx, key: string, shirt: number, hair: number, pants: number) {
    const outline = 0x2b2118;
    const skin = 0xf1c7a3;
    px(g, 4, 1, 8, 2, hair);
    px(g, 3, 3, 10, 6, outline);
    px(g, 4, 4, 8, 4, skin);
    px(g, 5, 5, 2, 2, outline);
    px(g, 9, 5, 2, 2, outline);
    px(g, 7, 7, 2, 1, 0xc47a6a);
    px(g, 4, 9, 8, 4, shirt);
    px(g, 3, 10, 2, 3, shirt);
    px(g, 11, 10, 2, 3, shirt);
    px(g, 5, 13, 2, 3, pants);
    px(g, 9, 13, 2, 3, pants);
    g.generateTexture(key, 16, 16);
    g.clear();
}

function paintIcon(g: Gfx, key: string, draw: () => void) {
    draw();
    g.generateTexture(key, 16, 16);
    g.clear();
}

export function paintTextures(scene: Scene) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    paintTileset(g);

    // Mia the builder wears coral. Sam the finance kid wears teal.
    paintKid(g, "mia", 0xe07a3d, 0x5a3318, 0x3d4a8a);
    paintKid(g, "sam", 0x2a9d8f, 0x2a2a4a, 0x6b4a2a);

    paintIcon(g, "icon-wood", () => {
        px(g, 2, 4, 12, 3, 0x8a5a32);
        px(g, 2, 8, 12, 3, 0x6b4634);
        px(g, 2, 12, 12, 2, 0x8a5a32);
    });
    paintIcon(g, "icon-wheels", () => {
        px(g, 1, 4, 6, 6, 0x4a4a4a);
        px(g, 9, 4, 6, 6, 0x4a4a4a);
        px(g, 3, 6, 2, 2, 0xd8d8d8);
        px(g, 11, 6, 2, 2, 0xd8d8d8);
    });
    paintIcon(g, "icon-cooler", () => {
        px(g, 3, 2, 10, 3, 0xf4f7fb);
        px(g, 3, 5, 10, 9, 0x3d8fd1);
        px(g, 7, 8, 2, 3, 0xf4f7fb);
    });
    paintIcon(g, "icon-ingredients", () => {
        px(g, 7, 2, 2, 4, 0xf1c7a3);
        px(g, 5, 6, 6, 3, 0xf2d2b0);
        px(g, 4, 9, 8, 5, 0xe07a9a);
    });
    paintIcon(g, "icon-rival", () => {
        px(g, 2, 3, 12, 3, 0xd64545);
        px(g, 2, 6, 12, 2, 0xfff6d8);
        px(g, 4, 8, 2, 6, 0x6b4634);
        px(g, 10, 8, 2, 6, 0x6b4634);
    });
    paintIcon(g, "icon-stickers", () => {
        px(g, 4, 3, 8, 8, 0xffe08a);
        px(g, 6, 5, 4, 4, 0xe07a3d);
        px(g, 2, 11, 12, 3, 0xf4f7fb);
    });
    paintIcon(g, "icon-pad", () => {
        px(g, 7, 2, 2, 8, 0x6b4634);
        px(g, 4, 3, 6, 4, 0xd64545);
        px(g, 3, 12, 10, 2, 0xf0d78c);
    });

    g.destroy();
}
