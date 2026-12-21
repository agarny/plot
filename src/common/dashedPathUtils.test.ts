import { describe, expect, it } from 'bun:test';

import { randomGenerator } from '../../test.utils';
import type { ChunkablePath } from './chunkedPathUtils';
import { DashedPath } from './dashedPathUtils';

// Some helpers.

type Command = ['M' | 'L' | 'E', number, number];
type Area = [left: number, top: number, right: number, bottom: number];
type Piece = [x1: number, y1: number, x2: number, y2: number];

const EVERYWHERE: Area = [-1e9, -1e9, 1e9, 1e9];
const MIN_PIECE_LENGTH = 1e-6;
const MAX_NB_OF_COMMANDS = 100000; // Many more commands than any of our tests should end up with.

const dashedCommands = (
  commands: Command[],
  dash: number[],
  area: Area = EVERYWHERE,
  maxNbOfPoints?: number
): Command[] => {
  // Return what gets added to a path when the given commands get dashed using the given dash pattern, in the given
  // area, and when another path gets asked for (as an 'E' command, i.e. the path that we had is ended), if a path may
  // only have the given number of points.
  // Note #1: every path that gets asked for is a new one, which is the only one that may then be added to.
  // Note #2: we give up if we end up with too many commands, so that a test fails (rather than never ends) if dashes
  //          were to be added forever.

  const res: Command[] = [];
  let nbOfPaths = 0;
  const addCommand = (pathNb: number, command: Command): void => {
    expect(pathNb).toBe(nbOfPaths);

    if (res.length === MAX_NB_OF_COMMANDS) {
      throw new Error('Too many commands.');
    }

    res.push(command);
  };
  const newPath = (): ChunkablePath => {
    const pathNb = ++nbOfPaths;

    return {
      moveTo: (x: number, y: number) => addCommand(pathNb, ['M', x, y]),
      lineTo: (x: number, y: number) => addCommand(pathNb, ['L', x, y])
    };
  };
  const dashedPath =
    maxNbOfPoints === undefined
      ? new DashedPath(newPath(), dash, ...area)
      : new DashedPath(newPath(), dash, ...area, maxNbOfPoints, () => {
          res.push(['E', 0, 0]);

          return newPath();
        });

  for (const [command, x, y] of commands) {
    if (command === 'M') {
      dashedPath.moveTo(x, y);
    } else {
      dashedPath.lineTo(x, y);
    }
  }

  return res;
};

const pieces = (commands: Command[]): Piece[] => {
  // Return the pieces of line (i.e. the dashes, or parts of them) that the given commands draw, but for the ones that
  // are too short to matter, sorted.

  const res: Piece[] = [];
  let x = 0;
  let y = 0;

  for (const [command, commandX, commandY] of commands) {
    if (command === 'E') {
      continue;
    }

    if (command === 'L' && Math.hypot(commandX - x, commandY - y) >= MIN_PIECE_LENGTH) {
      res.push([x, y, commandX, commandY]);
    }

    x = commandX;
    y = commandY;
  }

  return res.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]);
};

const expectedPieces = (commands: Command[], dash: number[], area: Area): Piece[] => {
  // Return the pieces of line that the given commands should draw when dashed using the given dash pattern (which has
  // an even number of lengths), in the given area, i.e. for each of their segments, what is both in a dash (given how
  // far along its polyline the segment is) and in the area.

  const [left, top, right, bottom] = area;
  const period = dash.reduce((sum, length) => sum + length, 0);
  const res: Command[] = [];
  let x0 = 0;
  let y0 = 0;
  let polylineLength = 0;

  for (const [command, x, y] of commands) {
    const dx = x - x0;
    const dy = y - y0;
    const length = Math.hypot(dx, dy);

    if (command === 'L' && length > 0) {
      // The part of our segment that is in our area (Liang-Barsky), from start to end, as ratios of its length.

      let start = 0;
      let end = 1;

      for (const [p, q] of [
        [-dx, x0 - left],
        [dx, right - x0],
        [-dy, y0 - top],
        [dy, bottom - y0]
      ] as [number, number][]) {
        if (p === 0) {
          if (q < 0) {
            end = -1;
          }
        } else if (p < 0) {
          start = Math.max(start, q / p);
        } else {
          end = Math.min(end, q / p);
        }
      }

      // The dashes that are along that part of our segment.

      if (start < end) {
        const from = polylineLength + start * length;
        const to = polylineLength + end * length;

        for (let i = Math.floor(from / period); i <= Math.floor(to / period); ++i) {
          let dashStart = i * period;

          for (let j = 0; j < dash.length; j += 2) {
            const pieceStart = (Math.max(from, dashStart) - polylineLength) / length;
            const pieceEnd = (Math.min(to, dashStart + (dash[j] as number)) - polylineLength) / length;

            if (pieceStart < pieceEnd) {
              res.push(
                ['M', x0 + pieceStart * dx, y0 + pieceStart * dy],
                ['L', x0 + pieceEnd * dx, y0 + pieceEnd * dy]
              );
            }

            dashStart += (dash[j] as number) + (dash[j + 1] as number);
          }
        }
      }
    }

    polylineLength = command === 'M' ? 0 : polylineLength + length;
    x0 = x;
    y0 = y;
  }

  return pieces(res);
};

