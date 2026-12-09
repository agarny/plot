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

// Our sorted labels, per values and texts, so that we only sort them once, however many times our ticks get picked
// (e.g., when zooming or panning), along with their number, so that we can tell whether some labels have since been
// added (e.g., with live data), as well as the indices and values of our sorted labels, if our values were not already
// sorted, so that we can append or merge any new labels to or into them rather than sort all our labels again.
// Note #1: we key our sorted labels on their values and texts rather than on their labels object, so that an app can
//          give a new labels object with the same values and texts (e.g., one that it creates whenever its data gets
//          updated, see the Usage section of README.md), and still not have its labels sorted again or its ticks
//          recomputed.
// Note #2: we key our sorted labels on both their values and their texts, so that the same values can be given with
//          different texts (e.g., some category indices for both our X and Y axes, or for several plots) and still not
//          have their labels sorted again whenever they are given with the other texts.
// Note #3: we key our sorted labels on their texts using a WeakMap, so that some texts that get replaced (e.g., with
//          live data) don't stay in memory for as long as their values do, unless they are a string (i.e. a primitive
//          value, which cannot be a WeakMap key), in which case we use a Map.

interface SortedAxisLabelsCacheEntry {
  nbOfLabels: number; // The number of labels that were sorted, i.e. the smaller of the lengths of values and texts.
  merged: MergedLabels | undefined; // The indices and values of our sorted labels, unless our values were sorted.
  res: SortedAxisLabels;
}

interface SortedAxisLabelsCacheEntries {
  objectTexts: WeakMap<object, SortedAxisLabelsCacheEntry>;
  stringTexts: Map<string, SortedAxisLabelsCacheEntry>;
}

const sortedAxisLabelsCache = new WeakMap<ArrayLike<number>, SortedAxisLabelsCacheEntries>();

// The indices and values of some labels sorted by value (see mergedLabels()).
// Note: they are views of the start of buffers that may have room for more labels (see appendedLabels()).

interface MergedLabels {
  indices: Uint32Array;
  values: Float64Array;
}

const mergedLabels = (
  values: ArrayLike<number>,
  sortedIndices: ArrayLike<number>,
  sortedValues: ArrayLike<number>,
  start: number,
  end: number
): MergedLabels => {
  // Return the given sorted labels (i.e. the indices and values of some labels sorted by value, without the labels
  // which value is not finite and, for a value that is labelled more than once, only its first label) merged with the
  // labels between the given start (included) and end (excluded) indices, which come after them.
  // Note #1: we sort our new labels using a stable sort, so that the first label of a value that is labelled more than
  //          once comes first.
  // Note #2: when merging, our given sorted labels come first for a given value since their indices are smaller than
  //          those of our new labels.
  // Note #3: we read the values of our given sorted labels from the given sorted values rather than through their
  //          indices, so that we read them in order (which is much faster for millions of them).

  const newIndices: number[] = [];

  for (let i = start; i < end; ++i) {
    if (Number.isFinite(values[i])) {
      newIndices.push(i);
    }
  }

  newIndices.sort((index1: number, index2: number) => (values[index1] as number) - (values[index2] as number));

  const nbOfSortedLabels = sortedIndices.length;
  const resIndices = new Uint32Array(nbOfSortedLabels + newIndices.length);
  const resValues = new Float64Array(resIndices.length);
  let nbOfLabels = 0;
  let i = 0;
  let j = 0;

  while (i < nbOfSortedLabels || j < newIndices.length) {
    let index: number;
    let value: number;

    if (
      j === newIndices.length ||
      (i < nbOfSortedLabels && (sortedValues[i] as number) <= (values[newIndices[j] as number] as number))
    ) {
      index = sortedIndices[i] as number;
      value = sortedValues[i++] as number;
    } else {
      index = newIndices[j++] as number;
      value = values[index] as number;
    }

    if (!nbOfLabels || value !== resValues[nbOfLabels - 1]) {
      resIndices[nbOfLabels] = index;
      resValues[nbOfLabels++] = value;
    }
  }

  return { indices: resIndices.subarray(0, nbOfLabels), values: resValues.subarray(0, nbOfLabels) };
};

