// The level of detail of a trace, i.e. the points of a trace that we need to draw so that it looks the same as if all
// of its points were drawn (see linearPathPoints() in PlotWidget.vue).
// Note #1: a trace may have millions of points, i.e. many more than there are pixel columns in a plot. However, if the
//          X values of a trace are sorted, then the points that fall within a pixel column get drawn as a vertical line
//          that goes from their minimum to their maximum Y value, and that is connected to the previous and next pixel
//          columns through their first and last points. So, rather than draw all the points of a pixel column, we only
//          need to draw (in order) its first point, the points with its minimum and maximum Y values, and its last
//          point (this is known as M4 aggregation). This means that drawing a trace costs O(number of pixel columns)
//          rather than O(number of points).
// Note #2: to find the points with the minimum and maximum Y values of a range of points quickly, we keep, for each
//          block of BLOCK_SIZE points, the index of its finite point with the minimum (and maximum) Y value, and
//          whether it has a gap (i.e. a point with a non-finite X or Y value). We then do the same for each block of
//          BLOCK_SIZE blocks, and so on. This means that finding those points costs O(BLOCK_SIZE * log(number of
//          points)) rather than O(number of points).
// Note #3: like the rest of our data processing (see traceValues.ts), our blocks are kept up to date incrementally,
//          i.e. if only the last point onwards of a trace may have changed, then we only update the blocks that cover
//          those points.
// Note #4: a range of points that has a gap cannot be drawn as described in Note #1 (since the gap would not be shown).
//          So, for a range of points that has gaps, we select the first, minimum, maximum, and last points of each run
//          of finite points, as well as the first point of each gap (so that the gap gets drawn as such). To find our
//          gaps quickly, we skip the blocks that have no gap (when looking for the next gap) or no finite point (when
//          looking for the next finite point). A range of points with many gaps may therefore have many selected points
//          (e.g., all of its points if every other point is a gap), so our selection grows if needed.
// Note #5: a path (e.g., that of a plot, see linearPath() in PlotWidget.vue) starts from its first point or from the
//          first point after a gap, and only then starts drawing the points of a column. So, for a run of finite points
//          that starts our selection (see selectPoints()) or that follows a gap, we select its first point and then the
//          first, minimum, maximum, and last points of the rest of the run, so that what gets drawn is exactly the same
//          as if all of its points were drawn.
// Note #6: we keep track of the points that we last selected, and of the first point that may have changed since then.
//          So, if a trace gets drawn for the same X range, number of columns, and first point as before (e.g., while a
//          simulation is running, with a fixed X range), then we only select the points of the columns from the one
//          that contains the last finite point before the first point that may have changed. Also, we stop looking at
//          our columns once we have no finite point left (since our remaining columns then have no point). This means
//          that selecting our points again once a few more points have been added costs O(number of new points) rather
//          than O(number of columns).
// Note #7: a gap may have a non-finite X value (e.g., a logarithmic X axis and a non-positive X value), or a finite X
//          value that is anywhere (since it doesn't get drawn), so only the X values of our finite points need to be
//          sorted. This means that, when looking for the first point that is in a given column, we look at the first
//          finite point from a given point, skipping our gaps as described in Note #4 (i.e. the gaps between two finite
//          points belong to the column of the second one).
// Note #8: we keep track of the X and Y values that we were last updated with, so that when we get updated with some
//          values that are not a continuation of them (see traceValues.ts), we process all of them again, and otherwise
//          only from our last point (which may have changed), unless they are the very same values (i.e. the same
//          arrays), which we assume haven't changed (e.g., when a plot gets redrawn without its data having changed).
//          This matters since we may be shared (e.g., by the path and the hover of a plot, see PlotWidget.vue), i.e. we
//          may have been last updated by another of our users, and with other values (e.g., if the traces of a plot
//          have changed in the meantime), so a user cannot rely on the values that it last updated us with.
// Note #9: for each pixel column, linearPath() draws the first of its points with the minimum (and maximum) Y value,
//          should several of its points have that Y value (e.g., with quantised data). So, we do the same, i.e. our
//          blocks and our queries go through their points in order, so that we select the very points that linearPath()
//          would draw.

import { isContinuationOf } from './traceValues';

const BLOCK_SHIFT = 4;
const BLOCK_SIZE = 1 << BLOCK_SHIFT;
const BLOCK_MASK = BLOCK_SIZE - 1;

