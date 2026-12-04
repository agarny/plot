import {
  colorOpacity,
  isValidColor,
  LEGEND_SWATCH_HEIGHT,
  LEGEND_SWATCH_WIDTH,
  type ResolvedLineStyle
} from './lineStyleUtils';

// The style of the markers of a trace (see PlotMarkerStyle in PlotWidget.vue).
// Note #1: like Plotly, the size of a marker is the width and height of the square in which its shape fits, outline
//          excluded. So, the outline of a marker with a fill (i.e. a square, circle, diamond, or triangle) is centred
//          on the edge of its shape, i.e. it makes the marker look bigger by its thickness, while a marker without a
//          fill (i.e. an X cross, plus, star, or dash) is made of lines that go from one side of that square to the
//          other, with flat ends.
// Note #2: a marker whose fill and outline have the same colour (as they do by default, in which case its outline is 0
//          pixel thick by default) is drawn as a filled shape that is grown by half the thickness of its outline (with
//          sharp corners, like the outline), so that it looks the same as if it was filled and outlined, but without
//          its outline being painted over its fill, which would otherwise show if its colour is transparent.
// Note #3: the markers of a trace overlap each other, so drawing more than one marker in a given (CSS) pixel hardly
//          changes what a trace looks like (except that transparent markers get darker the more of them overlap), while
//          it costs as much as drawing any other marker. So, a trace that has many points (e.g., noisy data) gets at
//          most one marker per pixel (see MarkerGrid), i.e. its first marker in that pixel, which is less than a pixel
//          away from the others.

export const MARKER_TYPES = [
  'none',
  'square',
  'circle',
  'diamond',
  'xCross',
  'plus',
  'star',
  'triangleUp',
  'triangleDown',
  'triangleLeft',
  'triangleRight',
  'hDash',
  'vDash'
] as const;

export type MarkerType = (typeof MARKER_TYPES)[number];

export interface MarkerStyle {
  type?: MarkerType;
  size?: number;
  fill?: string;
  lineColor?: string;
  lineThickness?: number;
}

export interface ResolvedMarkerStyle {
  type: MarkerType;
  size: number;
  fill: string;
  lineColor: string;
  lineThickness: number;
  isDefault: boolean; // Whether the style is the default one, i.e. no style was given (see traceMarkers()).
}

export const DEFAULT_MARKER_SIZE = 6; // Like Plotly, in CSS pixels.
export const DEFAULT_MARKER_LINE_THICKNESS = 1; // In CSS pixels, unless the fill and outline have the same colour.

const OPEN_MARKER_TYPES: readonly MarkerType[] = ['xCross', 'plus', 'star', 'hDash', 'vDash'];

export const isOpenMarker = (type: MarkerType): boolean => {
  // Return whether a marker of the given type has no fill, i.e. is only made of lines.

  return OPEN_MARKER_TYPES.includes(type);
};

const isValidNumber = (value: unknown, minimum: number): value is number => {
  // Return whether the given value is a finite number that is at least the given minimum.

  return typeof value === 'number' && Number.isFinite(value) && value >= minimum;
};

export const resolvedMarkerStyle = (style: MarkerStyle | undefined, color: string): ResolvedMarkerStyle => {
  // Return the given marker style, with a default type (i.e. circle), size, fill and outline colour (i.e. the given
  // colour, which is that of the line of the trace), and outline thickness for what it doesn't specify or what it
  // specifies but is not valid (e.g., an unknown type or colour, or a non-positive size).
  // Note: the default outline thickness is 0 for a marker with a fill that has the same colour as its outline (as it
  //       does by default), since such an outline would only make the marker look bigger than its size.

  const rawType = style?.type;
  const type = rawType !== undefined && MARKER_TYPES.includes(rawType) ? rawType : 'circle';
  const fill = isValidColor(style?.fill) ? style.fill : color;
  const lineColor = isValidColor(style?.lineColor) ? style.lineColor : color;

  return {
    type,
    size: isValidNumber(style?.size, Number.MIN_VALUE) ? style.size : DEFAULT_MARKER_SIZE,
    fill,
    lineColor,
    lineThickness: isValidNumber(style?.lineThickness, 0)
      ? style.lineThickness
      : !isOpenMarker(type) && fill === lineColor
        ? 0
        : DEFAULT_MARKER_LINE_THICKNESS,
    isDefault: style === undefined
  };
};

