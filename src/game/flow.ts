import type { Scene } from "phaser";

// Every scene change fades out first so the park never hard-cuts.
export function fadeTo(scene: Scene, key: string) {
    const camera = scene.cameras.main;
    camera.fadeOut(220, 42, 32, 22);
    camera.once("camerafadeoutcomplete", () => {
        if (scene.scene.isActive()) scene.scene.start(key);
    });
}
