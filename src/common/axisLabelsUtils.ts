// The labels that an app can give to the values of an axis (e.g., times, dates, or categories), and which of them to
// show as tick labels (see axisSplits() in PlotWidget.vue) or in our hover tooltip.

import { roundDTick } from './ticksUtils';

export interface AxisLabels {
  values: ArrayLike<number>;
  texts: ArrayLike<string>;
}

export interface SortedAxisLabels {
  length: number; // The number of labels.
  values: ArrayLike<number>; // Their values, which are finite and in strictly ascending order.
  text: (index: number) => string; // The text of a label, which we only get when needed (see AxisLabels.texts).
}

// Our sorted labels, per labels object, so that we only sort them once, however many times our ticks get picked (e.g.,
// when zooming or panning), along with the values and texts that they were sorted from and their number, so that we can
// tell whether some labels have since been added to that labels object (e.g., with live data).

interface SortedAxisLabelsCacheEntry {
  values: ArrayLike<number>;
  texts: ArrayLike<string>;
  nbOfValues: number;
  nbOfTexts: number;
  sorted: boolean; // Whether the values were already sorted, i.e. whether our sorted labels use them as they are.
  res: SortedAxisLabels;
}

const sortedAxisLabelsCache = new WeakMap<AxisLabels, SortedAxisLabelsCacheEntry>();

export const sortedAxisLabels = (labels: AxisLabels): SortedAxisLabels => {
  // Return the given labels sorted by value, without the labels which value is not finite and, for a value that is
  // labelled more than once, only its first label. The same object is returned for as long as the given labels are
  // unchanged, i.e. for as long as they have the same values and texts, of the same length.
  // Note #1: we use the given values as they are if they are already sorted (as they typically are, e.g., the times of
  //          the rows of a file), and we never get the text of a label until it is needed, so that there can be as many
  //          labels as points (e.g., millions of them) and their texts can be computed lazily by the app.
  // Note #2: otherwise, we sort the indices of our labels using a stable sort, so that the first label of a value that
  //          is labelled more than once comes first.
  // Note #3: if some labels have been added to already sorted values (e.g., with live data), then we only check that
  //          the new values are still sorted. A label that is changed in place (i.e. with neither its values nor its
  //          texts getting longer or being replaced) is not noticed, though.

  const { values, texts } = labels;
  const cachedEntry = sortedAxisLabelsCache.get(labels);
  const sameArrays = cachedEntry?.values === values && cachedEntry.texts === texts;

  if (sameArrays && cachedEntry.nbOfValues === values.length && cachedEntry.nbOfTexts === texts.length) {
    return cachedEntry.res;
  }

  const nbOfLabels = Math.min(values.length, texts.length);
  const text = (index: number): string => String(texts[index] ?? '');
  const firstNewIndex =
    sameArrays && cachedEntry.sorted && cachedEntry.res.length <= nbOfLabels ? cachedEntry.res.length : 0;
  let sorted = true;

  for (let i = firstNewIndex; i < nbOfLabels; ++i) {
    const value = values[i] as number;

    if (!Number.isFinite(value) || (i && value <= (values[i - 1] as number))) {
      sorted = false;

      break;
    }
  }

  let res: SortedAxisLabels;

  if (sorted) {
    res = { length: nbOfLabels, values, text };
  } else {
    const indices: number[] = [];

    for (let i = 0; i < nbOfLabels; ++i) {
      if (Number.isFinite(values[i])) {
        indices.push(i);
      }
    }

    indices.sort((index1: number, index2: number) => (values[index1] as number) - (values[index2] as number));

    const sortedValues: number[] = [];
    const sortedIndices: number[] = [];

    for (const index of indices) {
      const value = values[index] as number;

      if (!sortedValues.length || value !== sortedValues[sortedValues.length - 1]) {
        sortedValues.push(value);
        sortedIndices.push(index);
      }
    }

    res = {
      length: sortedValues.length,
      values: Float64Array.from(sortedValues),
      text: (index: number): string => text(sortedIndices[index] as number)
    };
  }

  sortedAxisLabelsCache.set(labels, {
    values,
    texts,
    nbOfValues: values.length,
    nbOfTexts: texts.length,
    sorted,
    res
  });

  return res;
};

