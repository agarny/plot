// The style of the line of a trace (see PlotLineStyle in PlotWidget.vue).
// Note #1: a dash pattern is in units of the thickness of the line, with flat ends, so that the dashes and gaps of a
//          thick line are in proportion. Its dashes, dots, and gaps are those of Qt, which are long enough for the
//          different types of lines to be told apart. However, a unit is at least two pixels, so that a thin line still
//          looks dashed (rather than solid, as it would with dots and gaps of one or two pixels).
// Note #2: a legend swatch is too short for the dash pattern of a line, so it has one of its own, which fits in it (see
//          legendLine()). Its thickness is that of the line, but it is bolder (like our legend swatches always were)
//          and limited, so that it fits in a legend item and its dashes can still be told apart from its dots.

export const LINE_TYPES = ['none', 'solid', 'dash', 'dot', 'dashDot', 'dashDotDot'] as const;

export type LineType = (typeof LINE_TYPES)[number];

export interface LineStyle {
  type?: LineType;
  color?: string;
  thickness?: number;
}

export interface ResolvedLineStyle {
  type: LineType;
  color: string;
  thickness: number;
}

export const DEFAULT_LINE_THICKNESS = 2; // Like Plotly, in CSS pixels.

// The default colours of our lines, i.e. Tableau 10's colours, which we use in turn.

export const DEFAULT_LINE_COLORS = [
  '#4e79a7', // Blue.
  '#f28e2b', // Orange.
  '#e15759', // Red.
  '#76b7b2', // Teal.
  '#59a14f', // Green.
  '#edc948', // Yellow.
  '#b07aa1', // Purple.
  '#ff9da7', // Pink.
  '#9c755f', // Brown.
  '#bab0ac' // Grey.
] as const;

export const defaultLineColor = (index: number): string => {
  // Return the default colour of the line of the trace with the given index (in our traces).

  return DEFAULT_LINE_COLORS[index % DEFAULT_LINE_COLORS.length] ?? DEFAULT_LINE_COLORS[0];
};

const DASH = 4; // Length of a dash, in units (see Note #1 above).
const DOT = 1; // Length of a dot, in units (see Note #1 above).
const SPACE = 2; // Length of a gap, in units (see Note #1 above).
const MIN_DASH_UNIT = 2; // Minimum unit, in CSS pixels (see Note #1 above).

const DASH_PATTERNS: Record<LineType, readonly number[]> = {
  none: [],
  solid: [],
  dash: [DASH, SPACE],
  dot: [DOT, SPACE],
  dashDot: [DASH, SPACE, DOT, SPACE],
  dashDotDot: [DASH, SPACE, DOT, SPACE, DOT, SPACE]
};

let colorContext: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null | undefined;

const canvasColorContext = (): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null => {
  // Return a canvas context with which to check colours (see isValidColor()), if we can create one, using an offscreen
  // canvas or, if we can't (e.g., if offscreen canvases have no 2D context, like in some older browsers), a canvas
  // element.
  // Note: we only try to create our canvas context once, so that we don't keep trying when we can't (e.g., when we are
  //       not in a browser, like when testing).

  if (colorContext === undefined) {
    colorContext =
      (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1).getContext('2d') : null) ??
      (typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null);
  }

  return colorContext;
};

const MAX_COLOR_VALIDITIES = 1000; // So that our cache doesn't keep growing (e.g., if colours keep changing).

const colorValidities = new Map<string, boolean>();
// Note: we cache whether a colour is valid, since our line and marker styles get resolved every time our data gets
//       updated (e.g., every frame while a simulation is running), while their colours rarely change.

export const resetColorContext = (): void => {
  // Forget about our canvas context and the colours that we have checked with it, so that we try to create it again
  // (e.g., when testing with a fake canvas).

  colorContext = undefined;

  colorValidities.clear();
};

export const isValidColor = (value: unknown): value is string => {
  // Return whether the given value is a colour that a canvas understands, i.e. that we can draw with. Otherwise, a
  // canvas would ignore it and draw with whatever colour it was using (e.g., that of the previous trace), while our SVG
  // export would use another one (e.g., black).
  // Note #1: a canvas ignores a colour that it doesn't understand, so we assign our colour to a canvas that uses two
  //          different colours. If our colour is understood, then the canvas uses it both times, otherwise it keeps
  //          using those two different colours. If we can't create a canvas, then we accept any non-empty colour.
  // Note #2: we don't accept currentColor, which a canvas that is not in a document (like ours) understands as black,
  //          while our legend and our SVG export would understand it as the colour of our text.

  if (typeof value !== 'string' || !value.trim() || value.trim().toLowerCase() === 'currentcolor') {
    return false;
  }

  const cachedRes = colorValidities.get(value);

  if (cachedRes !== undefined) {
    return cachedRes;
  }

  const context = canvasColorContext();

  if (!context) {
    return true;
  }

  context.fillStyle = '#000000';
  context.fillStyle = value;

  const color = context.fillStyle;

  context.fillStyle = '#ffffff';
  context.fillStyle = value;

  const res = context.fillStyle === color;

  if (colorValidities.size >= MAX_COLOR_VALIDITIES) {
    colorValidities.clear();
  }

  colorValidities.set(value, res);

  return res;
};

