// The range of an axis, i.e. its minimum and maximum values, and how it gets zoomed (see zoomTo() in PlotWidget.vue).

export type Range = [number, number];

export const isValidRange = (range: Range): boolean => {
  // Return whether the given range is valid, i.e. whether its minimum is smaller than its maximum and its length is a
  // finite number (e.g., not if we zoomed in so much that its two ends are the same number, or out so much that its
  // length is not a finite number anymore, in which case we couldn't map our values to pixels or zoom back in).

  return range[0] < range[1] && Number.isFinite(range[1] - range[0]);
};

export const scaledRange = (range: Range, center: number, factor: number): Range => {
  // Return the given range, scaled by the given factor around the given center.

  return [center + factor * (range[0] - center), center + factor * (range[1] - center)];
};

export const pinchedRange = (range: Range, startFraction: number, fraction: number, factor: number): Range => {
  // Return the given range, scaled by the given factor, so that the value that was at the given start fraction of the
  // given range is now at the given fraction of the new range.

  const value = range[0] + (range[1] - range[0]) * startFraction;
  const length = (range[1] - range[0]) * factor;
  const min = value - length * fraction;

  return [min, min + length];
};

// A range that may only be partly given, i.e. whose minimum and/or maximum may be undefined, in which case they get
// autoranged (see partialRange()).

export type PartialRange = [number | undefined, number | undefined];

const zeroWidthDelta = (value: number): number => {
  // Return the amount by which a zero-width range at the given value gets widened, i.e., like Plotly, 1 or 1ppm of the
  // value, whichever is bigger.

  return Math.max(1, 1e-6 * Math.abs(value));
};

export const partialRange = (range: PartialRange, autoRange: Range | undefined): Range | undefined => {
  // Return the given partial range with its missing ends, if any, taken from the given autorange, if any:
  //  - Both ends are given: the range is put in increasing order and, if its two ends are the same, widened on both
  //    sides (see zeroWidthDelta()).
  //  - No end is given: the range is the autorange, if any.
  //  - Only one end is given: the other end is taken from the autorange, unless there is no autorange or the autorange
  //    is on the wrong side of the given end (e.g., all the data is below a given minimum), in which case the range is
  //    widened from the given end (see zeroWidthDelta()).

  const [min, max] = range;

  if (min !== undefined && max !== undefined) {
    if (min === max) {
      const delta = zeroWidthDelta(min);

      return [min - delta, max + delta];
    }

    return [Math.min(min, max), Math.max(min, max)];
  }

  if (min !== undefined) {
    const autoMax = autoRange?.[1];

    return autoMax !== undefined && autoMax > min ? [min, autoMax] : [min, min + zeroWidthDelta(min)];
  }

  if (max !== undefined) {
    const autoMin = autoRange?.[0];

    return autoMin !== undefined && autoMin < max ? [autoMin, max] : [max - zeroWidthDelta(max), max];
  }

  return autoRange && [...autoRange];
};

// An extremum of some data along an axis, which must be at least the given padding (in pixels) away from the end of the
// axis (see paddedRange()).

export interface Extremum {
  value: number;
  padding: number;
}

export const paddedRange = (minExtrema: Extremum[], maxExtrema: Extremum[], length: number): Range | undefined => {
  // Return the range that fits all the given minimum and maximum extrema along an axis of the given length (in pixels),
  // each extremum being at least its padding away from its end of the axis, i.e. the range that needs the most value
  // per pixel, or undefined if there is no such range (e.g., if the axis is too short for the padding, or if no minimum
  // extremum is smaller than a maximum extremum).

  let res: Range | undefined;
  let maxValuePerPixel = 0;

  for (const minExtremum of minExtrema) {
    for (const maxExtremum of maxExtrema) {
      const valueRange = maxExtremum.value - minExtremum.value;
      const pixelRange = length - minExtremum.padding - maxExtremum.padding;

      if (valueRange > 0 && pixelRange > 0 && valueRange / pixelRange > maxValuePerPixel) {
        maxValuePerPixel = valueRange / pixelRange;
        res = [
          minExtremum.value - maxValuePerPixel * minExtremum.padding,
          maxExtremum.value + maxValuePerPixel * maxExtremum.padding
        ];
      }
    }
  }

  return res;
};
