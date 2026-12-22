import { describe, expect, it } from 'bun:test';

import { LEGEND_SWATCH_HEIGHT, LEGEND_SWATCH_WIDTH, type LineType, type ResolvedLineStyle } from './lineStyleUtils';
import {
  addMarker,
  DEFAULT_MARKER_LINE_THICKNESS,
  DEFAULT_MARKER_SIZE,
  isOpenMarker,
  LEGEND_MARKER_MAX_SIZE,
  legendMarker,
  MARKER_TYPES,
  MarkerGrid,
  type MarkerPath,
  type MarkerStyle,
  type MarkerType,
  markerColor,
  markerDrawing,
  markerPadding,
  markerPathData,
  type ResolvedMarkerStyle,
  resolvedMarkerStyle,
  traceColor
} from './markerStyleUtils';

const RED = '#ff0000';
const BLUE = '#0000ff';

const style = (markerStyle: MarkerStyle): ResolvedMarkerStyle => resolvedMarkerStyle(markerStyle, RED);

// resolvedMarkerStyle().

describe('resolvedMarkerStyle()', () => {
  it('uses a circle of the default size, in the given colour, and with no outline by default', () => {
    const DEFAULT_STYLE: ResolvedMarkerStyle = {
      type: 'circle',
      size: DEFAULT_MARKER_SIZE,
      fill: RED,
      lineColor: RED,
      lineThickness: 0,
      isDefault: true
    };

    expect(resolvedMarkerStyle(undefined, RED)).toEqual(DEFAULT_STYLE);
    expect(resolvedMarkerStyle({}, RED)).toEqual({ ...DEFAULT_STYLE, isDefault: false });
  });

  it('uses an outline of the default thickness by default, unless it has the same colour as the fill', () => {
    expect(style({ fill: 'transparent' }).lineThickness).toBe(DEFAULT_MARKER_LINE_THICKNESS);
    expect(style({ lineColor: BLUE }).lineThickness).toBe(DEFAULT_MARKER_LINE_THICKNESS);
    expect(style({ type: 'xCross' }).lineThickness).toBe(DEFAULT_MARKER_LINE_THICKNESS);
    expect(style({ type: 'square', fill: BLUE, lineColor: BLUE }).lineThickness).toBe(0);
  });

  it('uses what the style specifies', () => {
    expect(
      resolvedMarkerStyle({ type: 'star', size: 12, fill: 'transparent', lineColor: BLUE, lineThickness: 0 }, RED)
    ).toEqual({ type: 'star', size: 12, fill: 'transparent', lineColor: BLUE, lineThickness: 0, isDefault: false });
  });

  it('ignores what the style specifies but is not valid', () => {
    expect(
      resolvedMarkerStyle(
        {
          type: 'unknown' as MarkerType,
          size: 0,
          fill: ' ',
          lineColor: 42 as unknown as string,
          lineThickness: -1
        },
        RED
      )
    ).toEqual({
      type: 'circle',
      size: DEFAULT_MARKER_SIZE,
      fill: RED,
      lineColor: RED,
      lineThickness: 0,
      isDefault: false
    });
    expect(
      resolvedMarkerStyle({ size: Number.POSITIVE_INFINITY, fill: BLUE, lineThickness: Number.NaN }, RED)
    ).toMatchObject({
      size: DEFAULT_MARKER_SIZE,
      lineThickness: DEFAULT_MARKER_LINE_THICKNESS
    });
  });
});

// isOpenMarker(), markerColor(), and traceColor().

describe('isOpenMarker()', () => {
  it('only considers markers that are made of lines as open', () => {
    expect(MARKER_TYPES.filter(isOpenMarker)).toEqual(['xCross', 'plus', 'star', 'hDash', 'vDash']);
  });
});

describe('markerColor()', () => {
  it('uses the fill of a marker that has one', () => {
    expect(markerColor(style({ fill: BLUE }))).toBe(BLUE);
    expect(markerColor(style({ fill: BLUE, lineColor: '#00ff00' }))).toBe(BLUE);
  });

  it('uses the outline colour of a marker that has no fill or a transparent one', () => {
    expect(markerColor(style({ type: 'plus', fill: BLUE }))).toBe(RED);
    expect(markerColor(style({ fill: 'transparent' }))).toBe(RED);
    expect(markerColor(style({ fill: '#0000ff00', lineColor: BLUE }))).toBe(BLUE);
  });
});

