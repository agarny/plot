import { describe, expect, it } from 'bun:test';

import { isFinitePoint, randomGenerator } from '../../test.utils';
import {
  buildLevel,
  coveringRange,
  create,
  type PathLevelOfDetail,
  invalidate,
  MAX_LEVEL_RATIO,
  MIN_NB_OF_POINTS_TO_DROP_LEVELS,
  memoryUsage,
  type PathLevel,
  selectLevel,
  update,
  updatedLevel
} from './pathLevelOfDetailUtils';

// Some helpers.

const NB_OF_LEVELS = 11;

const updateLevels = (lod: PathLevelOfDetail, xValues: Float64Array, yValues: Float64Array): void => {
  // Update all of the levels of the given level of detail (see Note #5 of pathLevelOfDetailUtils.ts).

  for (let level = 0; level < NB_OF_LEVELS; ++level) {
    updatedLevel(lod, xValues, yValues, level);
  }
};

const levelOfDetail = (
  xValues: Float64Array,
  yValues: Float64Array,
  count: number = xValues.length
): PathLevelOfDetail => {
  // Return a level of detail for the given points, with all of its levels up to date.

  const res = create();

  update(res, xValues, yValues, count);
  updateLevels(res, xValues, yValues);

  return res;
};

const points = (values: [number, number][]): [Float64Array, Float64Array] => {
  return [Float64Array.from(values, ([x]) => x), Float64Array.from(values, ([, y]) => y)];
};

const levelIndices = (
  lod: PathLevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  level: number
): number[] => {
  // Return the indices of the points of the given level, once up to date.

  const pathLevel = updatedLevel(lod, xValues, yValues, level);

  return pathLevel ? Array.from(pathLevel.indices.subarray(0, pathLevel.count)) : [];
};

