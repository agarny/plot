import { describe, expect, it } from 'bun:test';

import {
  colorOpacity,
  DEFAULT_LINE_COLORS,
  DEFAULT_LINE_THICKNESS,
  dashPattern,
  defaultLineColor,
  isValidColor,
  LEGEND_SWATCH_WIDTH,
  LINE_TYPES,
  type LineType,
  legendLine,
  type ResolvedLineStyle,
  resetColorContext,
  resolvedLineStyle
} from './lineStyleUtils';

// defaultLineColor().

describe('defaultLineColor()', () => {
  it("uses Tableau 10's colours in turn", () => {
    expect(DEFAULT_LINE_COLORS).toHaveLength(10);
    expect(defaultLineColor(0)).toBe('#4e79a7');
    expect(defaultLineColor(1)).toBe('#f28e2b');
    expect(defaultLineColor(9)).toBe('#bab0ac');
    expect(defaultLineColor(10)).toBe('#4e79a7');
    expect(defaultLineColor(22)).toBe('#e15759');
  });
});

// isValidColor().

describe('isValidColor()', () => {
  it('accepts any non-empty colour when there is no canvas', () => {
    resetColorContext();

    expect(isValidColor('red')).toBe(true);
    expect(isValidColor('blu')).toBe(true);

    for (const color of ['', ' ', 'currentColor', ' CURRENTCOLOR ', 255, undefined, null]) {
      expect(isValidColor(color)).toBe(false);
    }
  });

  it('tries to create its canvas context only once', () => {
    // Use a fake offscreen canvas that has no 2D context, and check that we don't try to create another one.

    let nbOfCanvases = 0;

    class FakeOffscreenCanvas {
      constructor() {
        ++nbOfCanvases;
      }

      getContext(): null {
        return null;
      }
    }

    const globals = globalThis as { OffscreenCanvas?: unknown };
    const offscreenCanvas = globals.OffscreenCanvas;

    globals.OffscreenCanvas = FakeOffscreenCanvas;

    resetColorContext();

    try {
      expect(isValidColor('blu')).toBe(true);
      expect(isValidColor('red')).toBe(true);
      expect(nbOfCanvases).toBe(1);
    } finally {
      globals.OffscreenCanvas = offscreenCanvas;

      resetColorContext();
    }
  });

  it('only accepts a colour that a canvas understands when there is one', () => {
    // Use a fake canvas, which, like a real one, ignores a colour that it doesn't understand.

    const unknownColors = new Set(['blu', 'inherit', 'var(--color)']);

    class FakeOffscreenCanvas {
      getContext(): unknown {
        let fillStyle = '#000000';

        return {
          get fillStyle(): string {
            return fillStyle;
          },
          set fillStyle(value: string) {
            if (!unknownColors.has(value)) {
              fillStyle = value;
            }
          }
        };
      }
    }

    const globals = globalThis as { OffscreenCanvas?: unknown };
    const offscreenCanvas = globals.OffscreenCanvas;

    globals.OffscreenCanvas = FakeOffscreenCanvas;

    resetColorContext();

    try {
      for (const color of ['red', '#4e79a7', 'rgba(0, 0, 0, 0.5)', 'transparent', '#000000', '#ffffff']) {
        expect(isValidColor(color)).toBe(true);
      }

      for (const color of unknownColors) {
        expect(isValidColor(color)).toBe(false);
        expect(resolvedLineStyle({ color }, 2).color).toBe('#e15759');
      }

      // Check that we cache whether a colour is valid, i.e. that we don't check it again with our canvas.

      unknownColors.delete('blu');

      expect(isValidColor('blu')).toBe(false);

      // Check that we forget whether the colours that we have checked are valid once we have checked too many of them
      // (i.e. 1,000), i.e. that we check them again with our canvas.

      for (let i = 0; i < 1000; ++i) {
        isValidColor(`rgb(${i % 256}, ${Math.floor(i / 256)}, 0)`);
      }

      expect(isValidColor('blu')).toBe(true);
    } finally {
      globals.OffscreenCanvas = offscreenCanvas;

      resetColorContext();
    }
  });
});

