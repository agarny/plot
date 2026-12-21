// A path that gets split into several paths, so that none of them has more than a given number of points (see
// PlotWidget.vue). Indeed, Chrome (i.e. Skia) silently draws nothing for a path that has more than about 1,870,000
// points (e.g., an unsorted noisy trace of 10,000,000 points, which no level of detail can reduce), be it a Path2D or
// an SVG path element, while Firefox only strokes a path quickly if it has no more than a few thousand points (see
// linearPaths() in PlotWidget.vue).
// Note #1: if a polyline carries on in a new path, then that path starts with the last segment of the polyline (or its
//          last point, if it only has one point so far), so that the polyline gets drawn as if it was in one path (with
//          the same joins). A polyline that starts a new path has nothing to carry on from.
// Note #2: if a trace is faded (i.e. drawn with some transparency, e.g., when another trace is highlighted, see
//          highlightTrace() in PlotWidget.vue), then the segment that a path carries on from (see Note #1) gets painted
//          twice, as do the parts of the trace that are in different paths and that overlap, i.e. they look slightly
//          less faded. In Chrome, this only affects a trace that has more than MAX_PATH_POINTS points (e.g., an
//          unsorted noisy trace of 10,000,000 points), but in Firefox, it affects any trace whose path has more than a
//          few thousand points (e.g., a dense noisy trace), which then looks slightly darker every few thousand points.
//          Either way, this is much better than drawing nothing (or drawing very slowly).
// Note #3: a dashed polyline (see PlotLineStyle in PlotWidget.vue) starts its dash pattern again in each path, so we
//          can keep track of the dash offset of each of our paths, i.e. how far along its polyline a path starts, so
//          that a polyline that carries on in a new path keeps its dash pattern. A dash offset applies to all the
//          polylines of a path, so a polyline that starts in a path that has a dash offset gets a new path, so that its
//          dash pattern starts from the beginning, as it would if our polylines were in one path.
// Note #4: our paths may be the current path of a canvas context, one after the other (see createStrokedPath()), i.e.
//          each of them gets stroked (with its dash offset, if we keep track of it) before the next one is begun. This
//          is how PlotWidget.vue draws its traces, rather than using Path2D objects, since the memory of a Path2D
//          object only gets released once it has been garbage collected, which a browser only does every so often since
//          it doesn't know how big it is (e.g., drawing three traces of 100,000 points 60 times a second using Path2D
//          objects has Chrome use about 350 MB more every second, i.e. several gigabytes before they get collected,
//          which may crash our page). The current path of a canvas context is reused instead, i.e. it needs no garbage
//          collection (and it is also slightly faster to build and stroke).

export const MAX_PATH_POINTS = 1_000_000;

const MIN_MAX_NB_OF_POINTS = 3; // A new path has up to two points from the previous one, plus at least a new one.

export interface ChunkablePath {
  moveTo: (x: number, y: number) => void;
  lineTo: (x: number, y: number) => void;
}

export interface ChunkedPath<T extends ChunkablePath> extends ChunkablePath {
  paths: T[]; // Our paths, to be drawn one after the other.
  dashOffsets: number[]; // The dash offset of each of our paths, if we keep track of it (see Note #3 above), or 0.
}

