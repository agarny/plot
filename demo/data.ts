import type { PlotAxisLabels, PlotData, PlotTrace } from '../index';

// The kinds of data that our demo can plot, each of which tests a different aspect of our plot:
//  - smooth: sine waves, i.e. what level of detail must draw faithfully;
//  - noisy: sine waves with some noise, i.e. the worst case for drawing many points;
//  - steps: staircases, i.e. near-vertical edges;
//  - gaps: sine waves with some non-finite values, i.e. gaps that must be drawn as such (including by our level of
//    detail, which must therefore also select the first point of each gap);
//  - unsorted: Lissajous curves, i.e. X values that are not sorted (so neither the culling of invisible points nor the
//    column level of detail can be used, but the path level of detail can);
//  - unsortedNoisy: Lissajous curves with some noise, i.e. the worst case for drawing many unsorted points (since the
//    path level of detail can hardly simplify them);
//  - labelled: staircases with labelled axes, i.e. X values that are times of day (one label per point) and Y values
//    that are levels (one label per level), so that the ticks are picked among the labelled values.

export type DataKind = 'smooth' | 'noisy' | 'steps' | 'gaps' | 'unsorted' | 'unsortedNoisy' | 'labelled';

export const DATA_KINDS: Record<DataKind, string> = {
  smooth: 'Smooth',
  noisy: 'Noisy',
  steps: 'Steps',
  gaps: 'Gaps',
  unsorted: 'Unsorted X',
  unsortedNoisy: 'Unsorted X (noisy)',
  labelled: 'Labelled axes'
};

const X_MAX = 10; // Last X value of our sorted data (whose first X value is 0), whatever our number of points.
const NB_OF_PERIODS = 5; // Number of periods of our curves, whatever our number of points.
const GAP_PERIOD = 0.1; // Fraction of our points between the start of two consecutive gaps.
const GAP_LENGTH = 0.01; // Fraction of our points that each gap spans.
const NB_OF_SCALES = 4; // Number of scales of the Y values of our instances, i.e. 1, 10, 100, and 1,000.

const random = (seed: number): (() => number) => {
  // Return a seeded pseudo-random number generator (mulberry32), so that our data is the same every time.

  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;

    let t = state;

    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const traceColor = (index: number): string => {
  // Return the colour of the given trace, i.e. one of Tableau 10's colours for our first ten traces, and then colours
  // that are spread around the colour wheel (using the golden angle).

  const TABLEAU_10 = [
    '#4e79a7',
    '#f28e2b',
    '#e15759',
    '#76b7b2',
    '#59a14f',
    '#edc948',
    '#b07aa1',
    '#ff9da7',
    '#9c755f',
    '#bab0ac'
  ];

  return TABLEAU_10[index] ?? `hsl(${Math.round((index * 137.508) % 360)} 60% 50%)`;
};

const xValues = (nbOfPoints: number): Float64Array => {
  // Return the X values of our (sorted) data.

  const res = new Float64Array(nbOfPoints);
  const step = X_MAX / Math.max(1, nbOfPoints - 1);

  for (let i = 0; i < nbOfPoints; ++i) {
    res[i] = i * step;
  }

  return res;
};

const yValues = (kind: DataKind, nbOfPoints: number, phase: number, seed: number, scale: number): Float64Array => {
  // Return the Y values of our (sorted) data, i.e. NB_OF_PERIODS periods of a curve (scaled by the given scale),
  // whatever our number of points.

  const res = new Float64Array(nbOfPoints);
  const angleStep = (2 * Math.PI * NB_OF_PERIODS) / Math.max(1, nbOfPoints - 1);
  const nextRandom = random(seed);

  for (let i = 0; i < nbOfPoints; ++i) {
    const value = Math.sin(i * angleStep + phase);

    if (kind === 'noisy') {
      res[i] = scale * (value + 0.3 * (nextRandom() - 0.5));
    } else if (kind === 'steps' || kind === 'labelled') {
      res[i] = (scale * Math.round(3 * value)) / 3;
    } else {
      res[i] = scale * value;
    }
  }

  // Add some gaps, if needed, making sure that there is at least one of them.

  if (kind === 'gaps') {
    const gapPeriod = Math.max(2, Math.round(GAP_PERIOD * nbOfPoints));
    const gapLength = Math.max(1, Math.round(GAP_LENGTH * nbOfPoints));

    for (let gapStart = Math.floor(0.5 * gapPeriod); gapStart < nbOfPoints; gapStart += gapPeriod) {
      res.fill(Number.NaN, gapStart, Math.min(nbOfPoints, gapStart + gapLength));
    }
  }

  return res;
};

const lissajousValues = (
  kind: DataKind,
  nbOfPoints: number,
  phase: number,
  seed: number,
  scale: number
): [Float64Array, Float64Array] => {
  // Return the X and Y values of a Lissajous curve (with its Y values scaled by the given scale and, if needed, some
  // noise), i.e. a curve which X values are not sorted.

  const x = new Float64Array(nbOfPoints);
  const y = new Float64Array(nbOfPoints);
  const angleStep = (2 * Math.PI) / Math.max(1, nbOfPoints - 1);
  const nextRandom = random(seed);
  const noise = kind === 'unsortedNoisy' ? 0.3 : 0;

  for (let i = 0; i < nbOfPoints; ++i) {
    x[i] = Math.sin(3 * i * angleStep + phase) + noise * (nextRandom() - 0.5);
    y[i] = scale * (Math.sin(4 * i * angleStep) + noise * (nextRandom() - 0.5));
  }

  return [x, y];
};

const AXIS_TITLES: Record<DataKind, [x: string, y: string]> = {
  smooth: ['Time (<i>s</i>)', 'Signal'],
  noisy: ['Time (<i>s</i>)', 'Signal'],
  steps: ['Time (<i>s</i>)', 'Level'],
  gaps: ['Time (<i>s</i>)', 'Signal'],
  unsorted: ['sin(3<i>t</i>)', 'sin(4<i>t</i>)'],
  unsortedNoisy: ['sin(3<i>t</i>)', 'sin(4<i>t</i>)'],
  labelled: ['Time', 'Level']
};

// The labels of our labelled data, i.e. the time of day of each X value (one second per 0.01 of X, from 3:42:40.863 PM)
// and the level of each Y value. Our time labels are computed when they are read (since there is one per point, i.e.
// possibly millions of them), and both are cached, so that our plot only processes them once (see PlotAxis.labels). Our
// time labels are cached per X values, which they don't keep in memory once these are no longer used (e.g., once our
// data has been generated again).

const START_TIME = Date.UTC(2019, 11, 17, 15, 42, 40, 863);
const LEVEL_NAMES = ['Very low', 'Low', 'Rather low', 'Medium', 'Rather high', 'High', 'Very high'];
const TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3
});
const xLabelsCache = new WeakMap<Float64Array, PlotAxisLabels>();
const yLabelsCache = new Map<number, PlotAxisLabels>();