export const MIN_POINTS_PER_COLUMN = 8; // Minimum number of (visible) points per column for us to be worth using.

interface Level {
  min: Int32Array; // Index of the finite point with the minimum Y value of a block, or -1 if there is none.
  max: Int32Array; // Index of the finite point with the maximum Y value of a block, or -1 if there is none.
  gap: Uint8Array; // Whether a block has a gap, i.e. a point with a non-finite X or Y value.
}

export interface LevelOfDetailSelection {
  indices: Int32Array; // Index of our selected points.
  nbOfPoints: number; // Number of our selected points.
  firstChanged: number; // Number of leading selected points kept from our previous selection (see Note #6 above).
  xMin: number; // Minimum X value of the X range for which our points were selected.
  xMax: number; // Maximum X value of the X range for which our points were selected.
  nbOfColumns: number; // Number of columns into which our X range was split.
  start: number; // Index of the first point (included) of the range of points from which our points were selected.
  end: number; // Index of the last point (excluded) of the range of points from which our points were selected.
  validCount: number; // Number of leading points that haven't changed since our points were selected.
}

export interface LevelOfDetail {
  xValues: Float64Array | undefined; // X values that we were last updated with (see Note #8 above).
  yValues: Float64Array | undefined; // Y values that we were last updated with.
  count: number; // Number of points that we have processed.
  sortedLength: number; // Number of leading points whose finite points have sorted X values (see Note #7 above).
  levels: Level[]; // Our blocks of BLOCK_SIZE points, of BLOCK_SIZE^2 points, etc.
  selection: LevelOfDetailSelection | undefined; // Our last selection of points (see selectPoints()).
}

export const create = (): LevelOfDetail => {
  return {
    xValues: undefined,
    yValues: undefined,
    count: 0,
    sortedLength: 0,
    levels: [],
    selection: undefined
  };
};

export const memoryUsage = (lod: LevelOfDetail): number => {
  // Return the number of bytes used by the given level of detail, i.e. by its blocks and its selection.

  let res = lod.selection?.indices.byteLength ?? 0;

  for (const level of lod.levels) {
    res += level.min.byteLength + level.max.byteLength + level.gap.byteLength;
  }

  return res;
};

export const invalidate = (lod: LevelOfDetail, from: number): void => {
  // Invalidate the given level of detail from the given point onwards (i.e. those points may have changed).

  lod.count = Math.min(lod.count, from);
  lod.sortedLength = Math.min(lod.sortedLength, from);

  if (lod.selection) {
    lod.selection.validCount = Math.min(lod.selection.validCount, from);
  }
};

const levelWithCapacity = (lod: LevelOfDetail, index: number, capacity: number): Level => {
  // Return the given level, making sure that it can hold the given number of blocks.

  let level = lod.levels[index];

  if (!level || level.min.length < capacity) {
    const newCapacity = Math.max(capacity, 2 * (level?.min.length ?? 0), 64);
    const newLevel = {
      min: new Int32Array(newCapacity),
      max: new Int32Array(newCapacity),
      gap: new Uint8Array(newCapacity)
    };

    if (level) {
      newLevel.min.set(level.min);
      newLevel.max.set(level.max);
      newLevel.gap.set(level.gap);
    }

    level = newLevel;
    lod.levels[index] = level;
  }

  return level;
};

const isGap = (xValues: Float64Array, yValues: Float64Array, index: number): boolean => {
  // Return whether the given point is a gap, i.e. whether its X or Y value is not finite.
  // Note: we use x - x !== 0 to check whether x is not finite since it is faster than !Number.isFinite().

  const x = xValues[index] as number;
  const y = yValues[index] as number;

  return x - x !== 0 || y - y !== 0;
};

const previousFinitePoint = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  from: number
): number => {
  // Return the index of the last finite point, up to the given point (included), or -1 if there is none. To do so, we
  // skip, backwards, the biggest blocks that we can, i.e. those that have no finite point (see Note #4 above).
  // Note: the blocks that we skip end at or before the given point, so they are up to date.

  const levels = lod.levels;
  let i = from;

  while (i >= 0) {
    let skipped = false;

    for (let levelIndex = (i + 1) % BLOCK_SIZE === 0 ? levels.length - 1 : -1; levelIndex >= 0; --levelIndex) {
      const blockSize = BLOCK_SIZE ** (levelIndex + 1);

      if ((i + 1) % blockSize === 0 && (levels[levelIndex] as Level).min[(i + 1) / blockSize - 1] === -1) {
        i -= blockSize;
        skipped = true;

        break;
      }
    }

    if (!skipped) {
      if (!isGap(xValues, yValues, i)) {
        return i;
      }

      --i;
    }
  }

  return -1;
};

