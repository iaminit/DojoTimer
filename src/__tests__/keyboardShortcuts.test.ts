import { describe, expect, it } from 'vitest';
import {
  isElementVisibleForFocus,
  isFocusableDomElement,
  type FocusableElement,
} from '../hooks/useDialogFocusTrap';
import {
  cycleDialogFocusIndex,
  shouldTriggerTimerSpaceShortcut,
} from '../utils/keyboardShortcuts';

describe('keyboardShortcuts utilities', () => {
  it('guards global Space shortcut to clean single-press timer interactions only', () => {
    const valid = {
      screen: 'TIMER',
      code: 'Space',
      repeat: false,
      isFormField: false,
      hasOpenDialog: false,
      isInteractiveControl: false,
    };

    expect(shouldTriggerTimerSpaceShortcut(valid)).toBe(true);
    expect(shouldTriggerTimerSpaceShortcut({ ...valid, screen: 'SETUP' })).toBe(false);
    expect(shouldTriggerTimerSpaceShortcut({ ...valid, code: 'Enter' })).toBe(false);
    expect(shouldTriggerTimerSpaceShortcut({ ...valid, repeat: true })).toBe(false);
    expect(shouldTriggerTimerSpaceShortcut({ ...valid, isFormField: true })).toBe(false);
    expect(shouldTriggerTimerSpaceShortcut({ ...valid, hasOpenDialog: true })).toBe(false);
    expect(shouldTriggerTimerSpaceShortcut({ ...valid, isInteractiveControl: true })).toBe(false);
  });

  it('cycles dialog focus indices cleanly forward, backward, and with wrap-around', () => {
    expect(cycleDialogFocusIndex(0, 0, false)).toBe(-1);
    expect(cycleDialogFocusIndex(0, 1, false)).toBe(0);
    expect(cycleDialogFocusIndex(0, 1, true)).toBe(0);

    expect(cycleDialogFocusIndex(0, 3, false)).toBe(1);
    expect(cycleDialogFocusIndex(2, 3, false)).toBe(0);
    expect(cycleDialogFocusIndex(0, 3, true)).toBe(2);
    expect(cycleDialogFocusIndex(2, 3, true)).toBe(1);

    expect(cycleDialogFocusIndex(-1, 3, false)).toBe(0);
    expect(cycleDialogFocusIndex(-1, 3, true)).toBe(2);
    expect(cycleDialogFocusIndex(5, 3, false)).toBe(0);
  });

  it('recognizes both HTML and SVG focusable elements (such as rotary wheel hotspots)', () => {
    const svgHotspot = {
      focus: () => {},
      hasAttribute: () => false,
      getAttribute: () => null,
      getClientRects: () => [{ width: 24, height: 24 }],
    } as unknown as FocusableElement;

    const ariaHiddenSvg = {
      focus: () => {},
      hasAttribute: () => false,
      getAttribute: (name: string) => (name === 'aria-hidden' ? 'true' : null),
      getClientRects: () => [{ width: 24, height: 24 }],
    } as unknown as FocusableElement;

    expect(isFocusableDomElement(null)).toBe(false);
    expect(isFocusableDomElement(svgHotspot)).toBe(true);
    expect(isElementVisibleForFocus(svgHotspot)).toBe(true);
    expect(isElementVisibleForFocus(ariaHiddenSvg)).toBe(false);
  });
});
