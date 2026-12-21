// A path that dashes its polylines itself, i.e. that only adds the dashes of its polylines to another path, which can
// then be stroked as a solid line (see strokeTrace() in PlotWidget.vue), rather than have a browser dash it.
// Note #1: a browser takes much longer to stroke a dashed line than a solid one when its trace is dense, since a dense
//          trace is very long (e.g., a noisy trace of 10,000 points is about 250 times longer than our plotting area is
//          wide), i.e. it has many dashes (e.g., about four dashes for each of its points). Chrome and Firefox are
//          particularly slow at it, while they stroke our dashes much faster when they are given as solid segments
//          (e.g., 30 noisy traces of 10,000 points, most of them dashed, get panned at 47 rather than 21 frames per
//          second in Chrome, and at 10 rather than 2 frames per second in Firefox). This is not the case of Safari,
//          which dashes a dense trace faster than it strokes our dashes (see DASHES_TRACES in PlotWidget.vue).
// Note #2: we dash a polyline as a canvas context does, i.e. its dash pattern (the lengths of a dash, a gap, a dash,
//          etc., which get repeated) starts at its first point (with a dash), carries on through its points (so that a
//          dash that goes through a point keeps its join), and starts again with the next polyline. So, our dashes are
//          where a browser draws them.
// Note #3: we only add the dashes (or the parts of them) that are in a given area, i.e. what can be seen of them (the
//          area must therefore include whatever of a dash can be seen from outside of what is shown, i.e. half the
//          width of the line, at least). Indeed, a segment may go far beyond what is shown (e.g., when zoomed in), so
//          it may have many more dashes than can be seen (e.g., millions of them). The dashes that we don't add are
//          accounted for, i.e. the ones that we add are where they would be if we added them all.
// Note #4: a dash is a polyline of its own (i.e. it starts with a moveTo()), so the path that we add our dashes to
//          gets many more points than we are given (see Note #1), i.e. it may get more points than a browser can
//          stroke, or stroke quickly (see chunkedPathUtils.ts). So, we can be given the maximum number of points that
//          it may have and a function that we call whenever it has that many, and that gives us the path to which we
//          carry on adding our dashes (e.g., the current path of a canvas context, once it has been stroked and begun
//          again, or a new Path2D object). A dash that is in two paths has no join where it was split, so we do this
//          before starting a dash as soon as our path has nearly as many points as it may have (see SOFT_MAX_RATIO),
//          i.e. a dash only gets split if it has more points than what is left (e.g., 125 points in Firefox, while a
//          dash usually has two or three). This is much faster than adding our dashes to a path that splits itself (see
//          createStrokedPath() in chunkedPathUtils.ts), which needs to keep track of the last segment of each of its
//          polylines (e.g., it takes about 20% less time to draw 30 noisy traces of 10,000 points, most of them dashed,
//          in Chrome).
// Note #5: where our dashes get split only depends on the points that we are given, not on the paths that they get
//          added to, so a trace that is stroked as it gets built and one that is built as Path2D objects that then get
//          stroked (see TraceStroke in PlotWidget.vue) are stroked using the very same paths, i.e. they look the very
//          same. This matters in Firefox, which doesn't quite antialias the same dashes the same way when they are
//          split differently.
// Note #6: a segment may start so far from our area (e.g., when zoomed in a lot) that the dashes that can be seen of
//          it cannot be told apart, i.e. adding the length of a dash to how far along our segment we are would get us
//          nowhere, in which case we would never get to the end of what can be seen of it (i.e. we would add the same
//          dash forever). So, we keep track of how far along what can be seen of our segment we are (rather than of how
//          far along our segment we are), which is never longer than the diagonal of our area (however inaccurate what
//          can be seen of our segment is). This way, we always get to the end of what can be seen of our segment, and
//          this in a number of dashes that only depends on our area and on our dash pattern.

import type { ChunkablePath } from './chunkedPathUtils';

const SOFT_MAX_RATIO = 0.9375; // See Note #4 above.
const MIN_MAX_NB_OF_POINTS = 3; // A dash has at least two points, and it may carry on from a point of another path.