export const update = (lod: LevelOfDetail, xValues: Float64Array, yValues: Float64Array, count: number): void => {
  // Process the given points from the first one that may have changed since we were last updated (see Note #8 above),
  // or that we haven't processed (see invalidate()).
  // Note #1: our loops only use local variables, so that they are fast.
  // Note #2: we use x - x === 0 to check whether x is finite since it is faster than Number.isFinite().
  // Note #3: the given number of points must not be smaller than the one we were last updated with for the same values
  //          (e.g., it is the length of the given values), since we would then keep our points beyond it.

  if (xValues !== lod.xValues || yValues !== lod.yValues) {
    invalidate(
      lod,
      isContinuationOf(xValues, lod.xValues) && isContinuationOf(yValues, lod.yValues) ? Math.max(0, lod.count - 1) : 0
    );
  }

  lod.xValues = xValues;
  lod.yValues = yValues;

  const from = lod.count;

  if (from >= count) {
    return;
  }

  // Update our blocks of points.

  let firstBlock = Math.floor(from / BLOCK_SIZE);
  let nbOfBlocks = Math.ceil(count / BLOCK_SIZE);

  let nbOfLevels = 0;

  if (count >= BLOCK_SIZE) {
    const { min, max, gap } = levelWithCapacity(lod, 0, nbOfBlocks);

    nbOfLevels = 1;

    for (let block = firstBlock; block < nbOfBlocks; ++block) {
      const end = Math.min(count, (block + 1) * BLOCK_SIZE);
      let minIndex = -1;
      let maxIndex = -1;
      let minValue = Number.POSITIVE_INFINITY;
      let maxValue = Number.NEGATIVE_INFINITY;
      let hasGap = 0;

      for (let i = block * BLOCK_SIZE; i < end; ++i) {
        const x = xValues[i] as number;
        const y = yValues[i] as number;

        if (x - x === 0 && y - y === 0) {
          if (y < minValue) {
            minValue = y;
            minIndex = i;
          }

          if (y > maxValue) {
            maxValue = y;
            maxIndex = i;
          }
        } else {
          hasGap = 1;
        }
      }

      min[block] = minIndex;
      max[block] = maxIndex;
      gap[block] = hasGap;
    }
  }

  // Update our blocks of blocks, and so on.

  for (let levelIndex = 1, blockSize = BLOCK_SIZE * BLOCK_SIZE; count >= blockSize; ++levelIndex) {
    const children = lod.levels[levelIndex - 1] as Level;
    const nbOfChildren = nbOfBlocks;

    firstBlock = Math.floor(from / blockSize);
    nbOfBlocks = Math.ceil(count / blockSize);

    const { min, max, gap } = levelWithCapacity(lod, levelIndex, nbOfBlocks);

    for (let block = firstBlock; block < nbOfBlocks; ++block) {
      const end = Math.min(nbOfChildren, (block + 1) * BLOCK_SIZE);
      let minIndex = -1;
      let maxIndex = -1;
      let hasGap = 0;

      for (let child = block * BLOCK_SIZE; child < end; ++child) {
        const childMin = children.min[child] as number;
        const childMax = children.max[child] as number;

        if (childMin >= 0) {
          if (minIndex < 0 || (yValues[childMin] as number) < (yValues[minIndex] as number)) {
            minIndex = childMin;
          }

          if (maxIndex < 0 || (yValues[childMax] as number) > (yValues[maxIndex] as number)) {
            maxIndex = childMax;
          }
        }

        hasGap |= children.gap[child] as number;
      }

      min[block] = minIndex;
      max[block] = maxIndex;
      gap[block] = hasGap;
    }

    blockSize *= BLOCK_SIZE;
    nbOfLevels = levelIndex + 1;
  }

  // Drop the levels that we may have had for more points (e.g., before our points were replaced with fewer ones), since
  // their blocks would be out of date (and we skip blocks from the top level, see skipBlocks()).

  lod.levels.length = nbOfLevels;

  // Determine how many of our leading points have sorted X values for their finite points (see Note #7 above), carrying
  // on from the last finite point that we have already processed, if any.

  let sortedLength = lod.sortedLength;

  if (sortedLength === from) {
    const previousIndex = previousFinitePoint(lod, xValues, yValues, sortedLength - 1);
    let previous = previousIndex >= 0 ? (xValues[previousIndex] as number) : Number.NEGATIVE_INFINITY;

    while (sortedLength < count) {
      const x = xValues[sortedLength] as number;
      const y = yValues[sortedLength] as number;

      if (x - x === 0 && y - y === 0) {
        if (x < previous) {
          break;
        }

        previous = x;
      }

      ++sortedLength;
    }

    lod.sortedLength = sortedLength;
  }

  lod.count = count;
};