export const createChunkedPath = <T extends ChunkablePath>(
  newPath: () => T,
  maxNbOfPoints: number = MAX_PATH_POINTS,
  tracksDashOffsets: boolean = false
): ChunkedPath<T> => {
  // Return a path that adds its points to paths that it creates using the given function, so that none of them has more
  // than the given number of points (or MIN_MAX_NB_OF_POINTS points, if bigger, see Note #1 above), keeping track of
  // the dash offset of each of them, if requested (see Note #3 above).

  const maxPoints = Math.max(MIN_MAX_NB_OF_POINTS, maxNbOfPoints);
  let path = newPath();
  const paths = [path];
  const dashOffsets = [0];
  let nbOfPoints = 0;
  let nbOfPolylinePoints = 0;
  let previousX = 0;
  let previousY = 0;
  let lastX = 0;
  let lastY = 0;
  let polylineLength = 0; // Length of our current polyline, up to its last point.
  let lastSegmentLength = 0; // Length of the last segment of our current polyline.

  const startNewPath = (): void => {
    // Create a new path, carrying on from the last segment of our current polyline, if any (see Note #1 above), i.e.
    // from where that segment starts along our polyline (see Note #3 above).
    // Note: we only get called when a new path is needed (rather than be the one to check whether it is), so that
    //       adding a point to our current path is as fast as possible.

    path = newPath();
    nbOfPoints = 0;

    paths.push(path);

    if (nbOfPolylinePoints > 1) {
      path.moveTo(previousX, previousY);
      path.lineTo(lastX, lastY);

      nbOfPoints = 2;

      dashOffsets.push(polylineLength - lastSegmentLength);
    } else {
      if (nbOfPolylinePoints === 1) {
        path.moveTo(lastX, lastY);

        nbOfPoints = 1;
      }

      dashOffsets.push(0);
    }
  };

  return {
    paths,
    dashOffsets,
    moveTo: (x: number, y: number) => {
      // We start a new polyline, so we have nothing to carry on from if we need a new path, which we do if our current
      // path is full or if it has a dash offset (see Note #3 above).

      nbOfPolylinePoints = 0;

      if (nbOfPoints >= maxPoints || dashOffsets[dashOffsets.length - 1] !== 0) {
        startNewPath();
      }

      path.moveTo(x, y);

      ++nbOfPoints;
      nbOfPolylinePoints = 1;
      lastX = x;
      lastY = y;
      polylineLength = 0;
    },
    lineTo: (x: number, y: number) => {
      // We need a new path if our current one is full.

      if (nbOfPoints >= maxPoints) {
        startNewPath();
      }

      path.lineTo(x, y);

      ++nbOfPoints;
      ++nbOfPolylinePoints;

      if (tracksDashOffsets) {
        lastSegmentLength = Math.hypot(x - lastX, y - lastY);
        polylineLength += lastSegmentLength;
      }

      previousX = lastX;
      previousY = lastY;
      lastX = x;
      lastY = y;
    }
  };
};

// A canvas context (or anything like it), as far as createStrokedPath() is concerned.

export interface StrokableContext extends ChunkablePath {
  lineDashOffset: number;
  beginPath: () => void;
  stroke: () => void;
}

export interface StrokedPath extends ChunkablePath {
  end: () => number; // Stroke what is left of our path, and return the number of times that we have stroked.
}

export const createStrokedPath = (
  context: StrokableContext,
  maxNbOfPoints: number = MAX_PATH_POINTS,
  tracksDashOffsets: boolean = false
): StrokedPath => {
  // Return a path that adds its points to the current path of the given context, which gets stroked and begun again
  // whenever it has the given number of points (see createChunkedPath() and Note #4 above), with its dash offset, if
  // requested (see Note #3 above), and once more when our path is ended (see end()), which must therefore be called
  // once all of our points have been added.
  // Note: this leaves the given context with an empty current path and, if requested, with the dash offset of our last
  //       stroke.

  let nbOfStrokes = 0;
  let hasPath = false;

  const stroke = (): void => {
    // Stroke the current path of our context, which has the dash offset that we last kept track of.

    if (tracksDashOffsets) {
      context.lineDashOffset = chunkedPath.dashOffsets[chunkedPath.dashOffsets.length - 1] as number;
    }

    context.stroke();

    ++nbOfStrokes;
  };

  const chunkedPath = createChunkedPath(
    () => {
      // Stroke our current path, if any, before beginning a new one.
      // Note: this gets called before the dash offset of our new path is kept track of, i.e. the dash offset that we
      //       last kept track of is that of our current path.

      if (hasPath) {
        stroke();
      }

      context.beginPath();

      hasPath = true;

      return context;
    },
    maxNbOfPoints,
    tracksDashOffsets
  );

  return {
    moveTo: chunkedPath.moveTo,
    lineTo: chunkedPath.lineTo,
    end: () => {
      stroke();

      context.beginPath();

      return nbOfStrokes;
    }
  };
};