describe('traceColor()', () => {
  const line = (type: LineType, color: string): ResolvedLineStyle => ({ type, color, thickness: 2 });

  it('uses the colour of the line of a trace that can be seen', () => {
    expect(traceColor(line('solid', BLUE), style({}))).toBe(BLUE);
    expect(traceColor(line('dash', '#0000ff80'), style({}))).toBe('#0000ff80');
    expect(traceColor(line('solid', BLUE), undefined)).toBe(BLUE);
  });

  it('uses the colour of the markers of a trace whose line has no type or is fully transparent', () => {
    expect(traceColor(line('none', BLUE), style({}))).toBe(RED);
    expect(traceColor(line('solid', '#00000000'), style({}))).toBe(RED);
    expect(traceColor(line('solid', 'transparent'), style({ fill: 'transparent', lineColor: BLUE }))).toBe(BLUE);
    expect(traceColor(undefined, style({}))).toBe(RED);
  });

  it('uses the colour of the line of a trace that has no markers, even if it cannot be seen', () => {
    expect(traceColor(line('none', BLUE), undefined)).toBe(BLUE);
    expect(traceColor(line('solid', 'transparent'), undefined)).toBe('transparent');
    expect(traceColor(undefined, undefined)).toBe('transparent');
  });
});

// markerPadding().

describe('markerPadding()', () => {
  it('pads by more than half the size of a marker, but by at least 3 pixels', () => {
    expect(markerPadding(style({}))).toBe(3.75);
    expect(markerPadding(style({ size: 16 }))).toBe(10);
    expect(markerPadding(style({ size: 2 }))).toBe(3);
    expect(markerPadding(style({ type: 'none', size: 16 }))).toBe(10);
  });

  it('pads by at least how far a marker reaches from its point, e.g. because of a thick outline', () => {
    expect(markerPadding(style({ fill: 'transparent', lineThickness: 10 }))).toBe(18);
    expect(markerPadding(style({ type: 'plus', size: 4, lineThickness: 4 }))).toBe(8);
    expect(markerPadding(style({ lineThickness: 4 }))).toBe(9);
  });
});

// markerDrawing().