const checkLevels = (lod: PathLevelOfDetail, xValues: Float64Array, yValues: Float64Array, count: number): void => {
  // Check that each of our levels has the points that it should have (see Note #1 and Note #4 of
  // pathLevelOfDetailUtils.ts), i.e. that it starts with our first point and ends with our last point (or the first
  // point of our last gap), that it replaces each gap with its first point and has the points before and after it, and
  // that all of the points between two of its consecutive points are within its tolerance of the segment between them.

  let nbOfFinitePoints = 0;

  for (let i = 0; i < count; ++i) {
    if (isFinitePoint(xValues, yValues, i)) {
      ++nbOfFinitePoints;
    }
  }

  expect(lod.count).toBe(count);

  if (nbOfFinitePoints === 0) {
    expect(lod.levels).toEqual([]);
  }

  let lastPoint = count - 1;

  while (
    lastPoint > 0 &&
    !isFinitePoint(xValues, yValues, lastPoint) &&
    !isFinitePoint(xValues, yValues, lastPoint - 1)
  ) {
    --lastPoint;
  }

  updateLevels(lod, xValues, yValues);

  for (const pathLevel of lod.levels) {
    const indices = levelIndices(lod, xValues, yValues, pathLevel.level);
    const kept = new Set(indices);
    const scale = 4 ** pathLevel.level; // Our tolerances are our sizes divided by 4^level (see Note #1).
    const u = (index: number): number => (((xValues[index] as number) - lod.xOrigin) / lod.xSize) * scale;
    const v = (index: number): number => (((yValues[index] as number) - lod.yOrigin) / lod.ySize) * scale;

    expect(indices[0]).toBe(0);
    expect(indices.at(-1)).toBe(lastPoint);

    for (let k = 1; k < indices.length; ++k) {
      expect((indices[k] as number) > (indices[k - 1] as number)).toBe(true);
    }

    for (let i = 0; i < count; ++i) {
      if (!isFinitePoint(xValues, yValues, i)) {
        // A gap is replaced with its first point, and the points before and after it are kept.

        const firstOfGap = i === 0 || isFinitePoint(xValues, yValues, i - 1);

        expect(kept.has(i)).toBe(firstOfGap);

        if (i > 0 && firstOfGap) {
          expect(kept.has(i - 1)).toBe(true);
        }

        if (i + 1 < count && isFinitePoint(xValues, yValues, i + 1)) {
          expect(kept.has(i + 1)).toBe(true);
        }
      }
    }

    for (let k = 1; k < indices.length; ++k) {
      const a = indices[k - 1] as number;
      const b = indices[k] as number;

      if (!isFinitePoint(xValues, yValues, a) || !isFinitePoint(xValues, yValues, b)) {
        continue;
      }

      const vx = u(b) - u(a);
      const vy = v(b) - v(a);
      const squaredLength = vx * vx + vy * vy;

      for (let i = a + 1; i < b; ++i) {
        const px = u(i) - u(a);
        const py = v(i) - v(a);
        const t = squaredLength > 0 ? Math.max(0, Math.min(1, (px * vx + py * vy) / squaredLength)) : 0;

        expect(Math.hypot(px - t * vx, py - t * vy)).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  }
};

const curve = (nbOfPoints: number, offset: number = 0): [Float64Array, Float64Array] => {
  // Return a Lissajous curve, i.e. a smooth trace which X values are not sorted, like a phase plot.

  return [
    Float64Array.from({ length: nbOfPoints }, (_value, i) => offset + Math.sin((60 * i) / nbOfPoints)),
    Float64Array.from({ length: nbOfPoints }, (_value, i) => Math.sin((80 * i) / nbOfPoints))
  ];
};

const randomWalk = (random: () => number, nbOfPoints: number, gaps: boolean): [Float64Array, Float64Array] => {
  // Return a random walk (i.e. a trace which X values are not sorted) which steps get bigger as it goes (so that its
  // range grows and our levels get rebuilt), with some isolated gaps and runs of gaps, if requested.

  const xValues = new Float64Array(nbOfPoints);
  const yValues = new Float64Array(nbOfPoints);
  let x = 0;
  let y = 0;
  let gapLength = 0;

  for (let i = 0; i < nbOfPoints; ++i) {
    const step = 0.001 * (1 + i / 100);

    x += step * (random() - 0.5);
    y += step * (random() - 0.5);

    xValues[i] = x;
    yValues[i] = y;

    if (gaps) {
      if (gapLength === 0 && random() < 0.005) {
        gapLength = 1 + Math.floor(20 * random());
      }

      if (gapLength > 0) {
        --gapLength;

        if (random() < 0.5) {
          xValues[i] = Number.NaN;
        } else {
          yValues[i] = Number.POSITIVE_INFINITY;
        }
      } else if (random() < 0.01) {
        xValues[i] = Number.NaN;
      }
    }
  }

  return [xValues, yValues];
};

const processIncrementally = (
  random: () => number,
  lod: PathLevelOfDetail,
  xValues: Float64Array,
  yValues: Float64Array,
  check: boolean
): Set<number> => {
  // Process the given points bit by bit, like a simulation would, i.e. with their last point changing every time (it
  // gets retrieved again), checking our levels every time, if requested, and return the X sizes that we had.

  const nbOfPoints = xValues.length;
  const res = new Set<number>();
  let count = 0;

  while (count < nbOfPoints) {
    const newCount = Math.min(nbOfPoints, count + 1 + Math.floor(300 * random()));

    if (count > 0) {
      // Change our last point, and then put it back, so that our level of detail must update it.

      const lastY = yValues[count - 1] as number;

      yValues[count - 1] = lastY + 0.001;

      invalidate(lod, count - 1);
      update(lod, xValues, yValues, count);

      yValues[count - 1] = lastY;

      invalidate(lod, count - 1);
    }

    update(lod, xValues, yValues, newCount);
    updateLevels(lod, xValues, yValues);

    res.add(lod.xSize);

    count = newCount;

    if (check) {
      checkLevels(lod, xValues, yValues, count);
    }
  }

  return res;
};

// create() and memoryUsage().

describe('create() and memoryUsage()', () => {
  it('creates an empty level of detail', () => {
    const lod = create();

    expect(lod.count).toBe(0);
    expect(lod.xSize).toBe(0);
    expect(lod.levels).toEqual([]);
    expect(memoryUsage(lod)).toBe(0);
  });

  it('returns the memory used by its levels', () => {
    const [xValues, yValues] = curve(1000);
    const lod = levelOfDetail(xValues, yValues);

    expect(memoryUsage(lod)).toBe(lod.levels.reduce((sum, level) => sum + level.indices.byteLength, 0));
    expect(memoryUsage(lod)).toBeGreaterThan(0);
  });
});

// update().

describe('update()', () => {
  it('replaces consecutive points with a segment if they are within its tolerance of it', () => {
    // Our X size is 1 and our Y size is 2^-6 (i.e. the smallest power of two that is at least 0.01), so our middle
    // point is 0.64 tolerances away from the segment between our first and last points at level 0, and 2.56 tolerances
    // away at level 1 (since our tolerances get four times smaller from one level to the next).

    const [xValues, yValues] = points([
      [0, 0],
      [0.5, 0.01],
      [1, 0]
    ]);
    const lod = levelOfDetail(xValues, yValues);

    expect([lod.xOrigin, lod.yOrigin, lod.xSize, lod.ySize]).toEqual([0, 0, 1, 2 ** -6]);
    expect(levelIndices(lod, xValues, yValues, 0)).toEqual([0, 2]);
    expect(levelIndices(lod, xValues, yValues, 1)).toEqual([0, 1, 2]);
    expect(lod.levels.length).toBe(11);

    checkLevels(lod, xValues, yValues, xValues.length);
  });

  it('greatly reduces the number of points of a smooth trace', () => {
    const [xValues, yValues] = curve(100000);
    const lod = levelOfDetail(xValues, yValues);

    // Level 5 has tolerances of 2^-10 times our sizes, i.e. about a third of a pixel for a plot that is about 700
    // pixels wide and high.

    expect(levelIndices(lod, xValues, yValues, 5).length).toBeLessThan(2000);

    checkLevels(lod, xValues, yValues, xValues.length);
  });

  it('ends a segment at a gap and replaces consecutive gaps with the first of them', () => {
    const [xValues, yValues] = points([
      [Number.NaN, 0],
      [0, 0],
      [0.5, 0],
      [Number.NaN, 0],
      [0, Number.NaN],
      [0.75, 0],
      [1, 0],
      [Number.POSITIVE_INFINITY, 0],
      [0.5, 0.5],
      [Number.NaN, Number.NaN]
    ]);
    const lod = levelOfDetail(xValues, yValues);

    expect(levelIndices(lod, xValues, yValues, 0)).toEqual([0, 1, 2, 3, 5, 6, 7, 8, 9]);

    checkLevels(lod, xValues, yValues, xValues.length);
  });

  it('keeps the precision of values with a large offset', () => {
    const [xValues, yValues] = curve(10000, 1e9);
    const lod = levelOfDetail(xValues, yValues);

    expect(lod.xOrigin).toBe(1e9);
    expect(levelIndices(lod, xValues, yValues, 5).length).toBeLessThan(1000);

    checkLevels(lod, xValues, yValues, xValues.length);
  });

  it('has big enough sizes for values that are all the same and for a range that Math.log2() rounds down', () => {
    for (const [x, y] of [
      [-5, 7],
      [0, 0]
    ] as [number, number][]) {
      const [xValues, yValues] = points([
        [x, y],
        [x, y]
      ]);
      const lod = levelOfDetail(xValues, yValues);

      expect(lod.xSize).toBeGreaterThan(0);
      expect(lod.ySize).toBeGreaterThan(0);

      checkLevels(lod, xValues, yValues, xValues.length);
    }

    const RANGE = 2 ** -60 * (1 + 2 ** -52);

    const [xValues, yValues] = points([
      [0, 0],
      [RANGE, 1]
    ]);

    expect(2 ** Math.ceil(Math.log2(RANGE))).toBeLessThan(RANGE);
    expect(levelOfDetail(xValues, yValues).xSize).toBe(2 ** -59);
  });

  it('has no sizes and no levels if it has no finite points', () => {
    const [xValues, yValues] = points([
      [Number.NaN, 0],
      [0, Number.NaN]
    ]);
    const lod = levelOfDetail(xValues, yValues);

    expect(lod.count).toBe(2);
    expect(lod.xSize).toBe(0);
    expect(lod.levels).toEqual([]);
    expect(selectLevel(lod, xValues, yValues, 1, 1)).toBeUndefined();
  });

  it('processes new points incrementally, rebuilding its levels when needed', () => {
    const random = randomGenerator(456);

    for (const gaps of [false, true]) {
      const [xValues, yValues] = randomWalk(random, 10000, gaps);
      const xSizes = processIncrementally(random, create(), xValues, yValues, true);

      expect(xSizes.size).toBeGreaterThan(2);
    }
  });

  it('starts again from scratch if its points are not a continuation of the ones it was last updated with', () => {
    // A path level of detail may get updated with some values, then with other values (e.g. if the traces of a plot
    // have changed in the meantime), and then with a continuation of the first values, in which case it must not keep
    // what it did for the other values (see Note #8 of pathLevelOfDetailUtils.ts).

    const random = randomGenerator(852);
    const [xBuffer, yBuffer] = randomWalk(random, 3000, true);
    const [otherXValues, otherYValues] = randomWalk(random, 3000, true);
    const xValues = xBuffer.subarray(0, 3000);
    const yValues = yBuffer.subarray(0, 3000);
    const lod = create();

    update(lod, xBuffer.subarray(0, 2000), yBuffer.subarray(0, 2000), 2000);
    updateLevels(lod, xBuffer.subarray(0, 2000), yBuffer.subarray(0, 2000));
    update(lod, otherXValues, otherYValues, 3000);
    updateLevels(lod, otherXValues, otherYValues);
    update(lod, xValues, yValues, 3000);

    checkLevels(lod, xValues, yValues, 3000);

    const freshLod = levelOfDetail(xValues, yValues);

    expect([lod.xSize, lod.ySize]).toEqual([freshLod.xSize, freshLod.ySize]);

    for (const pathLevel of freshLod.levels) {
      expect(levelIndices(lod, xValues, yValues, pathLevel.level)).toEqual(
        levelIndices(freshLod, xValues, yValues, pathLevel.level)
      );
    }

    // The very same values are assumed not to have changed, so nothing gets taken into account again, i.e. not even a
    // change to them.

    const FINEST_LEVEL = NB_OF_LEVELS - 1;

    const indices = levelIndices(lod, xValues, yValues, FINEST_LEVEL);

    yValues[1500] = (yValues[1500] as number) + 1000;

    update(lod, xValues, yValues, 3000);

    expect(levelIndices(lod, xValues, yValues, FINEST_LEVEL)).toEqual(indices);
  });

  it('gets the same levels whether it processes its points incrementally or in one go', () => {
    // Some points which range is that of their first points, so that our sizes are the same either way (see Note #6 of
    // pathLevelOfDetailUtils.ts).

    const random = randomGenerator(654);

    for (const gaps of [false, true]) {
      const [xValues, yValues] = randomWalk(random, 5000, gaps);

      xValues[0] = -10;
      yValues[0] = -10;
      xValues[1] = 10;
      yValues[1] = 10;

      const lod = create();

      processIncrementally(random, lod, xValues, yValues, false);

      const freshLod = levelOfDetail(xValues, yValues);

      expect(lod.levels.length).toBe(freshLod.levels.length);

      for (const pathLevel of lod.levels) {
        expect(levelIndices(lod, xValues, yValues, pathLevel.level)).toEqual(
          levelIndices(freshLod, xValues, yValues, pathLevel.level)
        );
      }
    }
  });

  it('does nothing if it has already processed the given points', () => {
    const [xValues, yValues] = curve(100);
    const lod = levelOfDetail(xValues, yValues);
    const levels = lod.levels;

    update(lod, xValues, yValues, 50);

    expect(lod.count).toBe(100);
    expect(lod.levels).toBe(levels);
  });

  it('drops its finest levels if they hardly reduce its number of points', () => {
    // Some noisy points along a line, so that only our coarsest levels (which tolerances are bigger than our noise)
    // reduce our number of points.

    const NB_OF_POINTS = MIN_NB_OF_POINTS_TO_DROP_LEVELS;

    const random = randomGenerator(321);
    const xValues = Float64Array.from({ length: NB_OF_POINTS }, (_value, i) => i / NB_OF_POINTS);
    const yValues = Float64Array.from({ length: NB_OF_POINTS }, () => 0.001 * random());
    const lod = levelOfDetail(xValues, yValues, NB_OF_POINTS - 1);

    // We don't drop any level until we have enough points.

    expect(lod.levels.length).toBe(11);

    // Now that we have enough points, we drop our finest levels, but only once they get updated (see Note #5 and Note
    // #7 of pathLevelOfDetailUtils.ts).

    update(lod, xValues, yValues, NB_OF_POINTS);

    expect(lod.levels.length).toBe(11);

    updateLevels(lod, xValues, yValues);

    expect(lod.levels.length).toBeGreaterThan(0);
    expect(lod.levels.length).toBeLessThan(11);
    expect((lod.levels.at(-1)?.count ?? 0) <= MAX_LEVEL_RATIO * NB_OF_POINTS).toBe(true);

    checkLevels(lod, xValues, yValues, NB_OF_POINTS);
  });

  it('stops updating a level as soon as it has too many points, and drops it', () => {
    // Some noisy points along a line (see above), which we process in one go and incrementally, so that a level that we
    // drop gets processed from scratch and from its snapshot (see Note #5 and Note #7 of pathLevelOfDetailUtils.ts).

    const NB_OF_POINTS = MIN_NB_OF_POINTS_TO_DROP_LEVELS;

    const random = randomGenerator(987);
    const xValues = Float64Array.from({ length: NB_OF_POINTS }, (_value, i) => i / NB_OF_POINTS);
    const yValues = Float64Array.from({ length: NB_OF_POINTS }, () => 0.001 * random());
    const lod = create();

    update(lod, xValues, yValues, NB_OF_POINTS);

    const levels = [...lod.levels];

    updateLevels(lod, xValues, yValues);

    const nbOfLevels = lod.levels.length;
    const droppedLevel = levels[nbOfLevels];

    expect(nbOfLevels).toBeGreaterThan(0);
    expect(nbOfLevels).toBeLessThan(NB_OF_LEVELS);

    // Our first dropped level stopped being updated as soon as it had too many points, and our finer levels were not
    // updated at all.

    expect(droppedLevel?.count).toBe(MAX_LEVEL_RATIO * NB_OF_POINTS + 1);
    expect(droppedLevel?.processedCount).toBe(0);
    expect(levels.slice(nbOfLevels + 1).every((level) => level.processedCount === 0)).toBe(true);

    // We drop the same levels if we process our points incrementally.

    const incrementalLod = levelOfDetail(xValues, yValues, NB_OF_POINTS - 1);

    update(incrementalLod, xValues, yValues, NB_OF_POINTS);
    updateLevels(incrementalLod, xValues, yValues);

    expect(incrementalLod.levels.length).toBe(nbOfLevels);

    checkLevels(lod, xValues, yValues, NB_OF_POINTS);
  });

  it('drops a level that has too many points because of gaps', () => {
    // Some points, every other one of which is a gap, so that each of them is one of the points of our levels, but none
    // of them is the end of a segment.

    const NB_OF_POINTS = MIN_NB_OF_POINTS_TO_DROP_LEVELS;

    const xValues = Float64Array.from({ length: NB_OF_POINTS }, (_value, i) => (i % 2 ? Number.NaN : i));
    const yValues = Float64Array.from({ length: NB_OF_POINTS }, (_value, i) => i);
    const lod = create();

    update(lod, xValues, yValues, NB_OF_POINTS);

    expect(lod.levels.length).toBe(NB_OF_LEVELS);
    expect(updatedLevel(lod, xValues, yValues, 0)).toBeUndefined();
    expect(lod.levels).toEqual([]);
  });

  it('has no levels if the range of its values is too big for its sizes to be finite', () => {
    // A range of 10^308, i.e. more than 2^1023, so that our X size would be infinite and our X values would all be 0
    // once relative to our origin and divided by our X size, i.e. our level 0 would only keep our first and last points
    // (see Note #6 of pathLevelOfDetailUtils.ts).

    const [xBuffer, yBuffer] = points([
      [-5e307, 0],
      [0, 1],
      [5e307, 0],
      [0, 1],
      [-5e307, 0],
      [1, 2]
    ]);
    const xValues = xBuffer.subarray(0, 5);
    const yValues = yBuffer.subarray(0, 5);
    const lod = levelOfDetail(xValues, yValues);

    expect(lod.xSize).toBe(Number.POSITIVE_INFINITY);
    expect(lod.levels).toEqual([]);
    expect(memoryUsage(lod)).toBe(0);
    expect(updatedLevel(lod, xValues, yValues, 0)).toBeUndefined();
    expect(selectLevel(lod, xValues, yValues, 1, 1)).toBeUndefined();
    expect(selectLevel(lod, xValues, yValues, Number.POSITIVE_INFINITY, 1)).toBeUndefined();

    // Nothing changes when we get new points (since the range of our values cannot get any bigger).

    update(lod, xBuffer, yBuffer, xBuffer.length);

    expect(lod.count).toBe(xBuffer.length);
    expect(lod.xSize).toBe(Number.POSITIVE_INFINITY);
    expect(lod.levels).toEqual([]);
    expect(selectLevel(lod, xBuffer, yBuffer, 1, 1)).toBeUndefined();
  });

  it('only updates a level when it is needed, catching up from where it was', () => {
    // Process some points bit by bit, like a simulation would (see processIncrementally()), but only update some of our
    // levels: level 2 every time, level 4 every fifth time, and level 6 only at the end. Each of them should then be
    // the same as if we processed our points in one go (their range is that of their first points, so that our sizes
    // are the same either way).

    const random = randomGenerator(246);
    const [xValues, yValues] = randomWalk(random, 3000, true);

    xValues[0] = -10;
    yValues[0] = -10;
    xValues[1] = 10;
    yValues[1] = 10;

    const lod = create();
    let count = 0;
    let step = 0;

    while (count < xValues.length) {
      const newCount = Math.min(xValues.length, count + 1 + Math.floor(100 * random()));

      invalidate(lod, Math.max(1, count - 1));
      update(lod, xValues, yValues, newCount);

      updatedLevel(lod, xValues, yValues, 2);

      if (++step % 5 === 0) {
        updatedLevel(lod, xValues, yValues, 4);
      }

      count = newCount;
    }

    // Our other levels haven't processed any point.

    expect(lod.levels.map((level) => level.processedCount > 0)).toEqual(
      Array.from({ length: NB_OF_LEVELS }, (_value, level) => level === 2 || level === 4)
    );

    const freshLod = levelOfDetail(xValues, yValues);

    for (const level of [2, 4, 6]) {
      expect(levelIndices(lod, xValues, yValues, level)).toEqual(levelIndices(freshLod, xValues, yValues, level));
    }
  });
});

// invalidate().

describe('invalidate()', () => {
  it('only keeps the points before the given one', () => {
    const [xValues, yValues] = curve(100);
    const lod = levelOfDetail(xValues, yValues);

    invalidate(lod, 150);

    expect(lod.count).toBe(100);

    invalidate(lod, 40);

    expect(lod.count).toBe(40);

    update(lod, xValues, yValues, 100);

    checkLevels(lod, xValues, yValues, 100);
  });

  it('gets the same levels as in one go when updating from any point (e.g. not just from its last point)', () => {
    // Some points with gaps, which we invalidate from every point (including just after a gap, and in a gap), so that
    // our levels need to be reopened rather than restored from their snapshot (see Note #5 of
    // pathLevelOfDetailUtils.ts).

    const random = randomGenerator(135);
    const [xValues, yValues] = randomWalk(random, 300, true);
    const freshLod = levelOfDetail(xValues, yValues);

    for (let from = 1; from < xValues.length; ++from) {
      const lod = levelOfDetail(xValues, yValues);

      invalidate(lod, from);
      update(lod, xValues, yValues, xValues.length);

      for (const pathLevel of freshLod.levels) {
        expect(levelIndices(lod, xValues, yValues, pathLevel.level)).toEqual(
          levelIndices(freshLod, xValues, yValues, pathLevel.level)
        );
      }
    }
  });

  it('resets itself if all of its points may have changed', () => {
    const [xValues, yValues] = curve(100);
    const lod = levelOfDetail(xValues, yValues);

    invalidate(lod, 0);

    expect({ ...lod, xValues: undefined, yValues: undefined } as PathLevelOfDetail).toEqual(create());

    // So, it doesn't keep any of its previous points if it now has no points.

    update(lod, xValues, yValues, 0);

    expect(lod.levels).toEqual([]);
  });
});

// selectLevel().

describe('selectLevel()', () => {
  const [xValues, yValues] = points([
    [0, 0],
    [0.5, 4],
    [1, 8]
  ]);

  it('returns its coarsest level which tolerances are no bigger than the given ones', () => {
    // Our sizes are 1 and 8, i.e. level k has tolerances of 1 / 4^k and 8 / 4^k.

    const lod = levelOfDetail(xValues, yValues);

    expect(selectLevel(lod, xValues, yValues, 1, 8)?.level).toBe(0);
    expect(selectLevel(lod, xValues, yValues, 5, 50)?.level).toBe(0);
    expect(selectLevel(lod, xValues, yValues, 0.3, 8)?.level).toBe(1);
    expect(selectLevel(lod, xValues, yValues, 1, 0.5)?.level).toBe(2);
    expect(selectLevel(lod, xValues, yValues, 0.3, 0.5)?.level).toBe(2);
    expect(selectLevel(lod, xValues, yValues, 2 ** -20, 8)?.level).toBe(10);
  });

  it('returns nothing if its tolerances are not small enough or if the given tolerances are not valid', () => {
    const lod = levelOfDetail(xValues, yValues);

    expect(selectLevel(lod, xValues, yValues, 2 ** -21, 8)).toBeUndefined();
    expect(selectLevel(lod, xValues, yValues, 0, 1)).toBeUndefined();
    expect(selectLevel(lod, xValues, yValues, 1, Number.NaN)).toBeUndefined();
    expect(selectLevel(create(), xValues, yValues, 1, 1)).toBeUndefined();

    // Nor if the level that we would need has been dropped.

    lod.levels.length = 2;

    expect(selectLevel(lod, xValues, yValues, 0.25, 8)?.level).toBe(1);
    expect(selectLevel(lod, xValues, yValues, 0.2, 8)).toBeUndefined();
  });
});

// buildLevel().

describe('buildLevel()', () => {
  const buildBitByBit = (
    lod: PathLevelOfDetail,
    xValues: Float64Array,
    yValues: Float64Array,
    tolerances: [x: number, y: number],
    maxNbOfPoints: number,
    count: number = xValues.length
  ): number => {
    // Build, bit by bit, the level that selectLevel() would return for the given points and tolerances, and return the
    // number of times that we called buildLevel().

    let res = 1;

    while (!buildLevel(lod, xValues, yValues, count, tolerances[0], tolerances[1], maxNbOfPoints)) {
      ++res;
    }

    return res;
  };

  const selectedIndices = (
    lod: PathLevelOfDetail,
    xValues: Float64Array,
    yValues: Float64Array,
    tolerances: [x: number, y: number]
  ): number[] | undefined => {
    // Return the indices of the points of the level that selectLevel() returns for the given tolerances, if any.

    const pathLevel = selectLevel(lod, xValues, yValues, tolerances[0], tolerances[1]);

    return pathLevel && Array.from(pathLevel.indices.subarray(0, pathLevel.count));
  };

  it('builds bit by bit what selectLevel() would otherwise build in one go', () => {
    // Some smooth and noisy traces, with and without gaps, for which we build a coarse level (which reduces their
    // number of points) and a fine level (which hardly reduces it, so it gets dropped, see Note #7 of
    // pathLevelOfDetailUtils.ts).

    const NB_OF_POINTS = MIN_NB_OF_POINTS_TO_DROP_LEVELS + 1000;

    const random = randomGenerator(246);

    for (const [xValues, yValues] of [
      curve(NB_OF_POINTS),
      randomWalk(random, NB_OF_POINTS, false),
      randomWalk(random, NB_OF_POINTS, true)
    ]) {
      const freshLod = levelOfDetail(xValues, yValues);

      for (const scale of [2 ** -4, 2 ** -18]) {
        const tolerances: [number, number] = [scale * freshLod.xSize, scale * freshLod.ySize];
        const indices = selectedIndices(freshLod, xValues, yValues, tolerances);

        for (const maxNbOfPoints of [1, 7, 1000, NB_OF_POINTS]) {
          const lod = create();
          const nbOfCalls = buildBitByBit(lod, xValues, yValues, tolerances, maxNbOfPoints);

          // We went through our points (once to take them into account, and once to update our level, unless it got
          // dropped) up to the given number of them at a time.

          expect(nbOfCalls).toBeGreaterThanOrEqual(Math.ceil(NB_OF_POINTS / maxNbOfPoints));
          expect(nbOfCalls).toBeLessThanOrEqual(Math.ceil((2 * NB_OF_POINTS) / maxNbOfPoints) + 1);

          // There is nothing left to do, and we get the same level (or none) as if it had been built in one go.

          expect(buildLevel(lod, xValues, yValues, NB_OF_POINTS, tolerances[0], tolerances[1], 0)).toBe(true);
          expect([lod.xOrigin, lod.yOrigin, lod.xSize, lod.ySize]).toEqual([
            freshLod.xOrigin,
            freshLod.yOrigin,
            freshLod.xSize,
            freshLod.ySize
          ]);
          expect(selectedIndices(lod, xValues, yValues, tolerances)).toEqual(indices);
        }
      }
    }
  });

  it('does nothing without a number of points to go through, unless there is nothing to do', () => {
    const [xValues, yValues] = curve(1000);
    const lod = create();

    expect(buildLevel(lod, xValues, yValues, 1000, 0.01, 0.01, 0)).toBe(false);
    expect(lod.count).toBe(0);

    update(lod, xValues, yValues, 1000);

    expect(buildLevel(lod, xValues, yValues, 1000, 0.01, 0.01, 0)).toBe(false);
    expect(lod.levels.every((level) => level.processedCount === 0)).toBe(true);

    // There is nothing to do if the given tolerances are not valid, or if we don't have the level that we would need.

    expect(buildLevel(lod, xValues, yValues, 1000, 0, 0.01, 0)).toBe(true);
    expect(buildLevel(lod, xValues, yValues, 1000, 2 ** -30, 0.01, 0)).toBe(true);

    // Nor if we don't have any finite point.

    const [noXValues, noYValues] = points([
      [Number.NaN, 0],
      [0, Number.NaN]
    ]);

    expect(buildLevel(create(), noXValues, noYValues, 2, 1, 1, 2)).toBe(true);
  });

  it('carries on with new points, rebuilding its sizes if needed, and starts again with new values', () => {
    // A random walk which range grows, so that our sizes get rebuilt while we take its new points into account bit by
    // bit (see Note #6 of pathLevelOfDetailUtils.ts), and another random walk.

    const TOLERANCES: [number, number] = [1e-3, 1e-3];

    const random = randomGenerator(579);
    const [xValues, yValues] = randomWalk(random, 20000, true);
    const [otherXValues, otherYValues] = randomWalk(random, 20000, true);
    const lod = create();

    buildBitByBit(lod, xValues, yValues, TOLERANCES, 100, 1000);

    const xSize = lod.xSize;

    buildBitByBit(lod, xValues, yValues, TOLERANCES, 100);

    expect(lod.xSize).toBeGreaterThan(xSize);
    expect(selectedIndices(lod, xValues, yValues, TOLERANCES)).toEqual(
      selectedIndices(levelOfDetail(xValues, yValues), xValues, yValues, TOLERANCES)
    );

    // Some other values, which we start building, before going back to our first values.

    expect(buildLevel(lod, otherXValues, otherYValues, 20000, TOLERANCES[0], TOLERANCES[1], 100)).toBe(false);

    buildBitByBit(lod, xValues, yValues, TOLERANCES, 100);

    expect(selectedIndices(lod, xValues, yValues, TOLERANCES)).toEqual(
      selectedIndices(levelOfDetail(xValues, yValues), xValues, yValues, TOLERANCES)
    );
  });

  it('starts again from scratch if some of its points may have changed before it has its sizes', () => {
    // Some points which first finite point (i.e. our origin, see Note #6 of pathLevelOfDetailUtils.ts) changes after we
    // have taken it into account, but before we have taken all of our points into account.

    const [xValues, yValues] = curve(1000);
    const lod = create();

    xValues[0] = Number.NaN;

    expect(buildLevel(lod, xValues, yValues, 1000, 0.01, 0.01, 10)).toBe(false);
    expect(lod.xOrigin).toBe(xValues[1] as number);

    xValues[1] = 5;

    invalidate(lod, 1);

    expect(lod.count).toBe(0);

    buildBitByBit(lod, xValues, yValues, [0.01, 0.01], 10);

    const freshLod = levelOfDetail(xValues, yValues);

    expect([lod.xOrigin, lod.xMax, lod.xSize]).toEqual([5, 5, freshLod.xSize]);
    expect(selectedIndices(lod, xValues, yValues, [0.01, 0.01])).toEqual(
      selectedIndices(freshLod, xValues, yValues, [0.01, 0.01])
    );
  });
});

// coveringRange().

describe('coveringRange()', () => {
  const checkCoveringRange = (level: PathLevel, start: number, end: number): void => {
    // Check that the given range of points of our trace is covered by the points of our level in its covering range,
    // i.e. that they go from at or before our first point to at or after our last point (unless our level has no such
    // points), and that its covering range is as small as possible.

    const [levelStart, levelEnd] = coveringRange(level, start, end);
    const indices = level.indices;

    expect(levelStart).toBeGreaterThanOrEqual(0);
    expect(levelStart).toBeLessThan(levelEnd);
    expect(levelEnd).toBeLessThanOrEqual(level.count);

    if (levelStart > 0) {
      expect(indices[levelStart]).toBeLessThanOrEqual(start);
    }

    if (levelStart + 1 < level.count) {
      expect(indices[levelStart + 1]).toBeGreaterThan(start);
    }

    if (levelEnd < level.count) {
      expect(indices[levelEnd - 1]).toBeGreaterThanOrEqual(end - 1);
    }

    if (levelEnd >= 2) {
      expect(indices[levelEnd - 2]).toBeLessThan(end - 1);
    }
  };

  it('returns the points of a level that cover the given points of our trace', () => {
    // Our trace is a zig-zag with corners at points 10 and 20, so its finer levels have points 0, 10, 20, and 30.

    const [xValues, yValues] = points(
      Array.from({ length: 31 }, (_value, i): [number, number] => [i, i <= 10 ? i : i <= 20 ? 20 - i : i - 20])
    );
    const lod = levelOfDetail(xValues, yValues);
    const level = updatedLevel(lod, xValues, yValues, 3) as PathLevel;

    expect(Array.from(level.indices.subarray(0, level.count))).toEqual([0, 10, 20, 30]);

    expect(coveringRange(level, 0, 31)).toEqual([0, 4]);
    expect(coveringRange(level, 12, 18)).toEqual([1, 3]);
    expect(coveringRange(level, 10, 21)).toEqual([1, 3]);
    expect(coveringRange(level, 10, 22)).toEqual([1, 4]);
    expect(coveringRange(level, 9, 21)).toEqual([0, 3]);
    expect(coveringRange(level, 25, 26)).toEqual([2, 4]);
    expect(coveringRange(level, 30, 31)).toEqual([3, 4]);
    expect(coveringRange(level, 0, 1)).toEqual([0, 1]);
  });

  it('covers any range of points of a trace with gaps, as few points of a level as possible', () => {
    const NB_OF_POINTS = 20000;

    const random = randomGenerator(42);
    const [xValues, yValues] = randomWalk(random, NB_OF_POINTS, true);
    const lod = levelOfDetail(xValues, yValues);

    for (const level of lod.levels) {
      for (let i = 0; i < 1000; ++i) {
        const start = Math.floor(NB_OF_POINTS * random());
        const end = start + 1 + Math.floor((NB_OF_POINTS - start) * random() ** 3);

        checkCoveringRange(level, start, end);
      }

      checkCoveringRange(level, 0, NB_OF_POINTS);
    }
  });
});