// resolvedLineStyle().

describe('resolvedLineStyle()', () => {
  it('uses a solid line of a default colour and of the default thickness by default', () => {
    const DEFAULT_STYLE: ResolvedLineStyle = { type: 'solid', color: '#f28e2b', thickness: DEFAULT_LINE_THICKNESS };

    expect(resolvedLineStyle(undefined, 1)).toEqual(DEFAULT_STYLE);
    expect(resolvedLineStyle({}, 1)).toEqual(DEFAULT_STYLE);
  });

  it('uses what the style specifies', () => {
    expect(resolvedLineStyle({ type: 'dashDot', color: 'rgba(0, 0, 0, 0.5)', thickness: 0.5 }, 0)).toEqual({
      type: 'dashDot',
      color: 'rgba(0, 0, 0, 0.5)',
      thickness: 0.5
    });

    for (const type of LINE_TYPES) {
      expect(resolvedLineStyle({ type }, 0).type).toBe(type);
    }
  });

  it('ignores what is not valid', () => {
    for (const thickness of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '3' as unknown as number]) {
      expect(resolvedLineStyle({ thickness }, 0).thickness).toBe(DEFAULT_LINE_THICKNESS);
    }

    for (const color of ['', ' ', 255 as unknown as string]) {
      expect(resolvedLineStyle({ color }, 2).color).toBe('#e15759');
    }

    expect(resolvedLineStyle({ type: 'dashed' as LineType }, 0).type).toBe('solid');
  });
});

// dashPattern().

describe('dashPattern()', () => {
  it('has no dash pattern for a line that is not dashed', () => {
    expect(dashPattern('solid', 2)).toEqual([]);
    expect(dashPattern('none', 2)).toEqual([]);
  });

  it('uses dash patterns in units of the thickness of the line', () => {
    expect(dashPattern('dash', 2)).toEqual([8, 4]);
    expect(dashPattern('dot', 2)).toEqual([2, 4]);
    expect(dashPattern('dashDot', 2)).toEqual([8, 4, 2, 4]);
    expect(dashPattern('dashDotDot', 3)).toEqual([12, 6, 3, 6, 3, 6]);
  });

  it('uses units of at least two pixels', () => {
    expect(dashPattern('dashDot', 0.5)).toEqual([8, 4, 2, 4]);
    expect(dashPattern('dash', 1)).toEqual([8, 4]);
  });

  it('scales the dash pattern', () => {
    expect(dashPattern('dash', 2, 1.5)).toEqual([12, 6]);
    expect(dashPattern('dot', 0.5, 2)).toEqual([4, 8]);
  });
});

// legendLine().