export const markerColor = (style: ResolvedMarkerStyle): string => {
  // Return the colour that best represents a marker of the given style (e.g., for the hover point of a trace that has
  // no line), i.e. its fill, unless it has no fill or its fill is transparent, in which case its outline colour.

  return isOpenMarker(style.type) || colorOpacity(style.fill)[1] === 0 ? style.lineColor : style.fill;
};

export const traceColor = (
  lineStyle: ResolvedLineStyle | undefined,
  markers: ResolvedMarkerStyle | undefined
): string => {
  // Return the colour of a trace with the given line style and markers (e.g., for its hover points and live point),
  // i.e. that of its line, if it can be seen (i.e. if it is not of type none and its colour is not fully transparent),
  // or otherwise that of its markers (see markerColor()), if it has some, or that of its line (which can't be seen).

  if (markers && (!lineStyle || lineStyle.type === 'none' || colorOpacity(lineStyle.color)[1] === 0)) {
    return markerColor(markers);
  }

  return lineStyle?.color ?? 'transparent';
};

export const markerPadding = (style: ResolvedMarkerStyle): number => {
  // Return the autorange padding (in CSS pixels) for markers of the given style, i.e., like Plotly, more than half
  // their size, but at least 3 pixels and, unlike Plotly, at least how far they reach from their point (e.g., because
  // of a thick outline, see markerDrawing()), so that they are fully shown.

  return Math.max(style.size / 1.6, 3, markerDrawing(style)?.reach ?? 0);
};

// How to draw the markers of a trace (see Note #1 and Note #2 above).

export interface MarkerDrawing {
  type: Exclude<MarkerType, 'none'>;
  half: number; // Half the size of the shape of a marker, which is what gets filled and/or stroked.
  grow: number; // How much the shape of a marker gets grown before being filled (see Note #2 above).
  fill: string | undefined; // The colour with which our shapes get filled, if any.
  stroke: string | undefined; // The colour with which our shapes get stroked, if any.
  lineWidth: number; // The width of our stroke (or 0 if our shapes don't get stroked).
  reach: number; // How far from its point a marker may get drawn, i.e. what we need to consider around our area.
}

export const markerDrawing = (
  style: ResolvedMarkerStyle,
  scale: number = 1,
  size: number = style.size
): MarkerDrawing | undefined => {
  // Return how to draw markers of the given style, but of the given size (in CSS pixels), with a thickness that is in
  // proportion, if they are to be drawn, in the coordinates of a path that are the given scale times CSS pixels (e.g.,
  // canvas pixels for uPlot).

  const type = style.type;

  if (type === 'none' || !(size > 0)) {
    return undefined;
  }

  const lineWidth = (scale * style.lineThickness * size) / style.size;
  const isOpen = isOpenMarker(type);
  const isGrown = !isOpen && style.lineColor === style.fill;
  const stroke = lineWidth > 0 && !isGrown ? style.lineColor : undefined;
  const fill = isOpen || colorOpacity(style.fill)[1] === 0 ? undefined : style.fill;

  if (!fill && !stroke) {
    return undefined;
  }

  const half = 0.5 * scale * size;
  const grow = fill && isGrown ? 0.5 * lineWidth : 0;

  return {
    type,
    half,
    grow,
    fill,
    stroke,
    lineWidth: stroke ? lineWidth : 0,

    // Note: a sharp corner of an outline (e.g., the tip of a triangle) sticks out by more than half its thickness (up
    //       to about 1.1 times its thickness for our triangles), hence we are generous.

    reach: half + 1.5 * lineWidth
  };
};

// The shape of a marker, which we add to a path (e.g., a canvas context), possibly grown (see Note #2 above).
// Note: the shapes that can be filled are drawn clockwise (on the screen, i.e. with Y going down), so that the outward
//       normal of an edge is on its left, which we need to grow them.