// The result of a query (see query()), i.e. the index of the finite point with the minimum (and maximum) Y value of a
// range of points (or -1 if there is none), and whether that range has a gap.

let queryMinIndex = -1;
let queryMaxIndex = -1;
let queryHasGap = false;

let selectionStart = 0; // First point of the selection that we are making (see selectPoints() and Note #5 above).

// The points/blocks that query() goes through, for each level that it reaches (starting with our points), i.e. the
// start and the end of those that cover the beginning of its range and of those that cover the end of its range, which
// is enough for up to 31 levels of blocks (i.e. many more than we can have).
// Note: they are indices, so we keep them as integers, so that query() iterates over them as such, which is faster
//       (e.g., querying three noisy traces of 1,000,000 points is about 8% slower with a Float64Array in V8).

const QUERY_MAX_NB_OF_LEVELS = 32;

const querySegments = new Int32Array(4 * QUERY_MAX_NB_OF_LEVELS);

const query = (lod: LevelOfDetail, xValues: Float64Array, yValues: Float64Array, start: number, end: number): void => {
  // Query the given range of points, i.e. from the given start (included) to the given end (excluded), going through
  // the raw points and then the blocks (of the different levels) that cover our range, in order (see Note #9 above),
  // i.e. those that cover the beginning of our range, from our raw points to our biggest blocks, and then those that
  // cover the end of our range, from our biggest blocks to our raw points.
  // Note: this gets called for every column of every trace that we select the points of (see selectPoints()), and it
  //       is where most of that time is spent. So, we first determine the points/blocks that we need to go through
  //       (which only requires some integer arithmetic) and then go through them in one place, only using local
  //       variables, rather than use a helper function for the points/blocks of a level, which would have to be given
  //       (and to give back) our results so far, and which a JavaScript engine may not inline (e.g., selecting the
  //       points of noisy traces of 1,000,000 points is then about 1.2 times slower, be it with the JavaScript engine
  //       of Chrome or that of Safari).

  // Determine, for each level, the points/blocks up to the first block (of the next level) that is fully within our
  // range and those from the last block (of the next level) that is fully within our range, until we have reached our
  // top level or have nothing left, in which case what is left is all that we need to go through for that level.

  const levels = lod.levels;
  const nbOfLevels = levels.length;
  let lastStep = 0;
  let low = start;
  let high = end;

  for (; lastStep < nbOfLevels && low < high; ++lastStep) {
    const alignedLow = Math.min(high, (low + BLOCK_MASK) & ~BLOCK_MASK);
    const alignedHigh = Math.max(alignedLow, high & ~BLOCK_MASK);

    querySegments[4 * lastStep] = low;
    querySegments[4 * lastStep + 1] = alignedLow;
    querySegments[4 * lastStep + 2] = alignedHigh;
    querySegments[4 * lastStep + 3] = high;

    low = alignedLow >> BLOCK_SHIFT;
    high = alignedHigh >> BLOCK_SHIFT;
  }

  querySegments[4 * lastStep] = low;
  querySegments[4 * lastStep + 1] = high;

  // Go through our points/blocks, i.e. those that cover the beginning of our range (from our raw points to the last
  // level that we have reached) and then those that cover the end of our range (back to our raw points).

  let minIndex = -1;
  let maxIndex = -1;
  let minValue = Number.POSITIVE_INFINITY;
  let maxValue = Number.NEGATIVE_INFINITY;
  let hasGap = 0;

  for (let step = 0; step <= 2 * lastStep; ++step) {
    const segment = step <= lastStep ? 4 * step : 4 * (2 * lastStep - step) + 2;
    const segmentEnd = querySegments[segment + 1] as number;
    let i = querySegments[segment] as number;

    if (i >= segmentEnd) {
      continue;
    }

    if (segment < 4) {
      // Raw points.
      // Note: we use x - x === 0 to check whether x is finite since it is faster than Number.isFinite().

      for (; i < segmentEnd; ++i) {
        const x = xValues[i] as number;
        const y = yValues[i] as number;

        if (x - x === 0 && y - y === 0) {
          if (y < minValue) {
            minValue = y;
            minIndex = i;
          }

          if (y > maxValue) {
            maxValue = y;
            maxIndex = i;
          }
        } else {
          hasGap = 1;
        }
      }
    } else {
      // Blocks of the level of our segment.

      const { min, max, gap } = levels[(segment >> 2) - 1] as Level;

      for (; i < segmentEnd; ++i) {
        const blockMin = min[i] as number;

        if (blockMin >= 0) {
          const blockMax = max[i] as number;
          const blockMinValue = yValues[blockMin] as number;
          const blockMaxValue = yValues[blockMax] as number;

          if (blockMinValue < minValue) {
            minValue = blockMinValue;
            minIndex = blockMin;
          }

          if (blockMaxValue > maxValue) {
            maxValue = blockMaxValue;
            maxIndex = blockMax;
          }
        }

        hasGap |= gap[i] as number;
      }
    }
  }

  queryMinIndex = minIndex;
  queryMaxIndex = maxIndex;
  queryHasGap = hasGap !== 0;
};

