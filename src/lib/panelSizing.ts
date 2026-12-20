export const MIN_RIGHT_PANEL_WIDTH = 260;
export const MAX_RIGHT_PANEL_WIDTH = 520;
export const DEFAULT_RIGHT_PANEL_WIDTH = 318;
export const RIGHT_PANEL_WIDTH_STORAGE_KEY = "a2e-flow:right-panel-width";

export function clampRightPanelWidth(width: number): number {
  return Math.min(MAX_RIGHT_PANEL_WIDTH, Math.max(MIN_RIGHT_PANEL_WIDTH, Math.round(width)));
}
