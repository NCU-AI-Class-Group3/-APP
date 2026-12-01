import { OrbitControls, Stars } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { SceneViewProps } from '../contracts/scene';
import type { BodyId } from '../core/types';
import { SCALE_CONFIGS, sceneWorldPosition, toRenderPosition, type BodyLookup, type ScaleMode } from './renderSpace';

/**
 * 3D 場景（負責人：B）。輸入介面見 contracts/scene.ts。
 * Phase 0 為最小測試場景：天體球體 + 星空 + Floating Origin（焦點天體永遠位於原點）。
 */
export function SceneCanvas({ provider, jdTdb, focusId, scaleMode, onSelectBody }: SceneViewProps) {
  return (
    <Canvas
      gl={{ antialias: true, logarithmicDepthBuffer: true }}
      camera={{ near: 1e-3, far: 1e9, fov: 50, position: [0, 3, 12] }}
      data-testid="scene-canvas"
    >
      <color attach="background" args={['#05070d']} />
      <ambientLight intensity={0.08} />
      <Stars radius={5e5} depth={1e5} count={4000} factor={8000} fade />
      <Bodies provider={provider} jdTdb={jdTdb} focusId={focusId} scaleMode={scaleMode} onSelectBody={onSelectBody} />
      <CameraRig provider={provider} focusId={focusId} scaleMode={scaleMode} />
      <DebugProbe />
      <OrbitControls makeDefault enableDamping target={[0, 0, 0]} />
    </Canvas>
  );
}

function Bodies({ provider, jdTdb, focusId, scaleMode, onSelectBody }: SceneViewProps) {
  const cfg = SCALE_CONFIGS[scaleMode];
  const placed = useMemo(() => {
    const lookup: BodyLookup = {
      getBody: (id) => provider.getBody(id),
      getState: (id) => provider.getState(id, jdTdb),
    };
    const origin = sceneWorldPosition(focusId, scaleMode, lookup);
    return provider.listBodies().map((body) => {
      const p = toRenderPosition(sceneWorldPosition(body.id, scaleMode, lookup), origin);
      return { body, position: [p.x, p.y, p.z] as const, radius: cfg.radiusToUnits(body) };
    });
  }, [provider, jdTdb, focusId, scaleMode, cfg]);

  return (
    <>
      {placed.map(({ body, position, radius }) => (
        <group key={body.id} position={position}>
          <mesh
            name={body.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectBody?.(body.id);
            }}
          >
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
function CameraRig({ provider, focusId, scaleMode }: { provider: EphemerisProvider; focusId: BodyId; scaleMode: ScaleMode }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as { target?: { set: (x: number, y: number, z: number) => void }; update?: () => void } | null;
  useEffect(() => {
    const r = SCALE_CONFIGS[scaleMode].radiusToUnits(provider.getBody(focusId));
    camera.position.set(r * 1.5, r * 1.2, r * 4);
    camera.lookAt(0, 0, 0);
    controls?.target?.set(0, 0, 0);
    controls?.update?.();
  }, [camera, controls, provider, focusId, scaleMode]);
  return null;
}

/** 開發／自動化測試用：把渲染器資訊與已繪製幀數寫到 window.__ASTRO_DEBUG__。 */
function DebugProbe() {
  const gl = useThree((s) => s.gl);
  useFrame(() => {
    if (window.__ASTRO_DEBUG__) window.__ASTRO_DEBUG__.frames += 1;
  });
  useEffect(() => {
    const ctx = gl.getContext();
    const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && ctx instanceof WebGL2RenderingContext;
    const ext = ctx.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(ctx.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : ctx.RENDERER));
    window.__ASTRO_DEBUG__ = { frames: 0, renderer, isWebGL2 };
  }, [gl]);
  return null;
}

export interface RenderDebugInfo {
  frames: number;
  renderer: string;
  isWebGL2: boolean;
}

declare global {
  interface Window {
    __ASTRO_DEBUG__?: RenderDebugInfo;
  }
}