export class DashedPath implements ChunkablePath {
  private path: ChunkablePath; // The path that we add our dashes to, i.e. the last one that we were given.
  private readonly dash: readonly number[];
  private readonly period: number; // Length of our dash pattern, or 0 if it cannot be used (see our constructor).
  private readonly left: number; // Area in which our dashes can be seen (see Note #3 above).
  private readonly top: number;
  private readonly right: number;
  private readonly bottom: number;
  private readonly maxVisibleLength: number; // Diagonal of our area, i.e. the most that can be seen of a segment.
  private x = 0; // Last point of our current polyline.
  private y = 0;
  private index = 0; // Index, in our dash pattern, of the dash (if even) or gap (if odd) that we are in.
  private remaining = 0; // What is left of the dash or gap that we are in.
  private isDrawing = false; // Whether the path that we add our dashes to is at the last point of our polyline.
  private readonly maxNbOfPoints: number; // Number of points from which we need another path (see Note #4 above).
  private readonly softMaxNbOfPoints: number; // Number of points from which we get another path before a dash.
  private readonly nextPath: (() => ChunkablePath) | null;
  private nbOfPoints = 0; // Number of points that we have added to our current path.

  constructor(
    path: ChunkablePath,
    dash: readonly number[],
    left: number,
    top: number,
    right: number,
    bottom: number,
    maxNbOfPoints: number = Number.POSITIVE_INFINITY,
    nextPath: (() => ChunkablePath) | null = null
  ) {
    // Note: a dash pattern with an odd number of lengths gets repeated (like a canvas context does), so that it has as
    //       many dashes as gaps, and one that cannot be used (i.e. that is empty, or that has a length that is not a
    //       positive finite number) gives a solid line.

    const isUsable = dash.length > 0 && dash.every((length: number) => Number.isFinite(length) && length > 0);

    this.maxNbOfPoints = nextPath ? Math.max(MIN_MAX_NB_OF_POINTS, maxNbOfPoints) : Number.POSITIVE_INFINITY;
    this.softMaxNbOfPoints = Math.max(2, Math.floor(SOFT_MAX_RATIO * this.maxNbOfPoints));
    this.nextPath = nextPath;

    this.path = path;
    this.dash = dash.length % 2 === 0 ? dash : [...dash, ...dash];
    this.period = isUsable ? this.dash.reduce((sum: number, length: number) => sum + length, 0) : 0;
    this.left = left;
    this.top = top;
    this.right = right;
    this.bottom = bottom;
    this.maxVisibleLength = Math.hypot(right - left, bottom - top);
  }

  moveTo(x: number, y: number): void {
    // Start a new polyline, i.e. start our dash pattern again (see Note #2 above).
    // Note: we only start a dash once we know that it can be seen (see lineTo()).

    this.x = x;
    this.y = y;
    this.index = 0;
    this.remaining = this.dash[0] ?? 0;
    this.isDrawing = false;

    if (this.period === 0) {
      this.startPolyline(x, y);
    }
  }

  private startPolyline(x: number, y: number): void {
    // Start a polyline (e.g., a dash) in our path, or in another one if it has nearly as many points as it may have
    // (see Note #4 above).

    if (this.nbOfPoints >= this.softMaxNbOfPoints) {
      this.path = (this.nextPath as () => ChunkablePath)();
      this.nbOfPoints = 0;
    }

    this.path.moveTo(x, y);

    ++this.nbOfPoints;
  }

  private carryOnPolyline(x: number, y: number): void {
    // Carry on with the current polyline of our path (e.g., a dash that goes through a point). If our path then has as
    // many points as it may have, then our polyline carries on from the given point in another path (see Note #4
    // above).

    this.path.lineTo(x, y);

    if (++this.nbOfPoints >= this.maxNbOfPoints) {
      this.path = (this.nextPath as () => ChunkablePath)();

      this.path.moveTo(x, y);

      this.nbOfPoints = 1;
    }
  }

  private skip(distance: number): void {
    // Move along our dash pattern by the given distance, without adding anything to our path.

    if (distance < this.remaining) {
      this.remaining -= distance;

      return;
    }

    const dash = this.dash;
    let index = this.index + 1 === dash.length ? 0 : this.index + 1;
    let rest = (distance - this.remaining) % this.period;

    while (rest >= (dash[index] as number)) {
      rest -= dash[index] as number;
      index = index + 1 === dash.length ? 0 : index + 1;
    }

    this.index = index;
    this.remaining = (dash[index] as number) - rest;
  }