describe('markerDrawing()', () => {
  it("doesn't draw a marker of type none, of no size, or with neither a fill nor an outline", () => {
    expect(markerDrawing(style({ type: 'none' }))).toBeUndefined();
    expect(markerDrawing(style({}), 1, 0)).toBeUndefined();
    expect(markerDrawing(style({}), 1, Number.NaN)).toBeUndefined();
    expect(markerDrawing(style({ type: 'plus', lineThickness: 0 }))).toBeUndefined();
    expect(markerDrawing(style({ fill: 'transparent', lineColor: 'transparent' }))).toBeUndefined();
    expect(markerDrawing(style({ fill: 'transparent', lineThickness: 0 }))).toBeUndefined();
  });

  it('fills a marker which fill and outline have the same colour, grown by half the thickness of its outline', () => {
    expect(markerDrawing(style({ lineThickness: 1 }))).toEqual({
      type: 'circle',
      half: 3,
      grow: 0.5,
      fill: RED,
      stroke: undefined,
      lineWidth: 0,
      reach: 4.5
    });
    expect(markerDrawing(style({ size: 10, lineThickness: 2 }), 2)).toEqual({
      type: 'circle',
      half: 10,
      grow: 2,
      fill: RED,
      stroke: undefined,
      lineWidth: 0,
      reach: 16
    });
    expect(markerDrawing(style({ lineThickness: 0 }))).toEqual({
      type: 'circle',
      half: 3,
      grow: 0,
      fill: RED,
      stroke: undefined,
      lineWidth: 0,
      reach: 3
    });
  });

  it('only fills a marker which outline has no thickness', () => {
    expect(markerDrawing(style({ lineColor: BLUE, lineThickness: 0 }))).toEqual({
      type: 'circle',
      half: 3,
      grow: 0,
      fill: RED,
      stroke: undefined,
      lineWidth: 0,
      reach: 3
    });
  });

  it('centres the outline of a marker on the edge of its shape', () => {
    expect(markerDrawing(style({ type: 'square', size: 10, lineColor: BLUE, lineThickness: 2 }))).toEqual({
      type: 'square',
      half: 5,
      grow: 0,
      fill: RED,
      stroke: BLUE,
      lineWidth: 2,
      reach: 8
    });
    expect(markerDrawing(style({ type: 'diamond', size: 10, fill: 'transparent', lineThickness: 2 }))).toEqual({
      type: 'diamond',
      half: 5,
      grow: 0,
      fill: undefined,
      stroke: RED,
      lineWidth: 2,
      reach: 8
    });
  });

  it('draws the lines of an open marker across its full size, without a fill', () => {
    expect(markerDrawing(style({ type: 'xCross', size: 10, fill: BLUE, lineThickness: 2 }))).toEqual({
      type: 'xCross',
      half: 5,
      grow: 0,
      fill: undefined,
      stroke: RED,
      lineWidth: 2,
      reach: 8
    });
    expect(markerDrawing(style({ type: 'plus', lineThickness: 3 }))).toMatchObject({ grow: 0, stroke: RED });
  });

  it('scales a marker and keeps the thickness of its outline in proportion to its size', () => {
    expect(markerDrawing(style({ size: 10, lineColor: BLUE, lineThickness: 2 }), 2)).toEqual({
      type: 'circle',
      half: 10,
      grow: 0,
      fill: RED,
      stroke: BLUE,
      lineWidth: 4,
      reach: 16
    });
    expect(markerDrawing(style({ size: 10, lineColor: BLUE, lineThickness: 2 }), 1, 5)).toEqual({
      type: 'circle',
      half: 2.5,
      grow: 0,
      fill: RED,
      stroke: BLUE,
      lineWidth: 1,
      reach: 4
    });
  });

  it("doesn't limit the thickness of an outline", () => {
    expect(markerDrawing(style({ type: 'plus', size: 4, lineThickness: 10 }))).toMatchObject({
      half: 2,
      lineWidth: 10
    });
  });
});

// addMarker() and markerPathData().

interface PathCall {
  name: keyof MarkerPath;
  args: number[];
}

const pathCalls = (
  type: Exclude<MarkerType, 'none'>,
  x: number,
  y: number,
  half: number,
  grow: number = 0
): PathCall[] => {
  const calls: PathCall[] = [];
  const call =
    (name: keyof MarkerPath) =>
    (...args: number[]): void => {
      calls.push({ name, args });
    };

  addMarker(
    { moveTo: call('moveTo'), lineTo: call('lineTo'), arc: call('arc'), closePath: call('closePath') },
    type,
    x,
    y,
    half,
    grow
  );

  return calls;
};

const DRAWN_MARKER_TYPES = MARKER_TYPES.filter((type: MarkerType) => type !== 'none') as Exclude<MarkerType, 'none'>[];

