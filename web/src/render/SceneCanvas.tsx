import { Stars } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { SceneViewProps } from '../contracts/scene';
import type { BodyId } from '../core/types';
import { ZERO, type Vec3 } from '../core/vector';
import { rotationAngleRad } from './bodyAppearance';
import { CameraController } from './camera/cameraController';
import { SceneInput } from './sceneInput';
import { isBehindCamera, pickScreen, type PickItem } from './pick';
import { SCALE_CONFIGS, toRenderPosition, type ScaleMode } from './renderSpace';
import {
  allWorldPositions,
  heliocentricIcrfToSceneWorld,
  nearestSurfaceDistanceUnits,
  orbitPeriodDays,
  sampleOrbitKm,
  threeAxesToEcliptic,
  worldToThree,
} from './sceneModel';

/**
 * 3D 場景（負責人：B）。輸入介面見 contracts/scene.ts（未更動）。
 *
 * 架構：運算核心（座標、相機、選取、軌道取樣）在 `camera/`、`sceneModel.ts`、`pick.ts`、`renderSpace.ts`，
 * 皆為與 React／Three.js 無關的 float64 純 TypeScript；本檔只負責 R3F 整合：每幀以 float64 算出相機位置，
 * 再用 renderSpace 的唯一管線把所有物件座標「減去相機位置」（camera-relative），才寫入 Three.js（float32）。
 * 與 A 的文件差異：ARCHITECTURE §3.4 規劃 Phase 2 才把 floating origin 改為相機；Phase 0 移植已提前採用（需 A 確認）。
 */
export function SceneCanvas({ provider, jdTdb, focusId, scaleMode, onSelectBody }: SceneViewProps) {
  return (
    <Canvas
      gl={{ antialias: true, logarithmicDepthBuffer: true }}
      camera={{ near: 1e-3, far: 1e9, fov: 50, position: [0, 0, 0] }}
      data-testid="scene-canvas"
    >
      <color attach="background" args={['#05070d']} />
      <ambientLight intensity={0.08} />
      <Stars radius={5e5} depth={1e5} count={4000} factor={8000} fade />
      <SolarSystem provider={provider} jdTdb={jdTdb} focusId={focusId} scaleMode={scaleMode} onSelectBody={onSelectBody} />
      <DebugProbe />
    </Canvas>
  );
}

const ORBIT_SAMPLES = 192;