const lowerBound = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  start: number,
  end: number,
  value: number
): number => {
  // Return the index of the first of the given points, between the given start and end, from which the first finite
  // point (if any) has an X value that is not less than the given value (or the given end if there is none), see Note
  // #7 above.
  // Note: if there is no finite point from our middle point to our high point, then our middle point is like our high
  //       point.

  let low = start;
  let high = end;

  while (low < high) {
    const middle = (low + high) >>> 1;
    const finite = skipBlocks(lod, xValues, yValues, middle, high, false);

    if (finite < high && (xValues[finite] as number) < value) {
      low = finite + 1;
    } else {
      high = middle;
    }
  }

  return low;
};

const gallopingLowerBound = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  start: number,
  end: number,
  value: number,
  guess: number
): number => {
  // Same as lowerBound(), but starting from a guess of what we are looking for (e.g., where the next column boundary
  // is expected to be in selectPoints()), i.e. we look at the points that are further and further away from our guess
  // (backwards if our guess is at or after what we are looking for, and forwards otherwise) until we know between which
  // of them what we are looking for is. So, the closer our guess, the fewer points we look at (e.g., two or three of
  // them if our guess is at most one point away, rather than about twice as many as there are bits in the number of
  // points between our start and what we are looking for, if our guess is our start, i.e. if we have no guess).
  // Note: most of the points that we look at are far from one another (i.e. each of them is costly to access), which
  //       is why it matters to look at as few of them as possible (e.g., selecting the points of noisy traces of
  //       1,000,000 evenly spaced points is about 1.2 times faster with a guess than without one).

  let low = start;
  let high = Math.min(Math.max(guess, start), end);
  let step = 1;

  if (high > start) {
    const finite = skipBlocks(lod, xValues, yValues, high, end, false);

    if (finite === end || (xValues[finite] as number) >= value) {
      // Our guess is at or after what we are looking for, so look backwards for a point that is before it.
      // Note: if there is no finite point from the point that we look at to our high point, then the point that we
      //       look at is like our high point (see lowerBound()).

      for (let probe = high - step; probe > start; probe = high - step) {
        const probeFinite = skipBlocks(lod, xValues, yValues, probe, high, false);

        if (probeFinite < high && (xValues[probeFinite] as number) < value) {
          low = probeFinite + 1;

          break;
        }

        high = probe;
        step *= 2;
      }

      return lowerBound(lod, xValues, yValues, low, high, value);
    }

    // Our guess is before what we are looking for, so look forwards from the point after the finite point that told
    // us so.

    low = finite + 1;
    high = low;
  }

  while (high < end) {
    const finite = skipBlocks(lod, xValues, yValues, high, end, false);

    if (finite === end || (xValues[finite] as number) >= value) {
      break;
    }

    low = finite + 1;
    high = finite + step;
    step *= 2;
  }

  return lowerBound(lod, xValues, yValues, low, Math.min(high, end), value);
};

const upperBound = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  start: number,
  end: number,
  value: number
): number => {
  // Same as lowerBound(), but for an X value that is greater than the given value.

  let low = start;
  let high = end;

  while (low < high) {
    const middle = (low + high) >>> 1;
    const finite = skipBlocks(lod, xValues, yValues, middle, high, false);

    if (finite < high && (xValues[finite] as number) <= value) {
      low = finite + 1;
    } else {
      high = middle;
    }
  }

  return low;
};

