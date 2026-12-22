import { matchMaker } from "colyseus";

// No O/0 or I/1, so a kid can read the code off the other screen.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function makeParkCode(): string {
    let code = "";
    for (let i = 0; i < 4; i++) {
        code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    }
    return code;
}

export function normalizeParkCode(value: string): string {
    return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
}

// Codes only need to be unique among rooms that are still open.
export async function uniqueParkCode(): Promise<string> {
    for (let attempt = 0; attempt < 24; attempt++) {
        const roomCode = makeParkCode();
        const rooms = await matchMaker.query({ name: "street_level1" });
        const taken = rooms.some((room) => room.metadata?.roomCode === roomCode);
        if (!taken) return roomCode;
    }
    throw new Error("Could not make a free park code.");
}