describe('addMarker()', () => {
  it('draws a marker (other than a circle) centred on its point and within its size', () => {
    for (const type of DRAWN_MARKER_TYPES.filter((type: MarkerType) => type !== 'circle')) {
      const points = pathCalls(type, 10, 20, 3)
        .filter((call: PathCall) => call.name === 'moveTo' || call.name === 'lineTo')
        .map((call: PathCall) => call.args);
      const xs = points.map((point: number[]) => point[0] ?? 0);
      const ys = points.map((point: number[]) => point[1] ?? 0);

      expect(Math.min(...xs)).toBeGreaterThanOrEqual(7);
      expect(Math.max(...xs)).toBeLessThanOrEqual(13);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(17);
      expect(Math.max(...ys)).toBeLessThanOrEqual(23);
      expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(20);
      expect(Math.min(...ys) + Math.max(...ys)).toBeCloseTo(40);
    }
  });

  it('draws the shapes that can be filled as closed shapes', () => {
    for (const type of DRAWN_MARKER_TYPES.filter((type: MarkerType) => !isOpenMarker(type) && type !== 'circle')) {
      const calls = pathCalls(type, 0, 0, 1);

      expect(calls[0]?.name).toBe('moveTo');
      expect(calls.slice(1, -1).every((call: PathCall) => call.name === 'lineTo')).toBe(true);
      expect(calls.at(-1)?.name).toBe('closePath');
    }
  });

  it('draws a circle as a full arc from its rightmost point', () => {
    expect(pathCalls('circle', 10, 20, 3)).toEqual([
      { name: 'moveTo', args: [13, 20] },
      { name: 'arc', args: [10, 20, 3, 0, 2 * Math.PI] },
      { name: 'closePath', args: [] }
    ]);
  });

  it('grows a shape that can be filled by moving its edges outwards, with sharp corners', () => {
    expect(pathCalls('circle', 10, 20, 3, 1)).toEqual([
      { name: 'moveTo', args: [14, 20] },
      { name: 'arc', args: [10, 20, 4, 0, 2 * Math.PI] },
      { name: 'closePath', args: [] }
    ]);

    const vertices = (type: Exclude<MarkerType, 'none'>, grow: number): number[][] =>
      pathCalls(type, 0, 0, 3, grow)
        .filter((call: PathCall) => call.name !== 'closePath')
        .map((call: PathCall) => call.args);

    for (const type of DRAWN_MARKER_TYPES.filter((type: MarkerType) => !isOpenMarker(type) && type !== 'circle')) {
      const shape = vertices(type, 0);
      const grownShape = vertices(type, 0.5);

      expect(grownShape).toHaveLength(shape.length);

      shape.forEach((from: number[], index: number) => {
        // Each grown edge is parallel to its original edge, and half a unit away from it, on its outer side.

        const to = shape[(index + 1) % shape.length] ?? [];
        const grownFrom = grownShape[index] ?? [];
        const grownTo = grownShape[(index + 1) % grownShape.length] ?? [];
        const dx = (to[0] ?? 0) - (from[0] ?? 0);
        const dy = (to[1] ?? 0) - (from[1] ?? 0);
        const length = Math.hypot(dx, dy);
        const distance = (point: number[]): number =>
          (dy * ((point[0] ?? 0) - (from[0] ?? 0)) - dx * ((point[1] ?? 0) - (from[1] ?? 0))) / length;

        expect(distance(grownFrom)).toBeCloseTo(0.5);
        expect(distance(grownTo)).toBeCloseTo(0.5);
      });
    }

    expect(vertices('square', 1)).toEqual([
      [-4, -4],
      [4, -4],
      [4, 4],
      [-4, 4]
    ]);
    expect(vertices('xCross', 1)).toEqual(vertices('xCross', 0));
  });

  it('draws an open marker as separate lines', () => {
    const nbOfLines = (type: Exclude<MarkerType, 'none'>): number =>
      pathCalls(type, 0, 0, 1).filter((call: PathCall) => call.name === 'moveTo').length;

    expect(nbOfLines('xCross')).toBe(2);
    expect(nbOfLines('plus')).toBe(2);
    expect(nbOfLines('star')).toBe(4);
    expect(nbOfLines('hDash')).toBe(1);
    expect(nbOfLines('vDash')).toBe(1);
    expect(pathCalls('star', 0, 0, 1).some((call: PathCall) => call.name === 'closePath')).toBe(false);
  });
});

describe('markerPathData()', () => {
  it('returns the SVG path data of a marker', () => {
    expect(markerPathData('square', 0, 0, 1)).toBe('M-1 -1L1 -1L1 1L-1 1Z');
    expect(markerPathData('circle', 10, 20, 3)).toBe('M13 20A3 3 0 1 0 7 20A3 3 0 1 0 13 20Z');
    expect(markerPathData('hDash', 0, 0, 1 / 3)).toBe('M-0.333 0L0.333 0');
    expect(markerPathData('square', 0, 0, 1, 1)).toBe('M-2 -2L2 -2L2 2L-2 2Z');
  });
});

// legendMarker().