export const visibleRange = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  count: number,
  xMin: number,
  xMax: number
): [start: number, end: number] => {
  // Return the range of the given points (whose finite points must have sorted X values, see Note #7 above) that we
  // need to draw for the given X range, i.e. the points within that range, as well as the points just before and after
  // it (so that our trace goes all the way to the edges of our plotting area).
  // Note: our level of detail must be up to date (see update()).

  const start = lowerBound(lod, xValues, yValues, 0, count, xMin);
  const end = upperBound(lod, xValues, yValues, start, count, xMax);

  return [Math.max(0, start - 1), Math.min(count, end + 1)];
};

export const neighbouringPoints = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  count: number,
  x: number
): [before: number, after: number] => {
  // Return the index of the last finite point, of the given points (whose finite points must have sorted X values, see
  // Note #7 above), that has an X value less than the given X value (or -1 if there is none), and the index of the
  // first finite point that has an X value not less than it (or the given number of points if there is none), e.g., so
  // that we can determine the point that gets hovered.
  // Note #1: our level of detail must be up to date (see update()).
  // Note #2: lowerBound() returns the point after the last finite point that has an X value less than the given X value
  //          (or our first point if there is none).

  const index = lowerBound(lod, xValues, yValues, 0, count, x);

  return [index - 1, skipBlocks(lod, xValues, yValues, index, count, false)];
};

const maxNbOfSelectedPoints = (nbOfColumns: number): number => {
  // Return the maximum number of points that selectPoints() may select for the given number of columns, if our points
  // have no gap (see Note #4 above), i.e. four points for each of our ranges of points (see selectPoints()), as well as
  // the first point of our selection, which gets selected on its own (see Note #5 above).

  return 4 * (nbOfColumns + 2) + 1;
};

const selectionIndices = (selection: LevelOfDetailSelection, nbOfPoints: number, nbOfNewPoints: number): Int32Array => {
  // Return the indices of the given selection, which has the given number of points, making sure that it can hold the
  // given number of new points (see Note #4 above).

  if (nbOfPoints + nbOfNewPoints > selection.indices.length) {
    const indices = new Int32Array(Math.max(nbOfPoints + nbOfNewPoints, 2 * selection.indices.length));

    indices.set(selection.indices.subarray(0, nbOfPoints));

    selection.indices = indices;
  }

  return selection.indices;
};

const skipBlocks = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  from: number,
  end: number,
  gaps: boolean
): number => {
  // Return the index of the first point, from the given point (included) to the given end (excluded), that is a gap (if
  // we are looking for gaps) or that is finite (otherwise), or the given end if there is none. To do so, we skip the
  // biggest blocks that we can, i.e. those that have no gap (if we are looking for gaps) or no finite point
  // (otherwise), see Note #4 above.
  // Note: a block that extends beyond our end can be skipped too, since none of its points before our end can be what
  //       we are looking for, in which case we are done.

  // Check our first point straight away, since it is often what we are looking for (e.g., a finite point when looking
  // for the first point of a column, see lowerBound()), in which case there is no need to check whether we can skip
  // some blocks.

  if (from < end && isGap(xValues, yValues, from) === gaps) {
    return from;
  }

  const levels = lod.levels;
  let i = from;

  while (i < end) {
    let skipped = false;

    for (let levelIndex = i % BLOCK_SIZE === 0 ? levels.length - 1 : -1; levelIndex >= 0; --levelIndex) {
      const blockSize = BLOCK_SIZE ** (levelIndex + 1);

      if (i % blockSize === 0) {
        const level = levels[levelIndex] as Level;
        const block = i / blockSize;

        if (gaps ? level.gap[block] === 0 : level.min[block] === -1) {
          i += blockSize;
          skipped = true;

          break;
        }
      }
    }

    if (!skipped) {
      if (isGap(xValues, yValues, i) === gaps) {
        return i;
      }

      ++i;
    }
  }

  return Math.min(i, end);
};

