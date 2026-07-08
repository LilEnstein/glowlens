/**
 * Makeup state + shader params (B4). Colours are stored as hex (for the UI
 * swatches) and converted to linear-ish [0,1] rgb for the shader. Amounts are
 * 0..100. Everything is identity at amount 0. Presets (B5) carry a MakeupState.
 */
export interface MakeupState {
  lipColor: string;
  lipAmount: number;
  blushColor: string;
  blushAmount: number;
  eyeshadowColor: string;
  eyeshadowAmount: number;
  eyelinerAmount: number; // liner colour is a fixed near-black
}

export const DEFAULT_MAKEUP: MakeupState = {
  lipColor: "#c8425f",
  lipAmount: 0,
  blushColor: "#e87a8f",
  blushAmount: 0,
  eyeshadowColor: "#9a6274",
  eyeshadowAmount: 0,
  eyelinerAmount: 0,
};

export interface MakeupParams {
  lip: [number, number, number];
  lipAmt: number;
  blush: [number, number, number];
  blushAmt: number;
  shadow: [number, number, number];
  shadowAmt: number;
  linerAmt: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [1, 1, 1];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function toMakeupParams(m: MakeupState): MakeupParams {
  return {
    lip: hexToRgb(m.lipColor),
    lipAmt: m.lipAmount / 100,
    blush: hexToRgb(m.blushColor),
    blushAmt: m.blushAmount / 100,
    shadow: hexToRgb(m.eyeshadowColor),
    shadowAmt: m.eyeshadowAmount / 100,
    linerAmt: m.eyelinerAmount / 100,
  };
}
