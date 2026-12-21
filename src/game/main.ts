import { BootScene } from "../scenes/BootScene";
import { GameScene } from "../scenes/GameScene";
import { IntroScene } from "../scenes/IntroScene";
import { LobbyScene } from "../scenes/LobbyScene";
import { ResultScene } from "../scenes/ResultScene";
import { UIScene } from "../scenes/UIScene";
import { AUTO, Game, Scale } from "phaser";

// pixelArt turns off smoothing and rounds positions to whole pixels.
// The park camera then zooms an integer amount so 16px tiles stay crisp.
const config: Phaser.Types.Core.GameConfig = {
    type: AUTO,
    parent: "game-container",
    width: 960,
    height: 540,
    backgroundColor: "#5c8d5a",
    pixelArt: true,
    roundPixels: true,
    antialias: false,
    // Straight alpha keeps keyed sprite edges from turning into solid boxes.
    premultipliedAlpha: false,
    scale: {
        mode: Scale.FIT,
        autoCenter: Scale.CENTER_BOTH,
    },
    physics: {
        default: "arcade",
        arcade: {
            gravity: { x: 0, y: 0 },
            debug: false,
        },
    },
    scene: [BootScene, LobbyScene, IntroScene, GameScene, UIScene, ResultScene],
};

const StartGame = (parent: string) => {
    return new Game({ ...config, parent });
};

export default StartGame;
