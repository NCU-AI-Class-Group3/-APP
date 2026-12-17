import type { RenderSceneController } from '../render/sceneController';

/** SpaceLab 與正式 3D 場景的接點：只持有既有的正式 SceneController（不建立第二套控制器）。 */
export interface LabScene {
  readonly controller: RenderSceneController | null;
}