const selectRunPoints = (
  selection: LevelOfDetailSelection,
  nbOfPoints: number,
  start: number,
  end: number,
  minIndex: number,
  maxIndex: number
): number => {
  // Select the first point of the given run of finite points, its points with the given minimum and maximum Y values
  // (in order), and its last point, add their index to the given selection (which already has the given number of
  // points), and return the new number of points.

  const indices = selectionIndices(selection, nbOfPoints, 4);
  const last = end - 1;
  const firstExtremum = Math.min(minIndex, maxIndex);
  const secondExtremum = Math.max(minIndex, maxIndex);
  let res = nbOfPoints;

  indices[res++] = start;

  if (firstExtremum > start && firstExtremum < last) {
    indices[res++] = firstExtremum;
  }

  if (secondExtremum > start && secondExtremum < last && secondExtremum !== firstExtremum) {
    indices[res++] = secondExtremum;
  }

  if (last > start) {
    indices[res++] = last;
  }

  return res;
};

const selectFiniteRunPoints = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  start: number,
  end: number,
  selection: LevelOfDetailSelection,
  nbOfPoints: number,
  minIndex: number,
  maxIndex: number
): number => {
  // Select the points of the given run of finite points, which minimum and maximum Y values are known, unless it starts
  // our selection or follows a gap, in which case select its first point and the points of the rest of it (see Note #5
  // above).

  if ((start !== selectionStart && !isGap(xValues, yValues, start - 1)) || end - start === 1) {
    return selectRunPoints(selection, nbOfPoints, start, end, minIndex, maxIndex);
  }

  selectionIndices(selection, nbOfPoints, 1)[nbOfPoints] = start;

  query(lod, xValues, yValues, start + 1, end);

  return selectRunPoints(selection, nbOfPoints + 1, start + 1, end, queryMinIndex, queryMaxIndex);
};

const selectRangePoints = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  start: number,
  end: number,
  selection: LevelOfDetailSelection,
  nbOfPoints: number
): number => {
  // Select the points of the given range (see Note #1 and Note #4 above), add their index to the given selection (which
  // already has the given number of points), and return the new number of points.

  // Select all the points of a range that has up to four of them.

  if (end - start <= 4) {
    const indices = selectionIndices(selection, nbOfPoints, end - start);
    let res = nbOfPoints;

    for (let i = start; i < end; ++i) {
      indices[res++] = i;
    }

    return res;
  }

  // Select the first, minimum, maximum, and last points of a range that has no gap.

  query(lod, xValues, yValues, start, end);

  if (!queryHasGap) {
    return selectFiniteRunPoints(
      lod,
      xValues,
      yValues,
      start,
      end,
      selection,
      nbOfPoints,
      queryMinIndex,
      queryMaxIndex
    );
  }

  // Our range has gaps, so select the first point of each gap and the points of each run of finite points.

  let res = nbOfPoints;
  let i = start;

  while (i < end) {
    if (isGap(xValues, yValues, i)) {
      selectionIndices(selection, res, 1)[res++] = i;

      i = skipBlocks(lod, xValues, yValues, i + 1, end, false);
    } else {
      const runEnd = skipBlocks(lod, xValues, yValues, i + 1, end, true);

      query(lod, xValues, yValues, i, runEnd);

      res = selectFiniteRunPoints(lod, xValues, yValues, i, runEnd, selection, res, queryMinIndex, queryMaxIndex);
      i = runEnd;
    }
  }

  return res;
};

const GUESS_TOLERANCE = 0.125;