const expectSameCommands = (actual: Command[], expected: Command[]): void => {
  expect(actual.map(([command]) => command)).toEqual(expected.map(([command]) => command));

  for (const [index, command] of actual.entries()) {
    expect(command[1]).toBeCloseTo(expected[index]?.[1] as number, 9);
    expect(command[2]).toBeCloseTo(expected[index]?.[2] as number, 9);
  }
};

const expectSamePieces = (actual: Piece[], expected: Piece[]): void => {
  // Note: two pieces may be so close to one another that they are not sorted the same way, so we look for each piece
  //       around where it is expected.

  expect(actual.length).toBe(expected.length);

  const isMatched = new Array<boolean>(expected.length).fill(false);

  for (const [index, piece] of actual.entries()) {
    let match = -1;

    for (let i = Math.max(0, index - 8); i < Math.min(expected.length, index + 9) && match === -1; ++i) {
      if (!isMatched[i] && piece.every((value, j) => Math.abs(value - (expected[i]?.[j] as number)) < 1e-5)) {
        match = i;
      }
    }

    expect([index, piece, match !== -1]).toEqual([index, piece, true]);

    isMatched[match] = true;
  }
};

// Our tests.

describe('DashedPath', () => {
  it('only adds the dashes of a segment', () => {
    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 50, 0]
        ],
        [10, 5]
      )
    ).toEqual([
      ['M', 0, 0],
      ['L', 10, 0],
      ['M', 15, 0],
      ['L', 25, 0],
      ['M', 30, 0],
      ['L', 40, 0],
      ['M', 45, 0],
      ['L', 50, 0]
    ]);
  });

  it('adds nothing for a polyline that only has one point', () => {
    expect(dashedCommands([['M', 1, 2]], [10, 5])).toEqual([]);
  });

  it('carries on with a dash (or a gap) through the points of a polyline', () => {
    // Note: the dash that goes through (8, 0) is not interrupted, i.e. it keeps its join, and the dash pattern carries
    //       on through (8, 20), which is in a gap.

    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 8, 0],
          ['L', 8, 20],
          ['L', 20, 20]
        ],
        [10, 5]
      )
    ).toEqual([
      ['M', 0, 0],
      ['L', 8, 0],
      ['L', 8, 2],
      ['M', 8, 7],
      ['L', 8, 17],
      ['M', 10, 20],
      ['L', 20, 20]
    ]);
  });

  it('ends a dash (or a gap) that ends at a point of a polyline', () => {
    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 10, 0],
          ['L', 15, 0],
          ['L', 30, 0]
        ],
        [10, 5]
      )
    ).toEqual([
      ['M', 0, 0],
      ['L', 10, 0],
      ['L', 10, 0],
      ['M', 15, 0],
      ['L', 25, 0]
    ]);
  });

  it('starts its dash pattern again with each polyline', () => {
    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 12, 0],
          ['M', 0, 10],
          ['L', 12, 10]
        ],
        [10, 5]
      )
    ).toEqual([
      ['M', 0, 0],
      ['L', 10, 0],
      ['M', 0, 10],
      ['L', 10, 10]
    ]);
  });

  it('ignores a segment that has no length', () => {
    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 0, 0],
          ['L', 12, 0],
          ['L', 12, 0],
          ['L', 16, 0]
        ],
        [10, 5]
      ).filter(([command], index, commands) => command !== 'L' || commands[index - 1]?.[1] !== commands[index]?.[1])
    ).toEqual([
      ['M', 0, 0],
      ['L', 10, 0],
      ['M', 15, 0],
      ['L', 16, 0]
    ]);
  });

  it('repeats a dash pattern that has an odd number of lengths', () => {
    const COMMANDS: Command[] = [
      ['M', 0, 0],
      ['L', 100, 0]
    ];

    expect(dashedCommands(COMMANDS, [10])).toEqual(dashedCommands(COMMANDS, [10, 10]));
    expect(dashedCommands(COMMANDS, [10, 5, 2])).toEqual(dashedCommands(COMMANDS, [10, 5, 2, 10, 5, 2]));
  });

  it('adds a solid line if its dash pattern cannot be used', () => {
    const COMMANDS: Command[] = [
      ['M', 0, 0],
      ['L', 100, 0],
      ['L', 100, 50],
      ['M', 5, 5],
      ['L', 7, 9]
    ];

    for (const dash of [[], [0, 5], [10, 0], [-1, 5], [Number.NaN, 5], [10, Number.POSITIVE_INFINITY]]) {
      expect(dashedCommands(COMMANDS, dash)).toEqual(COMMANDS);
    }
  });

  it('adds a segment as is if its length is not finite', () => {
    // Note: the second polyline is in a dash when it gets to its segment that has no finite length, unlike the first
    //       one, which starts with it.

    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 1e200, 0],
          ['M', 0, 10],
          ['L', 4, 10],
          ['L', Number.POSITIVE_INFINITY, 10]
        ],
        [10, 5]
      )
    ).toEqual([
      ['M', 0, 0],
      ['L', 1e200, 0],
      ['M', 0, 10],
      ['L', 4, 10],
      ['L', Number.POSITIVE_INFINITY, 10]
    ]);
  });

  it('only adds the dashes (or the parts of them) that are in its area', () => {
    // Note: the dashes are where they would be if they were all added, e.g. the first dash that can be seen is the one
    //       that starts 1,005 pixels along the first segment, i.e. 5 pixels into the area.

    const AREA: Area = [0, 0, 40, 10];

    expectSameCommands(
      dashedCommands(
        [
          ['M', -1000, 5],
          ['L', 1000, 5]
        ],
        [10, 5],
        AREA
      ),
      [
        ['M', 5, 5],
        ['L', 15, 5],
        ['M', 20, 5],
        ['L', 30, 5],
        ['M', 35, 5],
        ['L', 40, 5]
      ]
    );
    expectSameCommands(
      dashedCommands(
        [
          ['M', 5, -995],
          ['L', 5, 1000]
        ],
        [10, 5],
        AREA
      ),
      [
        ['M', 5, 0],
        ['L', 5, 5]
      ]
    );
  });

  it('adds nothing for a segment that is not in its area', () => {
    const AREA: Area = [0, 0, 40, 10];

    for (const [x1, y1, x2, y2] of [
      [-10, 5, -5, 5], // To the left, horizontal.
      [50, 5, 45, 5], // To the right, horizontal.
      [-10, -5, -10, 20], // To the left, vertical.
      [45, -5, 45, 20], // To the right, vertical.
      [5, -10, 5, -5], // Above, vertical.
      [5, 30, 5, 15], // Below, vertical.
      [-5, -10, 50, -10], // Above, horizontal.
      [-5, 15, 50, 15], // Below, horizontal.
      [-10, 5, 5, -10], // Past the top left corner.
      [35, 20, 50, 5], // Past the bottom right corner.
      [-30, -20, -10, -5] // Towards the area, without reaching it.
    ] as Piece[]) {
      expect(
        dashedCommands(
          [
            ['M', x1, y1],
            ['L', x2, y2]
          ],
          [10, 5],
          AREA
        )
      ).toEqual([]);
    }
  });

  it('accounts for the dashes that are not in its area', () => {
    // Note: the polyline leaves the area 25 pixels along (in a dash) and comes back to it 115 pixels along, and its
    //       dash pattern carries on as if all of it could be seen, i.e. it comes back in a gap, which ends 120 pixels
    //       along, where its last segment starts.

    expectSameCommands(
      dashedCommands(
        [
          ['M', 0, 5],
          ['L', 20, 5],
          ['L', 20, -25],
          ['L', 60, -25],
          ['L', 60, 5],
          ['L', 100, 5]
        ],
        [10, 5],
        [0, 0, 100, 10]
      ),
      [
        ['M', 0, 5],
        ['L', 10, 5],
        ['M', 15, 5],
        ['L', 20, 5],
        ['L', 20, 0],
        ['M', 60, 5],
        ['L', 70, 5],
        ['M', 75, 5],
        ['L', 85, 5],
        ['M', 90, 5],
        ['L', 100, 5]
      ]
    );
  });

  it('gets to the end of what can be seen of a segment however far from its area it starts', () => {
    // Note #1: adding the length of a dash to how far along a segment we are gets us nowhere once we are far enough
    //          along it (i.e. from about 1e17 pixels with our dash pattern), so dashes would be added forever if that
    //          was how we got to the end of what can be seen of a segment.
    // Note #2: what can be seen of a segment that starts very far from our area cannot be determined accurately (e.g.
    //          2,048 pixels of our first segment, rather than 1,100, when it starts 1e19 pixels from our area), so we
    //          only check its dashes when it doesn't start too far from our area. Otherwise, we check that we don't get
    //          more dashes than can be seen in our area, i.e. along its diagonal.

    const AREA: Area = [0, 0, 1100, 10];
    const DASH = [10, 5];
    const MAX_NB_OF_DASHES = Math.ceil(Math.hypot(1100, 10) / 15) + 1;

    for (let exponent = 3; exponent <= 150; ++exponent) {
      const far = 10 ** exponent;

      for (const [x1, y1, x2, y2] of [
        [-far, 5, far, 5], // Horizontal.
        [far, 5, -far, 6], // Nearly horizontal, the other way round.
        [550, -far, 551, far], // Nearly vertical.
        [-far, -far, far + 1000, far], // Along a diagonal.
        [-far, 5, 550, 5], // Ends in our area.
        [550, 5, far, 2 * far] // Starts in our area.
      ] as Piece[]) {
        const commands: Command[] = [
          ['M', x1, y1],
          ['L', x2, y2]
        ];
        const addedCommands = dashedCommands(commands, DASH, AREA);

        expect(addedCommands.filter(([command]) => command === 'M').length).toBeLessThanOrEqual(MAX_NB_OF_DASHES);
        expect(addedCommands.every(([, x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);

        if (exponent <= 6) {
          expectSamePieces(pieces(addedCommands), expectedPieces(commands, DASH, AREA));
        }
      }
    }
  });

  it('accurately dashes a segment that ends very far from its area', () => {
    // Note: what can be seen of a segment that starts in our area is at its start, however far it ends.

    for (const far of [1e9, 1e18, 1e100]) {
      expectSameCommands(
        dashedCommands(
          [
            ['M', 5, 5],
            ['L', far, 5]
          ],
          [10, 5],
          [0, 0, 40, 10]
        ),
        [
          ['M', 5, 5],
          ['L', 15, 5],
          ['M', 20, 5],
          ['L', 30, 5],
          ['M', 35, 5],
          ['L', 40, 5]
        ]
      );
    }
  });

  it('carries on in another path before a dash once its path has nearly as many points as it may have', () => {
    // Note: a path may have 8 points, so we carry on in another one before a dash from 7 points.

    expectSameCommands(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 100, 0]
        ],
        [10, 5],
        EVERYWHERE,
        8
      ),
      [
        ['M', 0, 0],
        ['L', 10, 0],
        ['M', 15, 0],
        ['L', 25, 0],
        ['M', 30, 0],
        ['L', 40, 0],
        ['M', 45, 0],
        ['L', 55, 0],
        ['E', 0, 0],
        ['M', 60, 0],
        ['L', 70, 0],
        ['M', 75, 0],
        ['L', 85, 0],
        ['M', 90, 0],
        ['L', 100, 0]
      ]
    );

    // Likewise before the first dash of a polyline (here, a path may have 5 points, i.e. another one from 4 points).

    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 5, 0],
          ['M', 0, 10],
          ['L', 5, 10],
          ['M', 0, 20],
          ['L', 5, 20]
        ],
        [10, 5],
        EVERYWHERE,
        5
      )
    ).toEqual([
      ['M', 0, 0],
      ['L', 5, 0],
      ['M', 0, 10],
      ['L', 5, 10],
      ['E', 0, 0],
      ['M', 0, 20],
      ['L', 5, 20]
    ]);
  });

  it('carries on in another path within a dash that has as many points as its path may have', () => {
    // Note: the dash carries on from where it was in the path that we had.

    expect(
      dashedCommands(
        [
          ['M', 0, 0],
          ['L', 1, 0],
          ['L', 2, 0],
          ['L', 3, 0],
          ['L', 4, 0],
          ['L', 5, 0]
        ],
        [100, 5],
        EVERYWHERE,
        4
      )
    ).toEqual([
      ['M', 0, 0],
      ['L', 1, 0],
      ['L', 2, 0],
      ['L', 3, 0],
      ['E', 0, 0],
      ['M', 3, 0],
      ['L', 4, 0],
      ['L', 5, 0]
    ]);
  });

  it('carries on in another path even if its dash pattern cannot be used', () => {
    // Note: a path may have 8 points, so we carry on in another one before a polyline from 7 points, and it may then
    //       have 3 points, so we carry on in another one as soon as a polyline has 3 points, from its last point.

    const COMMANDS: Command[] = [
      ['M', 0, 0],
      ['L', 1, 0],
      ['L', 2, 0],
      ['M', 0, 10],
      ['L', 1, 10],
      ['M', 0, 20],
      ['L', 1, 20],
      ['M', 0, 30],
      ['L', 1, 30]
    ];

    expect(dashedCommands(COMMANDS, [], EVERYWHERE, 8)).toEqual([
      ['M', 0, 0],
      ['L', 1, 0],
      ['L', 2, 0],
      ['M', 0, 10],
      ['L', 1, 10],
      ['M', 0, 20],
      ['L', 1, 20],
      ['E', 0, 0],
      ['M', 0, 30],
      ['L', 1, 30]
    ]);
    expect(dashedCommands(COMMANDS.slice(0, 5), [], EVERYWHERE, 3)).toEqual([
      ['M', 0, 0],
      ['L', 1, 0],
      ['L', 2, 0],
      ['E', 0, 0],
      ['M', 2, 0],
      ['M', 0, 10],
      ['L', 1, 10],
      ['E', 0, 0],
      ['M', 1, 10]
    ]);
  });

  it('adds the same dashes however many points a path may have, and never more points than that', () => {
    const random = randomGenerator(1234);

    for (let i = 0; i < 200; ++i) {
      const AREA: Area = [0, 0, 100, 60];

      const dash = Array.from({ length: 2 * (1 + Math.floor(3 * random())) }, () => 0.5 + 20 * random() * random());
      const maxNbOfPoints = 3 + Math.floor(40 * random() * random());
      const commands: Command[] = [];

      for (let j = 0, nbOfCommands = 2 + Math.floor(80 * random()); j < nbOfCommands; ++j) {
        commands.push([
          j === 0 || random() < 0.1 ? 'M' : 'L',
          -20 + 140 * random(),
          random() < 0.5 ? 30 + 2 * random() : -20 + 100 * random()
        ]);
      }

      const splitCommands = dashedCommands(commands, dash, AREA, maxNbOfPoints);
      let nbOfPoints = 0;

      for (const [command] of splitCommands) {
        nbOfPoints = command === 'E' ? 0 : nbOfPoints + 1;

        expect(nbOfPoints).toBeLessThanOrEqual(maxNbOfPoints);
      }

      expectSamePieces(pieces(splitCommands), pieces(dashedCommands(commands, dash, AREA)));
    }
  });

  it('adds the same dashes as if it went through all of them', () => {
    const random = randomGenerator(2026);
    const coordinate = (): number => {
      // A coordinate that is in the area, around it, or far from it, and that is often the same as another one (i.e.
      // horizontal and vertical segments, and segments that have no length).

      const value = random();
      const range = value < 0.6 ? 150 : value < 0.9 ? 600 : 20000;

      return random() < 0.2 ? Math.round((random() - 0.4) * 4) * 50 : (random() - 0.4) * range;
    };

    for (let i = 0; i < 400; ++i) {
      const area: Area = [-20 + 40 * random(), -20 + 40 * random(), 60 + 60 * random(), 40 + 60 * random()];
      const dash = Array.from({ length: 2 * (1 + Math.floor(3 * random())) }, () => 0.5 + 30 * random() * random());
      const commands: Command[] = [];

      for (let j = 0, nbOfCommands = 2 + Math.floor(60 * random()); j < nbOfCommands; ++j) {
        commands.push([j === 0 || random() < 0.1 ? 'M' : 'L', coordinate(), coordinate()]);
      }

      expectSamePieces(pieces(dashedCommands(commands, dash, area)), expectedPieces(commands, dash, area));
    }
  });
});