describe('legendLine()', () => {
  it('has no line for a line of type none', () => {
    expect(legendLine('none', 2)).toBeUndefined();
  });

  it('has a solid line with round ends that fit in our legend swatch', () => {
    expect(legendLine('solid', 2)).toEqual({ x1: 1.5, x2: LEGEND_SWATCH_WIDTH - 1.5, thickness: 3, dash: [] });
  });

  it('has a dashed line that starts and ends with a dash or a dot, which span our legend swatch and are all drawn', () => {
    for (const type of ['dash', 'dot', 'dashDot', 'dashDotDot'] as const) {
      for (const thickness of [0.5, 1, 2, 3, 10]) {
        const line = legendLine(type, thickness);
        const dash = line?.dash ?? [];

        expect(line?.x1).toBe(0.5 * (line?.thickness ?? 0));
        expect(line?.x2).toBe(LEGEND_SWATCH_WIDTH);
        expect(dash.length % 2).toBe(0);
        expect(dash.at(-1)).toBe(LEGEND_SWATCH_WIDTH);
        expect(dash.slice(0, -1).reduce((total: number, length: number) => total + length, 0)).toBeCloseTo(
          LEGEND_SWATCH_WIDTH - (line?.thickness ?? 0)
        );
        expect(Math.min(...dash)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('has a dashed line with symmetric dashes and dots', () => {
    expect(legendLine('dash', 2)?.dash).toEqual([5.5, 5.25, 5.5, 5.25, 5.5, LEGEND_SWATCH_WIDTH]);
    expect(legendLine('dashDot', 2)?.dash).toEqual([8.25, 5.25, 0, 5.25, 8.25, LEGEND_SWATCH_WIDTH]);
    expect(legendLine('dashDotDot', 2)?.dash).toEqual([5.625, 5.25, 0, 5.25, 0, 5.25, 5.625, LEGEND_SWATCH_WIDTH]);
  });

  it('has a dot line with round dots, which are not too small', () => {
    expect(legendLine('dot', 2)?.dash).toEqual([0, 5.4, 0, 5.4, 0, 5.4, 0, 5.4, 0, 5.4, 0, LEGEND_SWATCH_WIDTH]);
    expect(legendLine('dot', 0.5)?.dash[0]).toBe(0.75);
  });

  it('has a dash-dot-dot line with dashes that are about twice as long as its dots', () => {
    const line = legendLine('dashDotDot', 10);

    expect(((line?.dash[0] ?? 0) + (line?.thickness ?? 0)) / (line?.thickness ?? 1)).toBeGreaterThan(2);
  });

  it('has a limited thickness', () => {
    expect(legendLine('solid', 1)?.thickness).toBe(1.5);
    expect(legendLine('dot', 10)?.thickness).toBe(3.5);
  });
});

// colorOpacity().

describe('colorOpacity()', () => {
  it('returns a colour without any transparency as is', () => {
    expect(colorOpacity('#1f77b4')).toEqual(['#1f77b4', 1]);
    expect(colorOpacity('red')).toEqual(['red', 1]);
    expect(colorOpacity('rgb(31, 119, 180)')).toEqual(['rgb(31, 119, 180)', 1]);
    expect(colorOpacity('hsl(120 50% 50%)')).toEqual(['hsl(120 50% 50%)', 1]);
  });

  it('splits #RGBA and #RRGGBBAA colours', () => {
    expect(colorOpacity('#1f77b480')).toEqual(['#1f77b4', 128 / 255]);
    expect(colorOpacity('#F008')).toEqual(['#FF0000', 136 / 255]);
  });

  it('splits rgba() colours with commas, like a canvas serialises them', () => {
    expect(colorOpacity('rgba(31, 119, 180, 0.5)')).toEqual(['rgb(31, 119, 180)', 0.5]);
    expect(colorOpacity(' rgba(31,119,180,25%) ')).toEqual(['rgb(31, 119, 180)', 0.25]);
    expect(colorOpacity('rgb(31, 119, 180, 0.2)')).toEqual(['rgb(31, 119, 180)', 0.2]);
  });

  it('splits colours with a slash and an alpha value', () => {
    expect(colorOpacity('rgb(31 119 180 / 50%)')).toEqual(['rgb(31 119 180)', 0.5]);
    expect(colorOpacity('oklch(0.6 0.1 240 / 0.3)')).toEqual(['oklch(0.6 0.1 240)', 0.3]);
  });

  it('splits the transparent colour', () => {
    expect(colorOpacity('transparent')).toEqual(['#000000', 0]);
  });

  it('limits the opacity, and ignores an alpha value that is not valid', () => {
    expect(colorOpacity('rgba(0, 0, 0, 2)')).toEqual(['rgb(0, 0, 0)', 1]);
    expect(colorOpacity('rgba(0, 0, 0, -1)')).toEqual(['rgb(0, 0, 0)', 0]);
    expect(colorOpacity('rgba(0, 0, 0, none)')).toEqual(['rgb(0, 0, 0)', 1]);
  });
});