const appendedLabels = (
  values: ArrayLike<number>,
  sortedLabels: MergedLabels,
  start: number,
  end: number
): MergedLabels | undefined => {
  // Return the given sorted labels (see mergedLabels()) with the labels between the given start (included) and end
  // (excluded) indices appended to them, if those labels are sorted and come after them (ignoring the labels which
  // value is not finite and, for a value that is labelled more than once, all but its first label), or undefined
  // otherwise.
  // Note #1: this is typically the case with live data which values are sorted but for one that is not finite or that
  //          is labelled more than once (e.g., a gap or a repeated time). Our values are then not sorted, so we need
  //          our sorted labels, but our new labels only need to be checked and appended to them rather than merged into
  //          them (i.e. in O(k) rather than O(n + k) time, where n and k are our numbers of sorted and new labels).
  // Note #2: our new labels are appended in place, i.e. after the given sorted labels in their buffers, which is fine
  //          since the given sorted labels are the latest ones of their values and texts, and they don't change. If
  //          there is not enough room in those buffers, then we copy our sorted labels to buffers that are (at least)
  //          twice as big, so that appending a label takes amortised constant time.

  const nbOfSortedLabels = sortedLabels.indices.length;
  const maxNbOfLabels = nbOfSortedLabels + end - start;
  let indices = new Uint32Array(sortedLabels.indices.buffer);
  let sortedValues = new Float64Array(sortedLabels.values.buffer);

  if (maxNbOfLabels > indices.length) {
    const newCapacity = Math.max(2 * indices.length, maxNbOfLabels);

    indices = new Uint32Array(newCapacity);
    sortedValues = new Float64Array(newCapacity);

    indices.set(sortedLabels.indices);
    sortedValues.set(sortedLabels.values);
  }

  let nbOfLabels = nbOfSortedLabels;
  let lastValue = nbOfLabels ? (sortedValues[nbOfLabels - 1] as number) : Number.NEGATIVE_INFINITY;

  for (let i = start; i < end; ++i) {
    const value = values[i] as number;

    if (Number.isFinite(value)) {
      if (value < lastValue) {
        return undefined;
      }

      if (value > lastValue) {
        indices[nbOfLabels] = i;
        sortedValues[nbOfLabels++] = value;

        lastValue = value;
      }
    }
  }

  return { indices: indices.subarray(0, nbOfLabels), values: sortedValues.subarray(0, nbOfLabels) };
};