const xLabels = (x: Float64Array): PlotAxisLabels => {
  // Return the labels of the given X values, i.e. their time of day, which we only compute when they are read.
  // Note #1: only an index of one of our X values gets a label, while any other property (e.g., length, a symbol such
  //          as Symbol.iterator, or a property that a library or devtools may check, such as __v_isRef or then) is that
  //          of our target, so that our labels behave like an array of strings (e.g., they can be spread).
  // Note #2: our target is an array-like object that inherits from Array.prototype rather than an actual array, since
  //          an array of millions of empty slots would still take up 8 bytes per slot.
  // Note #3: an index of one of our X values is also reported as being in our labels (i.e. `index in texts`), since the
  //          array methods that skip empty slots (e.g., forEach(), map(), and indexOf()) would otherwise skip all our
  //          labels. Our labels are not listed as our own keys, though (e.g., by Object.keys()), since there may be
  //          millions of them.

  let res = xLabelsCache.get(x);

  if (!res) {
    const labelIndex = (property: string | symbol): number => {
      const index = typeof property === 'string' && /^(0|[1-9]\d*)$/.test(property) ? Number(property) : -1;

      return index < x.length ? index : -1;
    };
    const texts = new Proxy(Object.setPrototypeOf({ length: x.length }, Array.prototype) as ArrayLike<string>, {
      get: (target: ArrayLike<string>, property: string | symbol, receiver: unknown): unknown => {
        const index = labelIndex(property);

        return index >= 0
          ? TIME_FORMAT.format(START_TIME + 100_000 * (x[index] as number))
          : Reflect.get(target, property, receiver);
      },
      has: (target: ArrayLike<string>, property: string | symbol): boolean =>
        labelIndex(property) >= 0 || Reflect.has(target, property)
    });

    res = { values: x, texts };

    xLabelsCache.set(x, res);
  }

  return res;
};

const yLabels = (scale: number): PlotAxisLabels => {
  // Return the labels of the Y values of an instance which Y values are scaled by the given scale, i.e. its levels.

  let res = yLabelsCache.get(scale);

  if (!res) {
    res = { values: LEVEL_NAMES.map((_name: string, i: number) => (scale * (i - 3)) / 3), texts: LEVEL_NAMES };

    yLabelsCache.set(scale, res);
  }

  return res;
};

export const plotData = (kind: DataKind, nbOfTraces: number, nbOfPoints: number, instance: number): PlotData => {
  // Return the data of the given instance of our plot, which is different for each instance (since its curves have a
  // different phase and its noise a different seed). Also, the Y values of our instances have different scales (i.e. 1,
  // 10, 100, and 1,000, over and over), so that their Y tick labels have different widths and therefore their plots
  // have different natural margins (see ALIGN_GROUP in App.vue).
  // Note: our traces share their X values, if possible, to save memory.

  const x = kind === 'unsorted' || kind === 'unsortedNoisy' ? undefined : xValues(nbOfPoints);
  const scale = 10 ** (instance % NB_OF_SCALES);
  const traces: PlotTrace[] = [];

  for (let i = 0; i < nbOfTraces; ++i) {
    const phase = (2 * Math.PI * i) / nbOfTraces + 0.37 * instance;
    const [traceX, traceY] = x
      ? [x, yValues(kind, nbOfPoints, phase, 1000 * instance + i, scale)]
      : lissajousValues(kind, nbOfPoints, phase, 1000 * instance + i, scale);
    const name = `Trace #${i + 1}`;

    traces.push({ name, xValue: 'x', x: traceX, yValue: name, y: traceY, line: { color: traceColor(i) } });
  }

  const [xAxisTitle, yAxisTitle] = AXIS_TITLES[kind];

  if (kind === 'labelled' && x) {
    return {
      xAxis: { title: xAxisTitle, labels: xLabels(x) },
      yAxis: { title: yAxisTitle, labels: yLabels(scale) },
      traces
    };
  }

  return { xAxis: { title: xAxisTitle }, yAxis: { title: yAxisTitle }, traces };
};