const lowerBound = (labels: SortedAxisLabels, value: number): number => {
  // Return the index of the first of the given labels which value is not smaller than the given value.

  let low = 0;
  let high = labels.length;

  while (low < high) {
    const middle = (low + high) >>> 1;

    if ((labels.values[middle] as number) < value) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return low;
};

export const labelIndicesBetween = (labels: SortedAxisLabels, min: number, max: number): [number, number] => {
  // Return the indices of the first and last of the given labels which value is between the given minimum and maximum
  // values (give or take floating point errors), i.e. an empty range (first > last) if there are none.

  const tolerance = 1e-9 * Math.abs(max - min);

  return [lowerBound(labels, min - tolerance), lowerBound(labels, max + tolerance) - 1];
};

export const labelOf = (labels: SortedAxisLabels, value: number): string | undefined => {
  // Return the text of the label of the given value, if any, allowing for floating point errors (e.g., a value along a
  // logarithmic axis, which we plot as its decimal logarithm and get back as ten to the power of it).

  if (!Number.isFinite(value)) {
    return undefined;
  }

  // Note: our tolerance is a few dozen units in the last place of the given value, so that two labelled values cannot
  //       be mistaken for one another unless they are that close, in which case we return the label of the closest one.

  const tolerance = 1e-14 * Math.abs(value);
  const index = lowerBound(labels, value);
  let res: string | undefined;
  let resDistance = tolerance;

  for (const someIndex of [index - 1, index]) {
    if (someIndex >= 0 && someIndex < labels.length) {
      const distance = Math.abs((labels.values[someIndex] as number) - value);

      if (distance <= resDistance) {
        res = labels.text(someIndex);
        resDistance = distance;
      }
    }
  }

  return res;
};

export const pickLabelIndices = (
  first: number,
  last: number,
  maxNbOfLabels: number,
  fit: (indices: number[]) => boolean
): number[] => {
  // Return the indices, between the given first and last ones, of the labels to show, i.e. every nth label, where n is
  // the smallest "nice" step (i.e. 1, 2, or 5 times a power of ten) for which there are at most the given maximum
  // number of labels and for which they fit (see the given function). Our labels are those which index is a multiple of
  // n, so that the same labels are picked when panning, rather than labels that depend on which label is the first one
  // in view. If there is at least one label, then at least one label is returned, i.e. a single label if no step has
  // labels that fit, since a single label always fits (it cannot overlap another one), hence we don't check it.
  // Note #1: we always end since we end up with at most one label once our step is bigger than our number of labels.
  // Note #2: a bigger step may have no multiple between our first and last indices (e.g., 5 between 6 and 8, while 2
  //          has 6 and 8), in which case we return the first label of the previous step, i.e. of the biggest step that
  //          has a multiple between our first and last indices, whether that step was too small because of the given
  //          maximum number of labels or because its labels didn't fit.

  if (first > last) {
    return [];
  }

  const nbOfLabels = (step: number): number => Math.floor(last / step) - Math.ceil(first / step) + 1;
  let previousStep = 1;
  let step = 1;

  while (nbOfLabels(step) > Math.max(maxNbOfLabels, 1)) {
    previousStep = step;
    step = Math.round(roundDTick(step));
  }

  for (;;) {
    const indices: number[] = [];

    for (let index = Math.ceil(first / step) * step; index <= last; index += step) {
      indices.push(index);
    }

    if (!indices.length) {
      return [Math.ceil(first / previousStep) * previousStep];
    }

    if (indices.length === 1 || fit(indices)) {
      return indices;
    }

    previousStep = step;
    step = Math.round(roundDTick(step));
  }
};
