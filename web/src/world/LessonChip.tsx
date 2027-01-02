import { useExperimentGuide } from '../spacelab/education/guideStore';
import { useRouteStore } from '../spacelab/routeStore';

/** 從課程實驗帶到主世界時的返回列：步驟與預測都還在，按下去回到同一個實驗頁。 */
export function LessonChip() {
  const id = useExperimentGuide((s) => s.experimentId);
  const step = useExperimentGuide((s) => s.step);
  const page = useRouteStore((s) => s.page);
  if (!id || page !== null) return null;
  const back = async (): Promise<void> => {
    const { bindingFor } = await import('../spacelab/education/registry');
    useRouteStore.getState().open(bindingFor(id)?.page ?? 'courses');
  };
  return (
    <button type="button" className="wh-toggle" style={{ marginRight: 8 }} onClick={() => void back()} data-testid="lesson-return">↩ 回到課程實驗（第 {step + 1} 步）</button>
  );
}