  lineTo(x: number, y: number): void {
    // Add the dashes (or the parts of them) that are along the segment from the last point of our current polyline to
    // the given point, and that can be seen.

    let path = this.path;
    const x0 = this.x;
    const y0 = this.y;
    const dx = x - x0;
    const dy = y - y0;
    const length = Math.sqrt(dx * dx + dy * dy);

    this.x = x;
    this.y = y;

    // Let our path deal with our segment if we cannot dash it, i.e. if our dash pattern cannot be used or if its length
    // is not finite.

    if (this.period === 0 || !(length < Number.POSITIVE_INFINITY)) {
      if (!this.isDrawing && this.period !== 0) {
        this.startPolyline(x0, y0);
      }

      this.carryOnPolyline(x, y);

      this.isDrawing = true;

      return;
    }

    // Determine the part of our segment that can be seen, if any (see Note #3 above), i.e. from start to end, as
    // ratios of its length.

    const left = this.left;
    const top = this.top;
    const right = this.right;
    const bottom = this.bottom;
    let start = 0;
    let end = 1;

    if (x0 < left || x0 > right || y0 < top || y0 > bottom || x < left || x > right || y < top || y > bottom) {
      if (dx === 0) {
        if (x0 < left || x0 > right) {
          end = 0;
        }
      } else {
        const ratio1 = (left - x0) / dx;
        const ratio2 = (right - x0) / dx;

        start = Math.max(start, Math.min(ratio1, ratio2));
        end = Math.min(end, Math.max(ratio1, ratio2));
      }

      if (dy === 0) {
        if (y0 < top || y0 > bottom) {
          end = 0;
        }
      } else {
        const ratio1 = (top - y0) / dy;
        const ratio2 = (bottom - y0) / dy;

        start = Math.max(start, Math.min(ratio1, ratio2));
        end = Math.min(end, Math.max(ratio1, ratio2));
      }

      if (!(start < end)) {
        // Nothing of our segment can be seen.

        this.skip(length);

        this.isDrawing = false;

        return;
      }
    }

    // Skip the part of our segment that cannot be seen yet, if any, and determine the length of what can be seen of it,
    // which cannot be longer than the diagonal of our area (see Note #6 above).

    const startPosition = start * length; // How far along our segment what can be seen of it starts.
    const endPosition = end * length;
    let visibleLength = endPosition - startPosition;

    if (visibleLength > this.maxVisibleLength) {
      visibleLength = this.maxVisibleLength;
    }

    if (start > 0) {
      this.skip(startPosition);

      this.isDrawing = false;
    }

    // Start (or carry on with) the dash that we are in, if any, and end the dash or gap that we are in for as long as
    // it ends before the end of what can be seen of our segment, in which case a dash ends where a gap starts and the
    // other way round.

    // Note: a dash that ends here doesn't carry on, so there is no need to check whether our path has as many points as
    //       it may have, which we do before starting the next dash (see Note #4 above).

    const dash = this.dash;
    const softMaxNbOfPoints = this.softMaxNbOfPoints;
    let index = this.index;
    let remaining = this.remaining;
    let nbOfPoints = this.nbOfPoints;
    let travelled = 0; // How far along what can be seen of our segment we are (see Note #6 above).

    if ((index & 1) === 0 && !this.isDrawing) {
      if (nbOfPoints >= softMaxNbOfPoints) {
        path = this.path = (this.nextPath as () => ChunkablePath)();
        nbOfPoints = 0;
      }

      path.moveTo(x0 + start * dx, y0 + start * dy);

      ++nbOfPoints;
    }

    while (visibleLength - travelled > remaining) {
      travelled += remaining;

      const ratio = (startPosition + travelled) / length;

      if ((index & 1) === 0) {
        path.lineTo(x0 + ratio * dx, y0 + ratio * dy);
      } else {
        if (nbOfPoints >= softMaxNbOfPoints) {
          path = this.path = (this.nextPath as () => ChunkablePath)();
          nbOfPoints = 0;
        }

        path.moveTo(x0 + ratio * dx, y0 + ratio * dy);
      }

      ++nbOfPoints;
      index = index + 1 === dash.length ? 0 : index + 1;
      remaining = dash[index] as number;
    }

    this.index = index;
    this.remaining = remaining - (visibleLength - travelled);
    this.nbOfPoints = nbOfPoints;

    // Carry on with the dash that we are in, if any, up to the end of what can be seen of our segment, and skip the
    // part of our segment that can no longer be seen, if any.

    if (end === 1) {
      this.isDrawing = (index & 1) === 0;

      if (this.isDrawing) {
        this.carryOnPolyline(x, y);
      }
    } else {
      if ((index & 1) === 0) {
        path.lineTo(x0 + end * dx, y0 + end * dy);

        ++this.nbOfPoints;
      }

      this.skip(length - endPosition);

      this.isDrawing = false;
    }
  }
}