export const selectPoints = (
  lod: LevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  start: number,
  end: number,
  xMin: number,
  xMax: number,
  nbOfColumns: number
): LevelOfDetailSelection => {
  // Select the points, in the given range (see visibleRange()), that we need to draw for the given X range split into
  // the given number of columns (see Note #1 and Note #4 above).
  // Note: our level of detail must be up to date (see update()).

  // Our points are selected range by range, i.e. iteration k selects the points of [b(k - 1), b(k)), where b(-1) is our
  // start, b(k) is the first point from which the first finite point has an X value that is not less than boundary(k)
  // (for 0 <= k <= nbOfColumns, see lowerBound()), and b(nbOfColumns + 1) is our end.

  const columnWidth = (xMax - xMin) / nbOfColumns;
  const boundary = (k: number): number => (k === nbOfColumns ? xMax : xMin + k * columnWidth);
  let selection = lod.selection;

  selectionStart = start;

  let iteration = 0;
  let rangeStart = start;
  let nbOfPoints = 0;

  // Check whether we can reuse (some of) our previous selection (see Note #6 above), i.e. resume from the range that
  // contains the last finite point before the first point that may have changed (or the end of our previous or current
  // range of points, whichever comes first).
  // Note: the ranges before that range only depend on the points up to that finite point (see lowerBound()), so they
  //       cannot have changed, as long as that finite point is within both our previous and current ranges of points.

  if (
    selection &&
    selection.xMin === xMin &&
    selection.xMax === xMax &&
    selection.nbOfColumns === nbOfColumns &&
    selection.start === start
  ) {
    const finitePoint = previousFinitePoint(
      lod,
      xValues,
      yValues,
      Math.min(selection.validCount, selection.end, end) - 1
    );

    if (finitePoint >= start) {
      // Determine the last boundary that is not greater than the X value of our finite point, if any.

      const x = xValues[finitePoint] as number;
      let k = Math.max(-1, Math.min(nbOfColumns, Math.floor((x - xMin) / columnWidth)));

      while (k < nbOfColumns && boundary(k + 1) <= x) {
        ++k;
      }

      while (k >= 0 && boundary(k) > x) {
        --k;
      }

      if (k >= 0) {
        iteration = k + 1;
        rangeStart = lowerBound(lod, xValues, yValues, start, end, boundary(k));

        // Keep our previously selected points that come before our range start.

        let low = 0;
        let high = selection.nbOfPoints;

        while (low < high) {
          const middle = (low + high) >>> 1;

          if ((selection.indices[middle] as number) < rangeStart) {
            low = middle + 1;
          } else {
            high = middle;
          }
        }

        nbOfPoints = low;
      }
    }
  }

  // Make sure that our selection exists and is big enough.

  const capacity = maxNbOfSelectedPoints(nbOfColumns);

  if (!selection || selection.indices.length < capacity) {
    selection = {
      indices: new Int32Array(capacity),
      nbOfPoints: 0,
      firstChanged: 0,
      xMin,
      xMax,
      nbOfColumns,
      start,
      end,
      validCount: 0
    };

    iteration = 0;
    rangeStart = start;
    nbOfPoints = 0;
  }

  // Select our points from our range start, i.e. for each of our columns, and then for our last range (which has all of
  // our remaining points, if any, once we have no finite point left, see Note #6 above).
  // Note: we keep track of the first finite point from our range start, so that we don't have to look for it again for
  //       each of our ranges that is empty (e.g., for each column within a long gap, which we would otherwise have to
  //       skip again, see lowerBound()).

  selection.firstChanged = nbOfPoints;

  let nextFinitePoint = -1;
  let rangeLength = 0; // Number of points of our previous (non-empty) range.
  let guessRangeLength = false; // Whether to expect our next range to have about as many points as our previous one.

  for (; iteration <= nbOfColumns; ++iteration) {
    if (nextFinitePoint < rangeStart) {
      nextFinitePoint = skipBlocks(lod, xValues, yValues, rangeStart, end, false);

      if (nextFinitePoint === end) {
        break;
      }
    }

    const value = iteration === nbOfColumns ? xMax : xMin + iteration * columnWidth;

    if ((xValues[nextFinitePoint] as number) < value) {
      // Look for the end of our range, expecting our range to have as many points as our previous range, as long as
      // our previous range had about as many points as the one before it (i.e. within GUESS_TOLERANCE of it), which is
      // the case of the columns of a trace whose points are (more or less) evenly spaced. Otherwise, a guess is as
      // likely to make things slower as it is to make them faster (e.g., with bursts of points), so we don't make one.

      const rangeEnd = gallopingLowerBound(
        lod,
        xValues,
        yValues,
        nextFinitePoint + 1,
        end,
        value,
        guessRangeLength ? rangeStart + rangeLength : 0
      );
      const newRangeLength = rangeEnd - rangeStart;

      nbOfPoints = selectRangePoints(lod, xValues, yValues, rangeStart, rangeEnd, selection, nbOfPoints);
      guessRangeLength = Math.abs(newRangeLength - rangeLength) <= GUESS_TOLERANCE * newRangeLength;
      rangeLength = newRangeLength;
      rangeStart = rangeEnd;
    }
  }

  nbOfPoints = selectRangePoints(lod, xValues, yValues, rangeStart, end, selection, nbOfPoints);

  selection.nbOfPoints = nbOfPoints;
  selection.xMin = xMin;
  selection.xMax = xMax;
  selection.nbOfColumns = nbOfColumns;
  selection.start = start;
  selection.end = end;
  selection.validCount = Number.POSITIVE_INFINITY;

  lod.selection = selection;

  return selection;
};
