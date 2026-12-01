import { describe, expect, it } from 'vitest';
import { isEditableTarget, sceneShouldHandleKey } from './inputGuards';

// 新增：「輸入框聚焦時停用 WASD」（原 PoC 沒有；與 D 的 UI 輸入框共存所必需）
describe('input guards', () => {
  it('detects editable targets', () => {
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'textarea' })).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'CANVAS' })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
  it('scene ignores WASD while typing in an input', () => {
    expect(sceneShouldHandleKey({ key: 'w', target: { tagName: 'INPUT' } })).toBe(false);
    expect(sceneShouldHandleKey({ key: 'w', target: { tagName: 'BODY' } })).toBe(true);
  });
  it('scene ignores browser shortcuts (Ctrl/Meta/Alt)', () => {
    expect(sceneShouldHandleKey({ key: 'f', ctrlKey: true })).toBe(false);
    expect(sceneShouldHandleKey({ key: 'o', metaKey: true })).toBe(false);
    expect(sceneShouldHandleKey({ key: 'd', altKey: true })).toBe(false);
  });
});
