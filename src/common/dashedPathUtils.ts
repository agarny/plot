// A path that dashes its polylines itself, i.e. that only adds the dashes of its polylines to another path, which can
// then be stroked as a solid line (see strokeTrace() in PlotWidget.vue), rather than have a browser dash it.
// Note #1: a browser takes much longer to stroke a dashed line than a solid one when its trace is dense, since a dense
//          trace is very long (e.g., a noisy trace of 10,000 points is about 250 times longer than our plotting area is
//          wide), i.e. it has many dashes (e.g., about four dashes for each of its points). Chrome and Firefox are
//          particularly slow at it, while they stroke our dashes much faster when they are given as solid segments
//          (e.g., 30 noisy traces of 10,000 points, most of them dashed, get panned at 37 rather than 21 frames per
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
//          gets many more points than we are given (see Note #1). So, it should be a path that can have that many
//          points (see chunkedPathUtils.ts).

import type { ChunkablePath } from './chunkedPathUtils';

export class DashedPath implements ChunkablePath {
  private readonly path: ChunkablePath;
  private readonly dash: readonly number[];
  private readonly period: number; // Length of our dash pattern, or 0 if it cannot be used (see our constructor).
  private readonly left: number; // Area in which our dashes can be seen (see Note #3 above).
  private readonly top: number;
  private readonly right: number;
  private readonly bottom: number;
  private x = 0; // Last point of our current polyline.
  private y = 0;
  private index = 0; // Index, in our dash pattern, of the dash (if even) or gap (if odd) that we are in.
  private remaining = 0; // What is left of the dash or gap that we are in.
  private isDrawing = false; // Whether the path that we add our dashes to is at the last point of our polyline.

  constructor(path: ChunkablePath, dash: readonly number[], left: number, top: number, right: number, bottom: number) {
    // Note: a dash pattern with an odd number of lengths gets repeated (like a canvas context does), so that it has as
    //       many dashes as gaps, and one that cannot be used (i.e. that is empty, or that has a length that is not a
    //       positive finite number) gives a solid line.

    const isUsable = dash.length > 0 && dash.every((length: number) => Number.isFinite(length) && length > 0);

    this.path = path;
    this.dash = dash.length % 2 === 0 ? dash : [...dash, ...dash];
    this.period = isUsable ? this.dash.reduce((sum: number, length: number) => sum + length, 0) : 0;
    this.left = left;
    this.top = top;
    this.right = right;
    this.bottom = bottom;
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
      this.path.moveTo(x, y);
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

    const path = this.path;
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
        path.moveTo(x0, y0);
      }

      path.lineTo(x, y);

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

    // Skip the part of our segment that cannot be seen yet, if any.

    let position = start * length; // How far along our segment we are.
    const endPosition = end * length;

    if (start > 0) {
      this.skip(position);

      this.isDrawing = false;
    }

    // Start (or carry on with) the dash that we are in, if any, and end the dash or gap that we are in for as long as
    // it ends before the end of what can be seen of our segment, in which case a dash ends where a gap starts and the
    // other way round.

    const dash = this.dash;
    let index = this.index;
    let remaining = this.remaining;

    if ((index & 1) === 0 && !this.isDrawing) {
      path.moveTo(x0 + start * dx, y0 + start * dy);
    }

    while (endPosition - position > remaining) {
      position += remaining;

      const ratio = position / length;

      if ((index & 1) === 0) {
        path.lineTo(x0 + ratio * dx, y0 + ratio * dy);
      } else {
        path.moveTo(x0 + ratio * dx, y0 + ratio * dy);
      }

      index = index + 1 === dash.length ? 0 : index + 1;
      remaining = dash[index] as number;
    }

    this.index = index;
    this.remaining = remaining - (endPosition - position);

    // Carry on with the dash that we are in, if any, up to the end of what can be seen of our segment, and skip the
    // part of our segment that can no longer be seen, if any.

    if (end === 1) {
      this.isDrawing = (index & 1) === 0;

      if (this.isDrawing) {
        path.lineTo(x, y);
      }
    } else {
      if ((index & 1) === 0) {
        path.lineTo(x0 + end * dx, y0 + end * dy);
      }

      this.skip(length - endPosition);

      this.isDrawing = false;
    }
  }
}
