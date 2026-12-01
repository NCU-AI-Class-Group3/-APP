import { OrbitControls, Stars } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type { BodyId } from '../core/types';
import { getMockBody, MOCK_BODIES, MOCK_STATES_J2000 } from '../data/mockBodies';
import {
  SCALE_CONFIGS,
  sceneWorldPosition,
  toRenderPosition,
  type BodyLookup,
  type ScaleMode,
} from './renderSpace';

const lookup: BodyLookup = {
  getBody: getMockBody,
  getState: (id) => {
    const s = MOCK_STATES_J2000.find((st) => st.bodyId === id);
    if (!s) throw new Error(`No state for ${id}`);
    return s;
  },
};

export interface RenderStats {
  frames: number;
  renderer: string;
  isWebGL2: boolean;
}

interface Props {
  focusId: BodyId;
  scaleMode: ScaleMode;
  onStats?: (stats: RenderStats) => void;
}

/** Phase 0 最小測試場景：Mock 天體 + 星空背景 + Floating Origin（焦點天體永遠位於原點）。 */
export function SceneCanvas({ focusId, scaleMode, onStats }: Props) {
  return (
    <Canvas
      gl={{ antialias: true, logarithmicDepthBuffer: true }}
      camera={{ near: 1e-3, far: 1e9, fov: 50, position: [0, 3, 12] }}
      data-testid="scene-canvas"
    >
      <color attach="background" args={['#05070d']} />
      <ambientLight intensity={0.08} />
      <Stars radius={5e5} depth={1e5} count={4000} factor={8000} fade />
      <Bodies focusId={focusId} scaleMode={scaleMode} />
      <CameraRig focusId={focusId} scaleMode={scaleMode} />
      <StatsProbe onStats={onStats} />
      <OrbitControls makeDefault enableDamping target={[0, 0, 0]} />
    </Canvas>
  );
}

function Bodies({ focusId, scaleMode }: { focusId: BodyId; scaleMode: ScaleMode }) {
  const cfg = SCALE_CONFIGS[scaleMode];
  const placed = useMemo(() => {
    const origin = sceneWorldPosition(focusId, scaleMode, lookup);
    return MOCK_BODIES.map((body) => {
      const p = toRenderPosition(sceneWorldPosition(body.id, scaleMode, lookup), origin);
      return { body, position: [p.x, p.y, p.z] as const, radius: cfg.radiusToUnits(body) };
    });
  }, [focusId, scaleMode, cfg]);

  return (
    <>
      {placed.map(({ body, position, radius }) => (
        <group key={body.id} position={position}>
          <mesh name={body.id}>
            <sphereGeometry args={[radius, 48, 24]} />
            {body.kind === 'star' ? (
              <meshBasicMaterial color={body.color} />
            ) : (
              <meshStandardMaterial color={body.color} roughness={0.9} />
            )}
          </mesh>
          {body.kind === 'star' && <pointLight intensity={3} decay={0} />}
        </group>
      ))}
    </>
  );
}

/** 切換焦點或尺度時，把相機放到焦點天體半徑的數倍距離。 */
function CameraRig({ focusId, scaleMode }: { focusId: BodyId; scaleMode: ScaleMode }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target?: { set: (x: number, y: number, z: number) => void }; update?: () => void } | null;
  useEffect(() => {
    const r = SCALE_CONFIGS[scaleMode].radiusToUnits(getMockBody(focusId));
    camera.position.set(r * 1.5, r * 1.2, r * 4);
    camera.lookAt(0, 0, 0);
    controls?.target?.set(0, 0, 0);
    controls?.update?.();
  }, [camera, controls, focusId, scaleMode]);
  return null;
}

function StatsProbe({ onStats }: { onStats?: (stats: RenderStats) => void }) {
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    const info = window.__ASTRO_DEBUG__;
    if (info) info.frames += 1;
  });
  useEffect(() => {
    const ctx = gl.getContext();
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && ctx instanceof WebGL2RenderingContext;
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
    window.__ASTRO_DEBUG__ = { frames: 0, renderer, isWebGL2 };
    const id = window.setInterval(() => {
      if (window.__ASTRO_DEBUG__) onStats?.({ ...window.__ASTRO_DEBUG__ });
    }, 1000);
    return () => window.clearInterval(id);
  }, [gl, onStats]);
  return null;
}

declare global {
  interface Window {
    /** 開發／自動化測試用：渲染器資訊與已繪製幀數。 */
    __ASTRO_DEBUG__?: RenderStats;
  }
}