/** 程序貼圖（無外部素材）：色塊與暗斑，讓自轉看得出來。 */
function makeBodyTexture(color: string, seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 40; i++) {
      const v = Math.sin(seed * 97 + i * 12.9898) * 43758.5453;
      const r = v - Math.floor(v);
      g.fillStyle = `rgba(0,0,0,${0.12 + 0.2 * r})`;
      g.fillRect(((r * 997) % 1) * 256, ((r * 331) % 1) * 128, 10 + r * 40, 4 + r * 10);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface OrbitCache {
  readonly line: THREE.Line;
  readonly periodDays: number;
  samplesKm: Vec3[];
  sampleJdTdb: number;
}

function SolarSystem(props: SceneViewProps) {
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });
  const { provider, scaleMode, focusId } = props;
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;

  const bodies = useMemo(() => provider.listBodies(), [provider]);
  const controller = useMemo(() => new CameraController(), []);
  const groups = useRef(new Map<BodyId, THREE.Group>());
  const orbitsVisible = useRef(true);

  const textures = useMemo(() => new Map(bodies.map((b, i) => [b.id, makeBodyTexture(b.color, i)] as const)), [bodies]);
  const orbits = useMemo(() => {
    const m = new Map<BodyId, OrbitCache>();
    for (const b of bodies) {
      const periodDays = orbitPeriodDays(b);
      if (periodDays === null) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ORBIT_SAMPLES + 1) * 3), 3));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x4cc9f0, transparent: true, opacity: 0.45 }));
      line.frustumCulled = false;
      m.set(b.id, { line, periodDays, samplesKm: [], sampleJdTdb: Number.NaN });
    }
    return m;
  }, [bodies]);

  useEffect(
    () => () => {
      textures.forEach((t) => t.dispose());
    },
    [textures],
  );
  useEffect(
    () => () => {
      orbits.forEach(({ line }) => {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      });
    },
    [orbits],
  );

  const radiusOf = (id: BodyId, mode: ScaleMode): number => SCALE_CONFIGS[mode].radiusToUnits(provider.getBody(id));

  // 尺度或星曆來源改變：直接對焦（距離單位整體改變，不補間）。須定義在 focus 效果之前。
  useEffect(() => {
    controller.snapToRadius(radiusOf(focusId, scaleMode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scaleMode, provider, controller]);
  // 焦點改變（Command `focus`，含搜尋後傳送）：flyTo 補間。
  useEffect(() => {
    controller.flyToRadius(radiusOf(focusId, propsRef.current.scaleMode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, controller]);

  // 輸入：交給與 React 無關的 SceneInput（綁定／解除對稱；Strict Mode 重複掛載只會留下一組監聽器）。
  const input = useRef<SceneInput | null>(null);
  useEffect(() => {
    const tmp = new THREE.Vector3();
    function projectBodies(widthPx: number, heightPx: number): PickItem[] {
      const { scaleMode: mode } = propsRef.current;
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const items: PickItem[] = [];
      const forward = camera.getWorldDirection(new THREE.Vector3());
      for (const b of bodies) {
        const g = groups.current.get(b.id);
        if (!g) continue;
        tmp.copy(g.position);
        const dist = tmp.length();
        // 相機永遠在渲染原點：在視線方向的點積 ≤ 0 即在相機後方（不能用 project() 的 z，後方點的 z 不可靠）。
        const behind = isBehindCamera(tmp, forward);
        tmp.project(camera);
        const rPx = (radiusOf(b.id, mode) / (dist * tanHalfFov)) * (heightPx / 2);
        items.push({ id: b.id, xPx: ((tmp.x + 1) / 2) * widthPx, yPx: ((1 - tmp.y) / 2) * heightPx, radiusPx: rPx, behind });
      }
      return items;
    }
    const si = new SceneInput(gl.domElement, window, document, {
      controller,
      pick: (x, y, w, h) => pickScreen(projectBodies(w, h), x, y),
      onPick: (id) => {
        if (window.__ASTRO_DEBUG__) window.__ASTRO_DEBUG__.lastPickId = id;
        if (id) propsRef.current.onSelectBody?.(id);
      },
      onToggleOrbits: () => {
        orbitsVisible.current = !orbitsVisible.current;
      },
    });
    input.current = si;
    return () => {
      si.dispose();
      if (input.current === si) input.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, camera, controller, bodies]);

  useFrame((_, deltaSeconds) => {
    const { provider: prov, jdTdb, focusId: focus, scaleMode: mode } = propsRef.current;
    const dt = Math.min(deltaSeconds, 0.1);

    // ① float64 世界座標（ECLIPJ2000 軸向、場景單位）
    const worldEcl = allWorldPositions(prov, jdTdb, mode);
    const focusEcl = worldEcl.get(focus) ?? ZERO;
    const surface = bodies.map((b) => ({ positionUnits: worldToThree(worldEcl.get(b.id) ?? ZERO), radiusUnits: SCALE_CONFIGS[mode].radiusToUnits(b) }));

    // ② 相機（float64）
    const pose = controller.update({
      dtSeconds: dt,
      focusId: focus,
      focusPositionUnits: worldToThree(focusEcl),
      nearestSurfaceUnits: nearestSurfaceDistanceUnits(controller.fly.positionUnits, surface),
      flyInput: input.current?.flyInput() ?? {},
      boost: input.current?.boost ?? false,
    });

    // ③ camera-relative：以相機為 floating origin，經 renderSpace 唯一管線後才進入 Three.js
    const camEcl = threeAxesToEcliptic(pose.positionUnits);
    for (const b of bodies) {
      const g = groups.current.get(b.id);
      const w = worldEcl.get(b.id);
      if (!g || !w) continue;
      const p = toRenderPosition(w, camEcl);
      g.position.set(p.x, p.y, p.z);
      g.rotation.y = rotationAngleRad(b.id, jdTdb);
    }
    camera.position.set(0, 0, 0);
    const look = toRenderPosition(threeAxesToEcliptic(pose.lookAtUnits), camEcl);
    camera.lookAt(look.x, look.y, look.z);

    // ④ 軌道線：取樣（科學層 km）每 1/20 週期更新一次；每幀以 float64 扣除相機後寫入 float32
    for (const [id, o] of orbits) {
      o.line.visible = orbitsVisible.current;
      if (!orbitsVisible.current) continue;
      if (!Number.isFinite(o.sampleJdTdb) || Math.abs(jdTdb - o.sampleJdTdb) > o.periodDays / 20) {
        o.samplesKm = sampleOrbitKm(prov, id, jdTdb, o.periodDays, ORBIT_SAMPLES);
        o.sampleJdTdb = jdTdb;
      }
      const attr = o.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      o.samplesKm.forEach((km, i) => {
        const p = toRenderPosition(heliocentricIcrfToSceneWorld(km, mode), camEcl);
        arr[i * 3] = p.x;
        arr[i * 3 + 1] = p.y;
        arr[i * 3 + 2] = p.z;
      });
      attr.needsUpdate = true;
      (o.line.material as THREE.LineBasicMaterial).color.setHex(id === focus ? 0xffb703 : 0x4cc9f0);
    }

    const dbg = window.__ASTRO_DEBUG__;
    if (dbg) {
      dbg.frames += 1;
      dbg.scene = {
        mode: controller.mode,
        focusId: focus,
        scaleMode: mode,
        orbitDistanceUnits: controller.orbit.distanceUnits,
        orbitYawRad: controller.orbit.yawRad,
        orbitPitchRad: controller.orbit.pitchRad,
        panOffsetUnits: [controller.panOffsetUnits.x, controller.panOffsetUnits.y, controller.panOffsetUnits.z],
        flyPositionUnits: [controller.fly.positionUnits.x, controller.fly.positionUnits.y, controller.fly.positionUnits.z],
        bodyCount: bodies.length,
        orbitLineCount: orbits.size,
        renderPositionsUnits: Object.fromEntries(
          bodies.map((b) => {
            const g = groups.current.get(b.id);
            return [b.id, g ? ([g.position.x, g.position.y, g.position.z] as const) : null];
          }),
        ),
      };
    }
  });

  return (
    <>
      {bodies.map((body) => (
        <group
          key={body.id}
          ref={(g) => {
            if (g) groups.current.set(body.id, g);
            else groups.current.delete(body.id);
          }}
        >
          <mesh name={body.id} scale={SCALE_CONFIGS[scaleMode].radiusToUnits(body)}>
            <sphereGeometry args={[1, 48, 24]} />
            {body.kind === 'star' ? (
              <meshBasicMaterial map={textures.get(body.id) ?? null} color={body.color} />
            ) : (
              <meshStandardMaterial map={textures.get(body.id) ?? null} roughness={0.9} />
            )}
          </mesh>
          {body.kind === 'star' && <pointLight intensity={3} decay={0} />}
        </group>
      ))}
      {[...orbits.values()].map((o) => (
        <primitive key={o.line.uuid} object={o.line} />
      ))}
    </>
  );
}

/** 開發／自動化測試用：把渲染器資訊與已繪製幀數寫到 window.__ASTRO_DEBUG__（既有欄位不變，另新增選填的 `scene`）。 */
function DebugProbe() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const ctx = gl.getContext();
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && ctx instanceof WebGL2RenderingContext;
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
    window.__ASTRO_DEBUG__ = { frames: 0, renderer, isWebGL2 };
  }, [gl]);
  return null;
}

export interface SceneDebugInfo {
  mode: 'orbit' | 'free';
  focusId: BodyId;
  scaleMode: ScaleMode;
  orbitDistanceUnits: number;
  orbitYawRad: number;
  orbitPitchRad: number;
  panOffsetUnits: readonly number[];
  flyPositionUnits: readonly number[];
  bodyCount: number;
  orbitLineCount: number;
  renderPositionsUnits: Record<string, readonly number[] | null>;
}

export interface RenderDebugInfo {
  frames: number;
  renderer: string;
  isWebGL2: boolean;
  /** B 新增（選填，向後相容）：場景與相機狀態，供瀏覽器驗證使用。 */
  scene?: SceneDebugInfo;
  /** B 新增（選填）：最近一次點選的結果（null＝點在空白處）。 */
  lastPickId?: string | null;
}

declare global {
  interface Window {
    __ASTRO_DEBUG__?: RenderDebugInfo;
  }
}