export const resolvedLineStyle = (style: LineStyle | undefined, index: number): ResolvedLineStyle => {
  // Return the given line style of the trace with the given index (in our traces), with a default type (i.e. solid),
  // colour (see defaultLineColor()), and thickness for what it doesn't specify or what it specifies but is not valid
  // (e.g., an unknown type, an empty or unknown colour, or a non-positive thickness).

  const type = style?.type;
  const color = style?.color;
  const thickness = style?.thickness;

  return {
    type: type !== undefined && LINE_TYPES.includes(type) ? type : 'solid',
    color: isValidColor(color) ? color : defaultLineColor(index),
    thickness:
      typeof thickness === 'number' && Number.isFinite(thickness) && thickness > 0 ? thickness : DEFAULT_LINE_THICKNESS
  };
};

export const dashPattern = (type: LineType, thickness: number, scale: number = 1): number[] => {
  // Return the dash pattern of a line of the given type and thickness (in CSS pixels), in CSS pixels times the given
  // scale (e.g., our device pixel ratio), or an empty pattern if the line is not dashed (see Note #1 above).

  const unit = Math.max(thickness, MIN_DASH_UNIT) * scale;

  return DASH_PATTERNS[type].map((length: number) => length * unit);
};

// Our legend swatches (see Note #2 above).

export const LEGEND_SWATCH_WIDTH = 30; // Like Plotly, long enough for a dash-dot-dot line.
export const LEGEND_SWATCH_HEIGHT = 10; // Enough for our thickest line and for a marker (see markerStyleUtils.ts).

const LEGEND_LINE_THICKNESS_RATIO = 1.5; // How much bolder the line of a legend swatch is than the line of its trace.
const LEGEND_LINE_MAX_THICKNESS = 3.5; // So that the dashes of a dash-dot-dot line are about twice as long as its dots.
const LEGEND_DOT_MIN_LENGTH = 1.5; // So that the dots of a thin line still look like dots.
const LEGEND_GAP_RATIO = 0.75; // Length of a gap, relative to the thickness of the line.
const LEGEND_GAP_MIN_LENGTH = 2;

// The dashes and dots of the line of a legend swatch, which starts and ends with a dash, so that it is as long as that
// of a solid line, and is symmetric (except for a dot line, which has as many dots as fit in our legend swatch).

const LEGEND_DASHES_AND_DOTS: Partial<Record<LineType, readonly ('dash' | 'dot')[]>> = {
  dash: ['dash', 'dash', 'dash'],
  dashDot: ['dash', 'dot', 'dash'],
  dashDotDot: ['dash', 'dot', 'dot', 'dash']
};

export interface LegendLine {
  x1: number;
  x2: number;
  thickness: number;
  dash: number[];
}

