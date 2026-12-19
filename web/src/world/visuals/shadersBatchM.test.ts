import { describe, expect, it } from 'vitest';
import { GAS_FRAG, RING_FRAG, ROCKY_FRAG } from './shaders';
import { SUN_FRAGMENT } from '../../render/visuals/sunShaders';
import { ATMO_MARCH_FRAGMENT } from '../../render/visuals/sunAtmosphereShaders';

/**
 * Batch M 的渲染缺陷是 GPU 上的取樣／微分問題，jsdom 無法重現畫面；
 * 這裡只鎖定「造成缺陷的寫法不會回來」的原始碼結構，視覺結果另見 batch-m-evidence 的同視角對照圖。
 */
describe('Batch M：shader 結構回歸防護', () => {
  it('M-02 土星環影：uRingMap 的取樣不在依 rr 判斷的條件分支內', () => {
    expect(GAS_FRAG).not.toMatch(/if\s*\(\s*rr\s*>\s*uRing\.x[^}]*texture2D\(\s*uRingMap/s);
    expect(GAS_FRAG).toContain('texture2D(uRingMap, vec2(clamp(xR,0.0,1.0),0.5))');
  });

  it('M-03 環：貼圖取樣與微分在 discard 之前；細紋與顆粒依像素足跡淡入', () => {
    const sample = RING_FRAG.indexOf('texture2D(uRingMap');
    const discard = RING_FRAG.indexOf(') discard;'); // 陳述式本身（註解裡也有 discard 一詞）
    expect(sample).toBeGreaterThan(0);
    expect(sample).toBeLessThan(discard);
    expect(RING_FRAG.indexOf('fwidth(rr)')).toBeLessThan(discard);
    expect(RING_FRAG).toMatch(/fine = mix\(1\.0,[^;]*smoothstep\([^)]*fwRr\)/);
  });

  it('M-01 岩質天體：貼圖高度不再以螢幕空間微分求梯度；程序化坑洞逐層有各自的門檻', () => {
    expect(ROCKY_FRAG).not.toMatch(/bumpNormal\([^;]*uBump/);
    expect(ROCKY_FRAG).toContain('vEastW');
    for (const w of ['w1', 'w2', 'w3']) expect(ROCKY_FRAG).toMatch(new RegExp(`float ${w} = uDetail\\*\\(1\\.0-smoothstep\\(`));
    // 三層門檻遞減：頻率越高，需要越小的像素足跡
    const th = [...ROCKY_FRAG.matchAll(/float w[123] = uDetail\*\(1\.0-smoothstep\(([\d.]+),([\d.]+),foot\)\)/g)].map((m) => Number(m[2]));
    expect(th).toHaveLength(3);
    expect(th[0]!).toBeGreaterThan(th[1]!);
    expect(th[1]!).toBeGreaterThan(th[2]!);
  });

  it('M-04 光球：高畫質走尺度階梯，低畫質保留原本的淡出行為', () => {
    expect(SUN_FRAGMENT).toMatch(/if \(uCellLayers >= 2\) \{[\s\S]*exp2\(-k0\)[\s\S]*\} else \{[\s\S]*lodW\(gf \* fw \* 0\.9\)/);
  });

  it('M-05／V-01 太陽大氣：白光暗條吸收比例為常數且小於 1；內冕細絲以位置角取樣', () => {
    const m = /const float FILAMENT_WHITE_LIGHT = ([\d.]+);/.exec(ATMO_MARCH_FRAGMENT);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThan(0);
    expect(Number(m![1])).toBeLessThan(0.5);
    expect(ATMO_MARCH_FRAGMENT).toContain('innerShape(paDir * 1.08, 1.08, lodRep)');
    expect(ATMO_MARCH_FRAGMENT).not.toContain('innerShape(tangentDir * 1.08');
  });
});
