import { beforeEach, describe, expect, it } from 'vitest';
import { useExperimentGuide } from './guideStore';

/** 課程帶入的實驗引導：接續同一個實驗、不同實驗重來、重新整理後接續。 */
describe('課程實驗引導狀態', () => {
  beforeEach(() => useExperimentGuide.getState().stop());
  it('同一個實驗再開始一次會接續步驟與預測；換實驗才重來', () => {
    const g = useExperimentGuide.getState();
    g.start('EXP-M5-pressure');
    g.setStep(2);
    g.setPrediction('磁層頂會靠近地球');
    g.start('EXP-M5-pressure');
    expect(useExperimentGuide.getState()).toMatchObject({ experimentId: 'EXP-M5-pressure', step: 2, prediction: '磁層頂會靠近地球' });
    g.start('EXP-M6-aurora');
    expect(useExperimentGuide.getState()).toMatchObject({ experimentId: 'EXP-M6-aurora', step: 0, prediction: '' });
  });
  it('寫入 sessionStorage，結束後清除', () => {
    const g = useExperimentGuide.getState();
    g.start('EXP-M6-indices');
    g.setStep(1);
    expect(JSON.parse(sessionStorage.getItem('spacelab.guide.v1') ?? 'null')).toMatchObject({ experimentId: 'EXP-M6-indices', step: 1 });
    g.stop();
    expect(sessionStorage.getItem('spacelab.guide.v1')).toBeNull();
    expect(useExperimentGuide.getState().experimentId).toBeNull();
  });
  it('步驟不會是負數；預測長度有上限', () => {
    const g = useExperimentGuide.getState();
    g.start('EXP-M5-pressure');
    g.setStep(-4);
    g.setPrediction('x'.repeat(999));
    expect(useExperimentGuide.getState().step).toBe(0);
    expect(useExperimentGuide.getState().prediction.length).toBe(400);
  });
});
