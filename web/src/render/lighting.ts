import { length, type Vec3 } from '../core/vector';

/**
 * 診斷用（不被場景引用、不進 production bundle）：相機正下方那一點的受光程度。
 * 回傳「該點向外法線」與「朝太陽方向」夾角的餘弦：> 0 為白晝（被照亮），< 0 為夜側（背光，畫面幾乎全黑，屬正常光照）。
 * 兩個向量都是「相對於相機」的渲染座標（相機在原點）；球心 `bodyFromCamera`、太陽 `sunFromCamera`。
 */
export function litCosineAtSubCameraPoint(bodyFromCamera: Vec3, sunFromCamera: Vec3): number {
  const dBody = length(bodyFromCamera);
  const normal = { x: -bodyFromCamera.x / dBody, y: -bodyFromCamera.y / dBody, z: -bodyFromCamera.z / dBody }; // 相機看到的那一點的向外法線
  const toSun = { x: sunFromCamera.x - bodyFromCamera.x, y: sunFromCamera.y - bodyFromCamera.y, z: sunFromCamera.z - bodyFromCamera.z };
  const dSun = length(toSun);
  return (normal.x * toSun.x + normal.y * toSun.y + normal.z * toSun.z) / dSun;
}