export interface MarkerPath {
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
  arc: (x: number, y: number, radius: number, startAngle: number, endAngle: number) => void;
  closePath: () => void;
}

const STAR_DIAGONAL_RATIO = Math.SQRT1_2; // So that the diagonals of a star are as long as its other lines.

export const addMarker = (
  path: MarkerPath,
  type: Exclude<MarkerType, 'none'>,
  x: number,
  y: number,
  half: number,
  grow: number = 0
): void => {
  // Add a marker of the given type, centred on the given point and of the given half size, to the given path, with its
  // shape grown by the given amount, if it can be filled.

  const polygon = (...points: number[]): void => {
    // Add the given polygon, with each of its edges moved outwards by our grow amount, i.e. each of its vertices moved
    // to where its moved edges meet (like the outer side of an outline with sharp corners).

    const nbOfVertices = points.length / 2;
    const vertex = (index: number): [number, number] => {
      const i = 2 * ((index + nbOfVertices) % nbOfVertices);

      return [points[i] ?? 0, points[i + 1] ?? 0];
    };
    const normal = (from: [number, number], to: [number, number]): [number, number] => {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);

      return [(to[1] - from[1]) / length, (from[0] - to[0]) / length];
    };

    for (let i = 0; i < nbOfVertices; ++i) {
      const [vx, vy] = vertex(i);
      const [n1x, n1y] = normal(vertex(i - 1), [vx, vy]);
      const [n2x, n2y] = normal([vx, vy], vertex(i + 1));
      const factor = grow / (1 + n1x * n2x + n1y * n2y);
      const px = x + vx + factor * (n1x + n2x);
      const py = y + vy + factor * (n1y + n2y);

      if (i) {
        path.lineTo(px, py);
      } else {
        path.moveTo(px, py);
      }
    }

    path.closePath();
  };

  const line = (x1: number, y1: number, x2: number, y2: number): void => {
    path.moveTo(x + x1, y + y1);
    path.lineTo(x + x2, y + y2);
  };

  switch (type) {
    case 'square':
      polygon(-half, -half, half, -half, half, half, -half, half);

      break;
    case 'circle':
      path.moveTo(x + half + grow, y);
      path.arc(x, y, half + grow, 0, 2 * Math.PI);
      path.closePath();

      break;
    case 'diamond':
      polygon(0, -half, half, 0, 0, half, -half, 0);

      break;
    case 'triangleUp':
      polygon(0, -half, half, half, -half, half);

      break;
    case 'triangleDown':
      polygon(0, half, -half, -half, half, -half);

      break;
    case 'triangleLeft':
      polygon(-half, 0, half, -half, half, half);

      break;
    case 'triangleRight':
      polygon(half, 0, -half, half, -half, -half);

      break;
    case 'xCross':
      line(-half, -half, half, half);
      line(-half, half, half, -half);

      break;
    case 'plus':
      line(-half, 0, half, 0);
      line(0, -half, 0, half);

      break;
    case 'star': {
      const diagonal = STAR_DIAGONAL_RATIO * half;

      line(-half, 0, half, 0);
      line(0, -half, 0, half);
      line(-diagonal, -diagonal, diagonal, diagonal);
      line(-diagonal, diagonal, diagonal, -diagonal);

      break;
    }
    case 'hDash':
      line(-half, 0, half, 0);

      break;
    case 'vDash':
      line(0, -half, 0, half);

      break;
  }
};

const svgNumber = (value: number): string => {
  // Return the given number with at most three decimals, and without any trailing zeros.

  return String(Math.round(1000 * value) / 1000);
};