export const legendLine = (type: LineType, thickness: number): LegendLine | undefined => {
  // Return the line of the legend swatch of a line of the given type and thickness (in CSS pixels), if any, i.e. from
  // where to where it goes (horizontally, within our legend swatch), how thick it is, and its dash pattern.
  // Note #1: our line has round ends, whatever its type, so it goes from half its thickness to our legend swatch width
  //          minus half its thickness, so that it looks as long as our legend swatch is wide. A dashed line goes up to
  //          our legend swatch width, though, since browsers don't draw a dot (i.e. a dash of zero length) at the very
  //          end of a line (its extra half thickness is in the last gap of its dash pattern, so it isn't drawn).
  // Note #2: the dashes and dots of a dashed line are laid out so that they span our whole legend swatch, i.e. the
  //          length of its dashes (or of its gaps, for a dot line) is whatever fills it. Their lengths are what they
  //          look like, so the dash pattern is shortened by the thickness of our line for a dash or a dot (since its
  //          round ends add half its thickness to each of its ends) and lengthened by it for a gap. This means that a
  //          dot as long as our line is thick is round.

  if (type === 'none') {
    return undefined;
  }

  const legendThickness = Math.min(LEGEND_LINE_THICKNESS_RATIO * thickness, LEGEND_LINE_MAX_THICKNESS);
  const line: LegendLine = {
    x1: 0.5 * legendThickness,
    x2: LEGEND_SWATCH_WIDTH - 0.5 * legendThickness,
    thickness: legendThickness,
    dash: []
  };

  if (type === 'solid') {
    return line;
  }

  line.x2 = LEGEND_SWATCH_WIDTH; // See Note #1 above.

  // Determine the length of our dots and gaps, and then the number of our dots and the length of our gaps, for a dot
  // line, or the length of our dashes, for another dashed line.

  const dotLength = Math.max(legendThickness, LEGEND_DOT_MIN_LENGTH);
  let gapLength = Math.max(LEGEND_GAP_RATIO * legendThickness, LEGEND_GAP_MIN_LENGTH);
  let dashesAndDots = LEGEND_DASHES_AND_DOTS[type];
  let dashLength = 0;

  if (dashesAndDots) {
    const nbOfDots = dashesAndDots.filter((dashOrDot: 'dash' | 'dot') => dashOrDot === 'dot').length;

    dashLength =
      (LEGEND_SWATCH_WIDTH - nbOfDots * dotLength - (dashesAndDots.length - 1) * gapLength) /
      (dashesAndDots.length - nbOfDots);
  } else {
    const nbOfDots = Math.max(Math.round((LEGEND_SWATCH_WIDTH + gapLength) / (dotLength + gapLength)), 2);

    dashesAndDots = Array<'dot'>(nbOfDots).fill('dot');
    gapLength = (LEGEND_SWATCH_WIDTH - nbOfDots * dotLength) / (nbOfDots - 1);
  }

  // Determine our dash pattern (see Note #2 above), making sure that it ends with a gap that is long enough for our
  // dash pattern not to be repeated.

  dashesAndDots.forEach((dashOrDot: 'dash' | 'dot', index: number) => {
    if (index) {
      line.dash.push(gapLength + legendThickness);
    }

    line.dash.push((dashOrDot === 'dash' ? dashLength : dotLength) - legendThickness);
  });

  line.dash.push(LEGEND_SWATCH_WIDTH);

  return line;
};

// Colours with some transparency.

const alphaValue = (alpha: string): number => {
  // Return the given alpha value (e.g., '0.5' or '50%') as an opacity between 0 and 1 (or 1 if it is not valid).

  const trimmedAlpha = alpha.trim();
  const value = Number.parseFloat(trimmedAlpha);

  if (!Number.isFinite(value)) {
    return 1;
  }

  return Math.min(Math.max(trimmedAlpha.endsWith('%') ? value / 100 : value, 0), 1);
};

export const colorOpacity = (color: string): [color: string, opacity: number] => {
  // Return the given CSS colour without its transparency, and its opacity, so that it can be used where a colour can't
  // be transparent (e.g., in SVG 1.1, which has no #RRGGBBAA or rgba() colours, but has opacity attributes). A colour
  // without any transparency (e.g., a named colour) is returned as is, with an opacity of 1.

  const trimmedColor = color.trim();

  // #RGBA and #RRGGBBAA colours.

  const hex = /^#([\da-f]{4}|[\da-f]{8})$/i.exec(trimmedColor)?.[1];

  if (hex) {
    const digits = hex.length === 4 ? hex.replace(/./g, '$&$&') : hex;

    return [`#${digits.slice(0, 6)}`, Number.parseInt(digits.slice(6), 16) / 255];
  }

  // rgb() and rgba() colours, with commas (e.g., 'rgba(31, 119, 180, 0.5)', which is how a canvas serialises a colour
  // with some transparency).

  const rgba = /^rgba?\(\s*([^,()]+),\s*([^,()]+),\s*([^,()]+),\s*([^,()]+)\)$/i.exec(trimmedColor);

  if (rgba) {
    return [`rgb(${rgba[1]?.trim()}, ${rgba[2]?.trim()}, ${rgba[3]?.trim()})`, alphaValue(rgba[4] ?? '')];
  }

  // Colours with a slash and an alpha value (e.g., 'rgb(31 119 180 / 50%)' or 'oklch(0.6 0.1 240 / 0.5)').

  const slash = /^([a-z-]+\([^/()]*?)\s*\/\s*([^/()]+)\)$/i.exec(trimmedColor);

  if (slash) {
    return [`${slash[1]})`, alphaValue(slash[2] ?? '')];
  }

  // Transparent colour.

  if (trimmedColor.toLowerCase() === 'transparent') {
    return ['#000000', 0];
  }

  return [color, 1];
};