export const sortedAxisLabels = (labels: AxisLabels): SortedAxisLabels => {
  // Return the given labels sorted by value, without the labels which value is not finite and, for a value that is
  // labelled more than once, only its first label. The same object is returned for as long as the given labels are
  // unchanged, i.e. for as long as they have the same values and texts, and the same number of labels (i.e. the smaller
  // of the lengths of their values and texts), even if they are given through a different labels object.
  // Note #1: we use the given values as they are if they are already sorted (as they typically are, e.g., the times of
  //          the rows of a file), and we never get the text of a label until it is needed, so that there can be as many
  //          labels as points (e.g., millions of them) and their texts can be computed lazily by the app.
  // Note #2: otherwise, we sort the indices of our labels (see mergedLabels()).
  // Note #3: if some labels have been added to our labels (e.g., with live data), then we only check that their values
  //          are still sorted, if they were, or we append them to our sorted labels, if they were not or are no longer
  //          sorted and the new labels come after them (see appendedLabels()), or we merge them into our sorted labels
  //          otherwise, rather than sort all our labels again. A label that is changed in place (i.e. with neither its
  //          values nor its texts being replaced and with our number of labels unchanged) is not noticed, though.
  // Note #4: appending only to our values or only to our texts (e.g., with live data, when the texts of some new values
  //          are appended before them) doesn't change our number of labels, in which case we return the same object, so
  //          that nothing gets needlessly recomputed (e.g., our ticks, see updatePlot() in PlotWidget.vue).

  const { values, texts } = labels;
  const nbOfLabels = Math.min(values.length, texts.length);
  let cachedEntries = sortedAxisLabelsCache.get(values);

  if (!cachedEntries) {
    cachedEntries = { objectTexts: new WeakMap(), stringTexts: new Map() };

    sortedAxisLabelsCache.set(values, cachedEntries);
  }

  const cachedEntry =
    typeof texts === 'string' ? cachedEntries.stringTexts.get(texts) : cachedEntries.objectTexts.get(texts);

  if (cachedEntry?.nbOfLabels === nbOfLabels) {
    return cachedEntry.res;
  }

  const text = (index: number): string => String(texts[index] ?? '');
  const added = cachedEntry !== undefined && cachedEntry.nbOfLabels <= nbOfLabels;
  let merged: MergedLabels | undefined;

  if (added && cachedEntry.merged) {
    merged =
      appendedLabels(values, cachedEntry.merged, cachedEntry.nbOfLabels, nbOfLabels) ??
      mergedLabels(values, cachedEntry.merged.indices, cachedEntry.merged.values, cachedEntry.nbOfLabels, nbOfLabels);
  } else {
    // Check whether our values are sorted, i.e. only our new values if our values were already sorted.

    const firstNewIndex = added ? cachedEntry.nbOfLabels : 0;
    let sorted = true;

    for (let i = firstNewIndex; i < nbOfLabels; ++i) {
      const value = values[i] as number;

      if (!Number.isFinite(value) || (i && value <= (values[i - 1] as number))) {
        sorted = false;

        break;
      }
    }

    if (!sorted) {
      merged = mergedLabels(
        values,
        Uint32Array.from({ length: firstNewIndex }, (_value, index: number) => index),
        values,
        firstNewIndex,
        nbOfLabels
      );
    }
  }

  let res: SortedAxisLabels;

  if (merged) {
    const sortedIndices = merged.indices;

    res = {
      length: sortedIndices.length,
      values: merged.values,
      text: (index: number): string => text(sortedIndices[index] as number)
    };
  } else {
    res = { length: nbOfLabels, values, text };
  }

  const entry = { nbOfLabels, merged, res };

  if (typeof texts === 'string') {
    cachedEntries.stringTexts.set(texts, entry);
  } else {
    cachedEntries.objectTexts.set(texts, entry);
  }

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

export const labelIndicesBetween = (
  labels: SortedAxisLabels,
  min: number,
  max: number,
  log = false
): [number, number] => {
  // Return the indices of the first and last of the given labels which value is between the given minimum and maximum
  // (give or take floating point errors), i.e. an empty range (first > last) if there are none. Along a logarithmic
  // axis, our minimum and maximum are the decimal logarithms of the values between which our labels must be (i.e. what
  // we plot along such an axis).
  // Note #1: our tolerance is relative to our range along our axis, i.e. along a logarithmic axis, to the range of the
  //          decimal logarithms of its values. Otherwise, it could be bigger than our minimum value (e.g., 10 for a
  //          range from 1 to 1e10) and we would get labels that are well below it.
  // Note #2: along a logarithmic axis, we get the decimal logarithms of our minimum and maximum values rather than the
  //          values themselves, since ten to the power of them may underflow to 0 or overflow to Infinity (e.g., when
  //          zoomed out a lot), and their decimal logarithms would then be infinite, as would our tolerance. Those
  //          values, however, are fine as bounds (i.e. all our labels are below Infinity), except that our lower bound
  //          is at least the smallest positive number, so that we never get a label which value is 0 or less (e.g., if
  //          our lower bound underflows to 0), which cannot be plotted along such an axis.

  const tolerance = 1e-9 * Math.abs(max - min);

  if (log) {
    return [
      lowerBound(labels, Math.max(10 ** (min - tolerance), Number.MIN_VALUE)),
      lowerBound(labels, 10 ** (max + tolerance)) - 1
    ];
  }

  return [lowerBound(labels, min - tolerance), lowerBound(labels, max + tolerance) - 1];
};

export const nearestLabelIndex = (
  labels: SortedAxisLabels,
  value: number,
  first: number,
  last: number,
  log = false
): number => {
  // Return the index, between the given first and last ones, of the label which value is the nearest to the given value
  // or, if two labels are as near, the index of the first one. Along a logarithmic axis, the given value is the decimal
  // logarithm of a value (i.e. what we plot along such an axis) and we compare it to the decimal logarithms of the
  // values of our labels.
  // Note #1: along a logarithmic axis, we compare decimal logarithms since that is how far apart values look.
  //          Otherwise, the label nearest the given value could be one near an end of our view (e.g., 1 rather than
  //          1000 for a view from 1 to 1000, i.e. for a decimal logarithm of 1.5 and a value of about 31.6).
  // Note #2: along a logarithmic axis, ten to the power of the given value may underflow to 0 or overflow to Infinity
  //          (e.g., when zoomed out a lot), in which case we get our first or last label, which is the one we want.
  // Note #3: if there is at most one label between the given first and last indices (e.g., an empty range, i.e. first >
  //          last, when no label is in view, see labelIndicesBetween()), then we return the given first index without
  //          reading any label. Otherwise, we would read labels outside of that range, or even outside of our labels
  //          (e.g., at indices -2 and -1 when the view is before our first label).

  if (first >= last) {
    return first;
  }

  const index = Math.min(Math.max(lowerBound(labels, log ? 10 ** value : value), first), last);

  if (index === first) {
    return index;
  }

  const axisValue = (someIndex: number): number => {
    const res = labels.values[someIndex] as number;

    return log ? Math.log10(res) : res;
  };

  return value - axisValue(index - 1) <= axisValue(index) - value ? index - 1 : index;
};

export const labelOf = (labels: SortedAxisLabels, value: number): string | undefined => {
  // Return the text of the label of the given value, if any, allowing for floating point errors (e.g., a value along a
  // logarithmic axis, which we plot as its decimal logarithm and get back as ten to the power of it).

  if (!Number.isFinite(value)) {
    return undefined;
  }

  // Note #1: our tolerance is a few dozen units in the last place of the given value, so that two labelled values
  //          cannot be mistaken for one another unless they are that close, in which case we return the label of the
  //          closest one.
  // Note #2: the error of ten to the power of a decimal logarithm grows with that logarithm (by about 1.6e-16 times the
  //          value per power of ten, e.g., about 1.6e-14 times the value for 1e100 or 1e-100), so our tolerance also
  //          grows with it (i.e. it is multiplied by the decimal exponent of the given value, if bigger than 1).

  const absValue = Math.abs(value);
  const tolerance = absValue ? 1e-14 * Math.max(1, Math.abs(Math.log10(absValue))) * absValue : 0;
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
  fit: (indices: number[]) => boolean,
  middle = Math.round((first + last) / 2),
  lastLabel = -1
): number[] => {
  // Return the indices, between the given first and last ones, of the labels to show, i.e. every nth label, where n is
  // the smallest "nice" step (i.e. 1, 2, or 5 times a power of ten) for which there are at most the given maximum
  // number of labels and for which they fit (see the given function). Our labels are those which index is a multiple of
  // n, so that the same labels are picked when panning, rather than labels that depend on which label is the first one
  // in view. If the given last label (i.e. the index of the last of all our labels, if given) is between our first and
  // last indices, then we also show it, unless it would make us show more than our maximum number of labels or our
  // labels would then not fit. If no step has at least two labels that fit, then we return the given middle label
  // (e.g., the label nearest the middle of the view, see nearestLabelIndex()), so that there is still a label and that
  // it is as far as possible from the ends of the view (where it might not be fully shown), rather than the single
  // label of a step, which may be at one of those ends. A single label cannot overlap another one, so it always fits.
  // Note #1: we always end since we end up with at most one label once our step is bigger than our number of labels.
  // Note #2: no step has at least two labels that fit if a step has at most one multiple between our first and last
  //          indices (e.g., 0 for 5 between 0 and 3, or none for 5 between 6 and 8), with which our last label, if in
  //          view, cannot be shown, while the previous step has several of them that don't fit (e.g., 0 and 2, or 6 and
  //          8, for 2) or that are too many (given our maximum number of labels).
  // Note #3: we show our last label since it is typically where our data ends (e.g., the time of the last row of a
  //          file) and it is unlikely to be a multiple of our step (e.g., 999 for 1,000 labels). Like our multiples, it
  //          doesn't depend on which label is the last one in view, so it is still the same label when panning. We only
  //          show it on top of our multiples rather than instead of one of them, so that our step and multiples are the
  //          same with or without it, i.e. we don't show it if it is too close to our last multiple. Unlike our
  //          multiples, though, our last label changes when labels are appended (e.g., with live data), i.e. it follows
  //          the end of our data, and it may then come and go as it gets closer to or further from our last multiple.
  // Note #4: our indices are those of our labels sorted by value (see sortedAxisLabels()), so the same labels (but our
  //          last label, see Note #3) are also picked when labels are appended in order (e.g., with live data which
  //          values are sorted). However, if a label is merged into our labels (e.g., with live data which values are
  //          not sorted, such as categories that are not appended in order), then the index of every label after it
  //          goes up by one, so other labels may get picked (e.g., with a step of 2, every label in view after it would
  //          get replaced with its neighbour). We cannot avoid this while keeping our labels evenly spaced, since
  //          picking them by their index in the given labels (i.e. in the order they were given in) would pick labels
  //          that are anywhere along our axis, and many of them would then not fit.

  if (first > last) {
    return [];
  }

  const maxNbOfIndices = Math.max(maxNbOfLabels, 1);
  const nbOfLabels = (step: number): number => Math.floor(last / step) - Math.ceil(first / step) + 1;
  const lastLabelInView = lastLabel >= first && lastLabel <= last;
  let step = 1;

  while (nbOfLabels(step) > maxNbOfIndices) {
    step = Math.round(roundDTick(step));
  }

  for (;;) {
    const indices: number[] = [];

    for (let index = Math.ceil(first / step) * step; index <= last; index += step) {
      indices.push(index);
    }

    if (
      lastLabelInView &&
      indices.length &&
      indices.length < maxNbOfIndices &&
      indices[indices.length - 1] !== lastLabel
    ) {
      const indicesWithLastLabel = [...indices, lastLabel];

      if (fit(indicesWithLastLabel)) {
        return indicesWithLastLabel;
      }
    }

    if (indices.length <= 1) {
      return [Math.min(Math.max(middle, first), last)];
    }

    if (fit(indices)) {
      return indices;
    }

    step = Math.round(roundDTick(step));
  }
};