export const markerPathData = (
  type: Exclude<MarkerType, 'none'>,
  x: number,
  y: number,
  half: number,
  grow: number = 0
): string => {
  // Return the SVG path data of a marker of the given type, centred on the given point, of the given half size, and
  // grown by the given amount (see addMarker()).
  // Note: a circle is drawn as two half circles, from its rightmost point (see addMarker()).

  const data: string[] = [];

  addMarker(
    {
      moveTo: (x: number, y: number) => data.push(`M${svgNumber(x)} ${svgNumber(y)}`),
      lineTo: (x: number, y: number) => data.push(`L${svgNumber(x)} ${svgNumber(y)}`),
      arc: (x: number, y: number, radius: number) => {
        const r = svgNumber(radius);

        data.push(
          `A${r} ${r} 0 1 0 ${svgNumber(x - radius)} ${svgNumber(y)}A${r} ${r} 0 1 0 ${svgNumber(x + radius)} ${svgNumber(y)}`
        );
      },
      closePath: () => data.push('Z')
    },
    type,
    x,
    y,
    half,
    grow
  );

  return data.join('');
};

// The marker of a legend swatch, which is in the middle of it and as big as a marker of its trace, but no bigger than
// what fits in it (outline included, see Note #1 above).

export const LEGEND_MARKER_MAX_SIZE = LEGEND_SWATCH_HEIGHT;

export interface LegendMarker {
  path: string; // The SVG path data of our marker.
  fill: string | undefined;
  stroke: string | undefined;
  lineWidth: number;
}

export const legendMarker = (style: ResolvedMarkerStyle | undefined): LegendMarker | undefined => {
  // Return the marker of the legend swatch of a trace with markers of the given style, if any.

  if (!style) {
    return undefined;
  }

  const outerSize = style.size + (isOpenMarker(style.type) ? 0 : style.lineThickness);
  const drawing = markerDrawing(style, 1, style.size * Math.min(LEGEND_MARKER_MAX_SIZE / outerSize, 1));

  if (!drawing) {
    return undefined;
  }

  return {
    path: markerPathData(
      drawing.type,
      0.5 * LEGEND_SWATCH_WIDTH,
      0.5 * LEGEND_SWATCH_HEIGHT,
      drawing.half,
      drawing.grow
    ),
    fill: drawing.fill,
    stroke: drawing.stroke,
    lineWidth: drawing.lineWidth
  };
};

// A grid of (CSS) pixels, which keeps track of the pixels in which a marker has been drawn (see Note #3 above).
// Note: we use a bit per pixel, in a buffer that we reuse (and only ever grow), since we need a new grid every time a
//       trace gets drawn (e.g., many times a second while panning).

let gridBuffer = new Uint32Array(0);

export class MarkerGrid {
  private readonly left: number;
  private readonly top: number;
  private readonly cellSize: number;
  private readonly nbOfColumns: number;
  private readonly nbOfRows: number;
  private readonly cells: Uint32Array;

  constructor(left: number, top: number, width: number, height: number, cellSize: number) {
    // Create a grid that covers the given area, using cells of the given size (in the coordinates of that area).

    this.left = left;
    this.top = top;
    this.cellSize = cellSize > 0 ? cellSize : 1;
    this.nbOfColumns = Math.max(Math.ceil(width / this.cellSize), 0) + 1;
    this.nbOfRows = Math.max(Math.ceil(height / this.cellSize), 0) + 1;

    const nbOfWords = Math.ceil((this.nbOfColumns * this.nbOfRows) / 32);

    if (gridBuffer.length < nbOfWords) {
      gridBuffer = new Uint32Array(nbOfWords);
    }

    this.cells = gridBuffer.subarray(0, nbOfWords);

    this.cells.fill(0);
  }

  add(x: number, y: number): boolean {
    // Mark the cell that contains the given point, if it is in our grid, and return whether it was not already marked.

    const column = Math.floor((x - this.left) / this.cellSize);
    const row = Math.floor((y - this.top) / this.cellSize);

    // Note: we check whether our point is in our grid that way so that a point that is not finite is not in it.

    if (!(column >= 0 && column < this.nbOfColumns && row >= 0 && row < this.nbOfRows)) {
      return false;
    }

    const cell = row * this.nbOfColumns + column;
    const word = cell >>> 5;
    const bit = 1 << (cell & 31);
    const value = this.cells[word] ?? 0;

    if (value & bit) {
      return false;
    }

    this.cells[word] = value | bit;

    return true;
  }
}