describe('legendMarker()', () => {
  it("doesn't have a marker if its trace has none", () => {
    expect(legendMarker(undefined)).toBeUndefined();
    expect(legendMarker(style({ type: 'none' }))).toBeUndefined();
  });

  it('has a marker in the middle of the legend swatch', () => {
    const X = 0.5 * LEGEND_SWATCH_WIDTH;
    const Y = 0.5 * LEGEND_SWATCH_HEIGHT;

    expect(legendMarker(style({}))).toEqual({
      path: markerPathData('circle', X, Y, 3),
      fill: RED,
      stroke: undefined,
      lineWidth: 0
    });
    expect(legendMarker(style({ type: 'plus', size: 8, lineThickness: 2 }))).toEqual({
      path: markerPathData('plus', X, Y, 4),
      fill: undefined,
      stroke: RED,
      lineWidth: 2
    });
  });

  it('has a marker that is no bigger than what fits in the legend swatch, outline included', () => {
    const SIZE = 40 * (LEGEND_MARKER_MAX_SIZE / 48);

    expect(legendMarker(style({ type: 'square', size: 40, lineColor: BLUE, lineThickness: 8 }))).toEqual({
      path: markerPathData('square', 0.5 * LEGEND_SWATCH_WIDTH, 0.5 * LEGEND_SWATCH_HEIGHT, 0.5 * SIZE),
      fill: RED,
      stroke: BLUE,
      lineWidth: (8 * SIZE) / 40
    });
    expect(legendMarker(style({ type: 'plus', size: 20, lineThickness: 8 }))).toEqual({
      path: markerPathData('plus', 0.5 * LEGEND_SWATCH_WIDTH, 0.5 * LEGEND_SWATCH_HEIGHT, 0.5 * LEGEND_MARKER_MAX_SIZE),
      fill: undefined,
      stroke: RED,
      lineWidth: (8 * LEGEND_MARKER_MAX_SIZE) / 20
    });
  });
});

// MarkerGrid.

describe('MarkerGrid', () => {
  it('only accepts one point per cell', () => {
    const grid = new MarkerGrid(10, 20, 100, 50, 2);

    expect(grid.add(10, 20)).toBe(true);
    expect(grid.add(11.9, 21.9)).toBe(false);
    expect(grid.add(12, 21.9)).toBe(true);
    expect(grid.add(11.9, 22)).toBe(true);
    expect(grid.add(110, 70)).toBe(true);
    expect(grid.add(110, 70)).toBe(false);
  });

  it("doesn't accept points outside of it", () => {
    const grid = new MarkerGrid(10, 20, 100, 50, 1);

    expect(grid.add(9.9, 30)).toBe(false);
    expect(grid.add(30, 19.9)).toBe(false);
    expect(grid.add(112, 30)).toBe(false);
    expect(grid.add(30, 72)).toBe(false);
    expect(grid.add(Number.NaN, 30)).toBe(false);
    expect(grid.add(30, Number.POSITIVE_INFINITY)).toBe(false);
    expect(grid.add(10, 20)).toBe(true);
  });

  it('uses cells of one unit if their size is not valid, and has at least one cell', () => {
    const grid = new MarkerGrid(0, 0, 10, 10, 0);

    expect(grid.add(0, 0)).toBe(true);
    expect(grid.add(0.5, 0.5)).toBe(false);
    expect(grid.add(1, 1)).toBe(true);

    const emptyGrid = new MarkerGrid(0, 0, -10, -10, 1);

    expect(emptyGrid.add(0.5, 0.5)).toBe(true);
    expect(emptyGrid.add(0.5, 0.5)).toBe(false);
    expect(emptyGrid.add(1, 1)).toBe(false);
  });

  it('starts empty, even if it reuses the cells of a previous grid', () => {
    const smallGrid = new MarkerGrid(0, 0, 10, 10, 1);

    expect(smallGrid.add(5, 5)).toBe(true);

    const largeGrid = new MarkerGrid(0, 0, 1000, 1000, 1);

    for (let i = 0; i < 1000; ++i) {
      expect(largeGrid.add(i, i)).toBe(true);
    }

    const newSmallGrid = new MarkerGrid(0, 0, 10, 10, 1);

    expect(newSmallGrid.add(5, 5)).toBe(true);
    expect(newSmallGrid.add(0, 0)).toBe(true);
  });
});
