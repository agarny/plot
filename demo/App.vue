<template>
  <div class="demo">
    <main class="demo-main" :class="{ 'demo-main-scrollable': layout === 'scrollable' }" :style="gridStyle">
      <div v-for="(data, index) in plottedDatasets" :key="index" class="demo-plot">
        <OpenCORPlot :ref="(plot) => setPlotRef(plot, index)"
          :data="data"
          :theme="instanceTheme(index)"
          :levelOfDetail="levelOfDetail"
          :live="liveRunning"
          :showLegend="instanceLegend(index)"
          :legendPosition="instanceLegendPosition(index)"
          :syncLegendPosition="linkedLegendPositions"
          :customContextMenu="customContextMenu"
          :contextMenuItems="contextMenuItems"
          :xAxisAlign="alignedXAxes ? ALIGN_GROUP : undefined"
          :xAxisSync="linkedXAxes ? SYNC_GROUP : undefined"
          v-model:syncHoverTooltip="linkedHoverTooltips"
          :yAxisAlign="alignedYAxes ? ALIGN_GROUP : undefined"
          :yAxisSync="linkedYAxes ? SYNC_GROUP : undefined"
          @contextMenu="(event) => onContextMenu(event, index)"
          @csvExport="onCsvExport"
          @axesUpdated="(settings) => onAxesUpdated(settings, index)"
          @rangesUpdated="(ranges) => onRangesUpdated(ranges, index)"
          @update:showLegend="(shown) => onLegendUpdated(shown, index)"
          @update:legendPosition="(position) => onLegendPositionUpdated(position, index)"
        />
      </div>
    </main>
    <aside class="demo-sidebar">
      <h1>OpenCOR Plot</h1>
      <!--
      Note: each of our sections can be collapsed, and which of them are collapsed gets remembered (see
            sectionBindings()).
      -->

      <details class="demo-section" v-bind="sectionBindings('status')">
        <summary><h2>Status</h2></summary>
        <!--
        Note #1: our status has a fixed number of rows, each of which is a single line (with an ellipsis and a tooltip
                 if its value is too long), so that it never makes the rest of our sidebar move.
        Note #2: a value is highlighted while it is in progress (e.g. "Running..."), and briefly once it has changed
                 (except for our frame rate, which changes all the time). For the latter, the span of a value is keyed
                 by its contents, so that it gets recreated (and its highlight animation replayed) whenever it changes.
        -->

        <dl class="demo-status">
          <template v-for="row in statusRows" :key="row.term">
            <dt>{{ row.term }}</dt>
            <dd>
              <span :key="row.value" class="demo-status-value" :class="statusValueClass(row.value, row.term !== 'Frame rate')"
                :title="row.value"
              >
                {{ row.value || '—' }}
              </span>
            </dd>
          </template>
        </dl>
      </details>
      <details class="demo-section" v-bind="sectionBindings('benchmark')">
        <summary><h2>Benchmark</h2></summary>
        <button v-if="benchmarking" type="button" @click="cancelBenchmark">Stop benchmark</button>
        <button v-else type="button" :disabled="!datasets.length" @click="runBenchmark">Run benchmark</button>
        <!--
        Note: like our status (see above), our benchmark results have a fixed number of rows, each of which is a single
              line, and a result is highlighted while it is in progress and briefly once it has changed.
        -->

        <div class="demo-benchmark" role="table" aria-label="Benchmark results">
          <div role="row" class="demo-benchmark-row demo-benchmark-header">
            <span role="columnheader">Interaction</span>
            <span role="columnheader">FPS</span>
            <span role="columnheader">Redraw</span>
            <span role="columnheader" title="95th percentile of the redraw time">95%</span>
          </div>
          <div v-for="row in benchmarkRows" :key="row.label" role="row" class="demo-benchmark-row">
            <span role="rowheader">{{ row.label }}</span>
            <span v-if="row.running" role="cell" class="demo-status-value demo-benchmark-running" :class="statusValueClass('Running...')">
              Running...
            </span>
            <template v-else>
              <span v-for="(value, index) in row.values" :key="`${index}:${value}`" role="cell" class="demo-status-value"
                :class="statusValueClass(value)"
              >
                {{ value || '—' }}
              </span>
            </template>
          </div>
        </div>
      </details>
      <details class="demo-section" v-bind="sectionBindings('data')">
        <summary><h2>Data</h2></summary>
        <label class="demo-field">
          <span>Kind</span>
          <select v-model="kind">
            <option v-for="(name, value) in DATA_KINDS" :key="value" :value="value">{{ name }}</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Traces</span>
          <select v-model.number="nbOfTraces">
            <option v-for="value in NBS_OF_TRACES" :key="value" :value="value"
              :disabled="tooManyPoints(nbOfInstances, value, nbOfPoints)"
            >
              {{ formatNumber(value) }}
            </option>
          </select>
        </label>
        <label class="demo-field">
          <span>Points per trace</span>
          <select v-model.number="nbOfPoints">
            <option v-for="value in NBS_OF_POINTS" :key="value" :value="value"
              :disabled="tooManyPoints(nbOfInstances, nbOfTraces, value)"
            >
              {{ formatNumber(value) }}
            </option>
          </select>
        </label>
        <label class="demo-field">
          <span>Instances</span>
          <select v-model.number="nbOfInstances">
            <option v-for="value in NBS_OF_INSTANCES" :key="value" :value="value"
              :disabled="tooManyPoints(value, nbOfTraces, nbOfPoints)"
            >
              {{ formatNumber(value) }}
            </option>
          </select>
        </label>
      </details>
      <details class="demo-section" v-bind="sectionBindings('live')">
        <summary><h2>Live</h2></summary>
        <label class="demo-check">
          <input v-model="live" type="checkbox" />
          Plot live
        </label>
        <label class="demo-field">
          <span>Points per second</span>
          <select v-model.number="nbOfPointsPerSecond" :disabled="!live">
            <option v-for="value in NBS_OF_POINTS_PER_SECOND" :key="value" :value="value">{{ formatNumber(value) }}</option>
          </select>
        </label>
        <label class="demo-field">
          <span>X range</span>
          <select v-model="xRange" :disabled="!live">
            <option value="fixed">Fixed</option>
            <option value="growing">Growing</option>
          </select>
        </label>
      </details>
      <details class="demo-section" v-bind="sectionBindings('plot')">
        <summary><h2>Plot</h2></summary>
        <label class="demo-field">
          <span>Layout</span>
          <select v-model="layout">
            <option value="grid">Grid</option>
            <option value="stacked">Stacked</option>
            <option value="scrollable">Stacked (scrollable)</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Title</span>
          <select v-model="titlePosition">
            <option v-for="(name, value) in TITLE_POSITIONS" :key="value" :value="value">{{ name }}</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Legend position</span>
          <select v-model="legendPosition">
            <option
              v-for="(name, value) in LEGEND_POSITIONS"
              :key="value"
              :value="value"
              :disabled="value === 'mixed' && sharedLegendPositions"
            >
              {{ name }}
            </option>
          </select>
        </label>
        <label class="demo-field">
          <span>Theme</span>
          <select v-model="theme">
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="mixed">Mixed</option>
          </select>
        </label>
        <label class="demo-check">
          <input v-model="levelOfDetail" type="checkbox" />
          Level of detail
        </label>
        <label class="demo-check">
          <input type="checkbox" :checked="allLegends()" :indeterminate="someLegends()" @change="onLegendChange" />
          Legend
        </label>
        <label class="demo-check">
          <input v-model="customContextMenu" type="checkbox" />
          Custom context menu
        </label>
      </details>
      <details class="demo-section" v-bind="sectionBindings('axes')">
        <summary><h2>Axes</h2></summary>
        <label class="demo-field">
          <span>Y range</span>
          <select v-model="yRange">
            <option value="auto">Automatic</option>
            <option value="fromZero">From 0</option>
            <option value="upToZero">Up to 0</option>
          </select>
        </label>
        <!--
        Note: the settings that apply to both of our axes, with a column for each axis.
        -->

        <div class="demo-axes" role="group" aria-label="Axis settings">
          <span />
          <span class="demo-axes-header">X</span>
          <span class="demo-axes-header">Y</span>
          <template v-for="setting in AXIS_SETTINGS" :key="setting.name">
            <span>{{ setting.label }}</span>
            <input v-for="axis in AXES" :key="axis" type="checkbox" :aria-label="`${setting.label} (${axis.toUpperCase()} axis)`"
              :checked="setting.checked(axis)" :indeterminate="setting.indeterminate?.(axis) ?? false"
              @change="setting.change(axis, $event)"
            />
          </template>
        </div>
        <label class="demo-check">
          <input v-model="linkedHoverTooltips" type="checkbox" :disabled="!linkedXAxes" />
          Linked hover tooltips
        </label>
        <label class="demo-check">
          <input v-model="linkedLegendPositions" type="checkbox" :disabled="!linkedXAxes" />
          Linked legend positions
        </label>
      </details>
      <details class="demo-section" v-bind="sectionBindings('lines')">
        <summary><h2>Lines</h2></summary>
        <label class="demo-field">
          <span>Type</span>
          <select v-model="lineType">
            <option v-for="(name, value) in LINE_TYPES" :key="value" :value="value">{{ name }}</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Thickness</span>
          <select v-model.number="lineThickness" :disabled="lineType === 'none'">
            <option v-for="value in LINE_THICKNESSES" :key="value" :value="value">{{ value }} px</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Opacity</span>
          <select v-model.number="lineOpacity">
            <option v-for="value in LINE_OPACITIES" :key="value" :value="value">{{ 100 * value }}%</option>
          </select>
        </label>
      </details>
      <details class="demo-section" v-bind="sectionBindings('markers')">
        <summary><h2>Markers</h2></summary>
        <label class="demo-field">
          <span>Type</span>
          <select v-model="markerType">
            <option v-for="(name, value) in MARKER_TYPES" :key="value" :value="value">{{ name }}</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Size</span>
          <select v-model.number="markerSize" :disabled="!markerStyled">
            <option v-for="value in MARKER_SIZES" :key="value" :value="value">{{ value }} px</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Fill</span>
          <select v-model="markerFill" :disabled="!markerStyled">
            <option v-for="(name, value) in MARKER_FILLS" :key="value" :value="value">{{ name }}</option>
          </select>
        </label>
        <label class="demo-field">
          <span>Outline</span>
          <select v-model.number="markerLineThickness" :disabled="!markerStyled">
            <option value="default">Default</option>
            <option v-for="value in MARKER_LINE_THICKNESSES" :key="value" :value="value">{{ value }} px</option>
          </select>
        </label>
      </details>
    </aside>
    <!--
    Note: a (very) basic custom context menu, to show how a consumer can use its own context menu (see onContextMenu()).
    -->

    <ul v-if="customMenu" ref="customMenuRef" class="demo-custom-menu" tabindex="-1"
      :style="{ left: `${customMenu.x}px`, top: `${customMenu.y}px` }"
      @keydown.escape="hideCustomMenu"
    >
      <li v-for="(item, index) in customMenu.items" :key="index">
        <strong v-if="item.header">{{ item.label }}</strong>
        <hr v-else-if="item.separator" />
        <button v-else type="button" :aria-disabled="item.disabled ? 'true' : undefined" @click="onCustomMenuItemClick(item)">
          <span>{{ item.label }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import * as vue from 'vue';

import OpenCORPlot, {
  type ContextMenuAction,
  type ContextMenuItem,
  type PlotAxesSettings,
  type PlotAxisSettings,
  type PlotContextMenuEvent,
  type PlotCsvExportEvent,
  type PlotData,
  type PlotLegendPosition,
  type PlotLineType,
  type PlotMarkerType,
  type PlotMemoryUsage,
  type PlotRanges,
  type PlotTheme,
  type PlotTitlePosition
} from '../index';
import {
  BENCHMARK_INTERACTIONS,
  BENCHMARK_PAN_ZOOMS,
  type BenchmarkReport,
  type BenchmarkResult,
  type BenchmarkScenario,
  type DemoBenchmark
} from './benchmark';
import { DATA_KINDS, type DataKind, plotData } from './data';

type PlotInstance = InstanceType<typeof OpenCORPlot>;

// Our options.

const NBS_OF_TRACES = [1, 3, 10, 30, 100];
const NBS_OF_POINTS = [10, 100, 1000, 10000, 100000, 1000000, 10000000];
const NBS_OF_INSTANCES = [1, 2, 4, 9, 16, 25, 36, 49];
const NBS_OF_POINTS_PER_SECOND = [10, 100, 1000, 10000, 100000, 1000000];

const kind = vue.ref<DataKind>('smooth');
const nbOfTraces = vue.ref<number>(3);
const nbOfPoints = vue.ref<number>(1000);
const nbOfInstances = vue.ref<number>(1);
const theme = vue.ref<PlotTheme | 'mixed'>('mixed');
const levelOfDetail = vue.ref<boolean>(true);
const customContextMenu = vue.ref<boolean>(false);
const titlePosition = vue.ref<PlotTitlePosition | 'none' | 'mixed'>('none'); // Where our plot titles are.
const legendPosition = vue.ref<PlotLegendPosition | 'mixed'>('right'); // Where our legends are.

// Where the legend of each of our instances is, if the user moved it using the context menu of that instance.

const instanceLegendPositions = vue.ref<(PlotLegendPosition | undefined)[]>([]);

// Whether our instances are in a grid, stacked (in one column), or stacked in a scrollable column (see gridStyle).

const layout = vue.ref<'grid' | 'stacked' | 'scrollable'>('grid');
const alignedXAxes = vue.ref<boolean>(true); // Whether the X axes of our instances line up (see ALIGN_GROUP).
const linkedXAxes = vue.ref<boolean>(true); // Whether the X axes of our instances are synchronised (see SYNC_GROUP).

// Whether our instances show their hover tooltip when another instance, which X axis is linked to theirs, is hovered,
// which the user can also change using the context menu of any of them (hence v-model:syncHoverTooltip).

const linkedHoverTooltips = vue.ref<boolean>(true);

// Whether our instances share where their legend is with the other instances, which X axis is linked to theirs (see
// sharedLegendPositions).

const linkedLegendPositions = vue.ref<boolean>(true);
const alignedYAxes = vue.ref<boolean>(true); // Whether the Y axes of our instances line up (see ALIGN_GROUP).
const linkedYAxes = vue.ref<boolean>(false); // Whether the Y axes of our instances are synchronised (see SYNC_GROUP).
const live = vue.ref<boolean>(false);
const nbOfPointsPerSecond = vue.ref<number>(1000);
const xRange = vue.ref<'fixed' | 'growing'>('fixed');
const yRange = vue.ref<'auto' | 'fromZero' | 'upToZero'>('auto'); // Whether one end of our Y axes is set to 0.
const lineType = vue.ref<PlotLineType | 'mixed'>('mixed'); // The type of the line of our traces (see LINE_TYPES).
const lineThickness = vue.ref<number>(2); // The thickness of the line of our traces (in pixels).
const lineOpacity = vue.ref<number>(1); // The opacity of the line of our traces, and therefore of their markers.
const markerType = vue.ref<PlotMarkerType | 'default' | 'mixed'>('default'); // Type of our markers (see MARKER_TYPES).
const markerSize = vue.ref<number>(6); // The size of our markers (in pixels).
const markerFill = vue.ref<'line' | 'white' | 'transparent'>('line'); // The fill of our markers (see MARKER_FILLS).
const markerLineThickness = vue.ref<number | 'default'>('default'); // Thickness of the outline of our markers (in px).
const defaultSettings = vue.ref<PlotAxesSettings>({
  x: { log: false, grid: true },
  y: { log: false, grid: true }
}); // Settings of the axes of a new instance, i.e. the settings that were last changed.
const instanceSettings = vue.ref<PlotAxesSettings[]>([]); // Settings of the axes of each of our instances.
const defaultLegend = vue.ref<boolean>(true); // Whether a new instance shows its legend, i.e. what was last changed.
const instanceLegends = vue.ref<boolean[]>([]); // Whether each of our instances shows its legend.

const formatNumber = (value: number): string => {
  return value.toLocaleString('en');
};

const formatBytes = (bytes: number): string => {
  // Return the given number of bytes in B, KB, MB, or GB (with one decimal), whichever is the most appropriate.

  const UNITS = ['B', 'KB', 'MB', 'GB'];

  let value = bytes;
  let unit = 0;

  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    ++unit;
  }

  return unit ? `${value.toFixed(1)} ${UNITS[unit]}` : `${value} B`;
};

const percentage = (ratio: number): string => {
  return ratio.toLocaleString('en', { style: 'percent', maximumSignificantDigits: 2 });
};

// Whether the system uses dark mode, which we keep track of so that our mixed theme can alternate between the theme of
// the system and the other one.

const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)');
const systemUsesDarkMode = vue.ref<boolean>(darkModeQuery.matches);

const onDarkModeChange = (event: MediaQueryListEvent): void => {
  systemUsesDarkMode.value = event.matches;
};

darkModeQuery.addEventListener('change', onDarkModeChange);

const instanceTheme = (index: number): PlotTheme => {
  // Return the theme of the given instance, alternating between the theme of the system (for our first instance) and
  // the other one if our theme is mixed.

  if (theme.value === 'mixed') {
    return index % 2 ? (systemUsesDarkMode.value ? 'light' : 'dark') : 'system';
  }

  return theme.value;
};

// Our data, i.e. the data of each of our instances.
// Note #1: we limit the total number of points that we plot since each point takes 16 bytes (8 bytes for its X value,
//          which our traces share if possible, and 8 bytes for its Y value), e.g. 100,000,000 points take at least 800
//          MB. So, the options that would exceed that limit are disabled.
// Note #2: we let our status get painted before generating our data since it may take a while.

const MAX_TOTAL_NB_OF_POINTS = 100000000;

const tooManyPoints = (instances: number, traces: number, points: number): boolean => {
  return instances * traces * points > MAX_TOTAL_NB_OF_POINTS;
};

const datasets = vue.shallowRef<PlotData[]>([]);
const dataStatus = vue.ref<string>('');
const dataMemoryStatus = vue.ref<string>(''); // Memory used by our data.
let generatedDatasets: PlotData[] = [];
let dataGeneration = 0;

const nextPaint = (): Promise<void> => {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  });
};

const generateData = async (): Promise<void> => {
  const generation = ++dataGeneration;
  const totalNbOfPoints = nbOfInstances.value * nbOfTraces.value * nbOfPoints.value;

  // Release our current data before generating our new data, so that we don't need memory for both.

  stopLive();

  datasets.value = [];
  generatedDatasets = [];
  dataStatus.value = 'Generating...';
  dataMemoryStatus.value = '';
  firstDrawStatus.value = '';

  await nextPaint();

  if (generation !== dataGeneration) {
    return;
  }

  const startTime = performance.now();

  generatedDatasets = Array.from({ length: nbOfInstances.value }, (_value, instance) =>
    plotData(kind.value, nbOfTraces.value, nbOfPoints.value, instance)
  );
  dataStatus.value = `${formatNumber(totalNbOfPoints)} points in ${formatNumber(Math.round(performance.now() - startTime))} ms`;

  // Determine how much memory our data uses, making sure that we count only once the X values that our traces share.

  const buffers = new Set<ArrayBufferLike>();

  for (const data of generatedDatasets) {
    for (const trace of data.traces) {
      buffers.add(trace.x.buffer);
      buffers.add(trace.y.buffer);
    }
  }

  dataMemoryStatus.value = formatBytes([...buffers].reduce((sum, buffer) => sum + buffer.byteLength, 0));

  showData();
};

// Live updating, i.e. our data gets plotted as if it was being generated (e.g. by a simulation), at the given number of
// points per second (per trace), starting again after a short pause once all of it has been plotted.
// Note #1: the X and Y values of a trace are views of the same buffers as before (i.e. those of our generated data),
//          only longer, i.e. they are a continuation of their previous values (see traceValues.ts).
// Note #2: our X range is either the range of our data so far (i.e. it grows) or the range of all of our data (i.e. it
//          is fixed), like a simulation that is plotted for its whole duration.
// Note #3: our instances are only told that our data is live while a run is going (i.e. while some of our data has yet
//          to be plotted), so that the last point of their traces only gets marked during a run, like a consumer would
//          do while a simulation is running.

const LIVE_PAUSE = 1000; // Pause (in milliseconds) before starting again, once all of our data has been plotted.

let liveFrameId = 0;
let liveNbOfPoints = 0; // Number of points per trace that we have plotted so far.
let liveTotalNbOfPoints = 0; // Number of points per trace that we will have plotted in the end.
const liveStatus = vue.ref<string>('');
const liveRunning = vue.ref<boolean>(false); // Whether a run is going, i.e. some of our data is yet to be plotted.

const xAxisRange = (data: PlotData): [number, number] => {
  // Return the range of the X values of all the traces of the given data.

  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const xValues of new Set(data.traces.map((trace) => trace.x))) {
    for (const x of xValues) {
      if (x < min) {
        min = x;
      }

      if (x > max) {
        max = x;
      }
    }
  }

  return min <= max ? [min, max] : [0, 1];
};

const liveDatasets = (nbOfPoints: number, xAxisRanges: ([number, number] | undefined)[]): PlotData[] => {
  // Return our generated data, but with only the given number of points per trace, making sure that our traces still
  // share their X values (since it's what a consumer would do).

  return generatedDatasets.map((data, instance) => {
    const xViews = new Map<Float64Array, Float64Array>();

    return {
      ...data,
      xAxis: { ...data.xAxis, range: xAxisRanges[instance] },
      traces: data.traces.map((trace) => {
        let x = xViews.get(trace.x);

        if (!x) {
          x = trace.x.subarray(0, nbOfPoints);

          xViews.set(trace.x, x);
        }

        return { ...trace, x, y: trace.y.subarray(0, nbOfPoints) };
      })
    };
  });
};

const stopLive = (): void => {
  cancelAnimationFrame(liveFrameId);

  liveFrameId = 0;
  liveStatus.value = '';
  liveRunning.value = false;
};

const startLive = (): void => {
  stopLive();

  const totalNbOfPoints = nbOfPoints.value;
  const pointsPerMillisecond = nbOfPointsPerSecond.value / 1000;
  const xAxisRanges = generatedDatasets.map((data) => (xRange.value === 'fixed' ? xAxisRange(data) : undefined));
  let startTime = performance.now();

  liveNbOfPoints = -1;
  liveTotalNbOfPoints = totalNbOfPoints;

  const onFrame = (time: number): void => {
    // Start again, if all of our data has been plotted and we have paused long enough.

    let elapsedTime = time - startTime;

    if (elapsedTime > totalNbOfPoints / pointsPerMillisecond + LIVE_PAUSE) {
      startTime = time;
      elapsedTime = 0;
    }

    // Plot our data so far, if we have new points.

    const newNbOfPoints = Math.min(totalNbOfPoints, Math.floor(elapsedTime * pointsPerMillisecond));

    if (newNbOfPoints !== liveNbOfPoints) {
      liveNbOfPoints = newNbOfPoints;

      datasets.value = liveDatasets(newNbOfPoints, xAxisRanges);
    }

    liveRunning.value = newNbOfPoints < totalNbOfPoints;

    liveFrameId = requestAnimationFrame(onFrame);
  };

  liveFrameId = requestAnimationFrame(onFrame);
};

// Time to first draw, i.e. the time it takes from giving all of our data to our instances to them having drawn it (and
// the browser having painted it), which includes the time it takes to (re)create our instances, to process our data
// (see plotData() in PlotWidget.vue), and to draw it (e.g. building its level of detail).

const firstDrawStatus = vue.ref<string>(''); // Time to first draw of our data, if it was not plotted live.
let firstDrawTime = 0; // Time to first draw of our data (in milliseconds), if it was not plotted live.
let showGeneration = 0; // Number of times that we showed our data, so that we can discard outdated time measurements.

const showData = (): void => {
  // Show our generated data, either live or all at once, in which case we measure the time to first draw.

  const generation = ++showGeneration;

  firstDrawStatus.value = '';

  if (live.value) {
    startLive();
  } else {
    stopLive();

    const startTime = performance.now();

    datasets.value = generatedDatasets;

    void nextPaint().then(() => {
      if (generation === showGeneration) {
        firstDrawTime = performance.now() - startTime;
        firstDrawStatus.value = `${formatNumber(Math.round(firstDrawTime))} ms`;
      }
    });
  }
};

vue.watch([kind, nbOfTraces, nbOfPoints, nbOfInstances], generateData, { immediate: true });

vue.watch([live, nbOfPointsPerSecond, xRange], () => {
  if (generatedDatasets.length) {
    showData();
  }
});

// The settings of the axes of our instances (i.e. whether they are logarithmic and whether their grid lines are shown),
// which our data says (see plottedDatasets) and which we keep in sync with our instances, since the user can also
// change them using the context menu of an instance (see onAxesUpdated()), like a consumer would do to keep track of
// them.
// Note #1: a checkbox is checked if a setting is set for all of our instances, and is indeterminate if it is only set
//          for some of them (e.g. if our axes are not linked and the user made one of them logarithmic).
// Note #2: a new instance gets the settings that were last changed, whether using a checkbox or the context menu of an
//          instance, so that it looks like the instances that were last changed.

type AxisKey = keyof PlotAxesSettings;
type AxisSetting = keyof PlotAxisSettings;

const instanceAxesSettings = (index: number): PlotAxesSettings => {
  return instanceSettings.value[index] ?? defaultSettings.value;
};

const allSet = (axisKey: AxisKey, setting: AxisSetting): boolean => {
  return (
    datasets.value.length > 0 && datasets.value.every((_data, index) => instanceAxesSettings(index)[axisKey][setting])
  );
};

const someSet = (axisKey: AxisKey, setting: AxisSetting): boolean => {
  return (
    !allSet(axisKey, setting) && datasets.value.some((_data, index) => instanceAxesSettings(index)[axisKey][setting])
  );
};

const withSetting = (
  axesSettings: PlotAxesSettings,
  axisKey: AxisKey,
  setting: AxisSetting,
  value: boolean
): PlotAxesSettings => {
  return { ...axesSettings, [axisKey]: { ...axesSettings[axisKey], [setting]: value } };
};

const onSettingChange = (axisKey: AxisKey, setting: AxisSetting, event: Event): void => {
  const value = (event.target as HTMLInputElement).checked;

  defaultSettings.value = withSetting(defaultSettings.value, axisKey, setting, value);
  instanceSettings.value = datasets.value.map((_data, index) =>
    withSetting(instanceAxesSettings(index), axisKey, setting, value)
  );
};

const onAxesUpdated = (axesSettings: PlotAxesSettings, index: number): void => {
  // Keep track of the settings of the axes of the given instance, which are also those of a new instance (see Note #2
  // above), making sure that our other instances keep theirs (rather than get our new default settings).

  instanceSettings.value = datasets.value.map((_data, i) => (i === index ? axesSettings : instanceAxesSettings(i)));
  defaultSettings.value = axesSettings;
};

// The settings that apply to each of our axes, which we show as a grid with a row for each setting and a column (of
// checkboxes) for each axis (see our template), i.e. the settings of the axes of our instances (see above), and whether
// those axes line up and are synchronised across our instances.

interface AxisSettingRow {
  name: string;
  label: string;
  checked: (axisKey: AxisKey) => boolean;
  indeterminate?: (axisKey: AxisKey) => boolean;
  change: (axisKey: AxisKey, event: Event) => void;
}

const AXES: AxisKey[] = ['x', 'y'];

const instancesAxisSetting = (setting: AxisSetting, label: string): AxisSettingRow => {
  return {
    name: setting,
    label,
    checked: (axisKey) => allSet(axisKey, setting),
    indeterminate: (axisKey) => someSet(axisKey, setting),
    change: (axisKey, event) => {
      onSettingChange(axisKey, setting, event);
    }
  };
};

const axisGroupSetting = (name: string, label: string, values: Record<AxisKey, vue.Ref<boolean>>): AxisSettingRow => {
  return {
    name,
    label,
    checked: (axisKey) => values[axisKey].value,
    change: (axisKey, event) => {
      values[axisKey].value = (event.target as HTMLInputElement).checked;
    }
  };
};

const AXIS_SETTINGS: AxisSettingRow[] = [
  instancesAxisSetting('grid', 'Grid lines'),
  instancesAxisSetting('log', 'Logarithmic'),
  axisGroupSetting('aligned', 'Aligned across plots', { x: alignedXAxes, y: alignedYAxes }),
  axisGroupSetting('linked', 'Linked across plots', { x: linkedXAxes, y: linkedYAxes })
];

// Whether our instances show their legend, which we keep in sync with our instances, since the user can also show or
// hide the legend of an instance using its context menu (see onLegendUpdated()), like for the settings of their axes
// (see Note #1 and Note #2 above).

const instanceLegend = (index: number): boolean => {
  return instanceLegends.value[index] ?? defaultLegend.value;
};

const instanceLegendPosition = (index: number): PlotLegendPosition => {
  // Return where the legend of the given instance is, i.e. where the user moved it using the context menu of that
  // instance, if they did, or at another position for each of our instances if our legend positions are mixed, so that
  // we can check that their plotting areas still line up.

  return (
    instanceLegendPositions.value[index] ??
    (legendPosition.value === 'mixed'
      ? (MIXED_LEGEND_POSITIONS[index % MIXED_LEGEND_POSITIONS.length] ?? 'right')
      : legendPosition.value)
  );
};

// Whether our instances share where their legend is, i.e. whether their X axes and legend positions are linked, in
// which case our legend positions cannot be mixed (hence the Mixed option being disabled then).

const sharedLegendPositions = vue.computed<boolean>(() => linkedXAxes.value && linkedLegendPositions.value);

const onLegendPositionUpdated = (position: PlotLegendPosition, index: number): void => {
  // Keep track of where the user moved the legend of the given instance using its context menu or, if our instances
  // share where their legend is, where all our instances now have their legend, so that our legend position says the
  // same.

  if (sharedLegendPositions.value) {
    legendPosition.value = position;

    return;
  }

  instanceLegendPositions.value = datasets.value.map((_data, i) =>
    i === index ? position : instanceLegendPositions.value[i]
  );
};

// Forget where the user moved the legend of our instances when our legend position changes, so that it applies to all
// of them.

vue.watch(legendPosition, () => {
  instanceLegendPositions.value = [];
});

// Have all our instances use the same legend position when they start sharing where their legend is (be it because
// their X axes or their legend positions get linked), using the position that they would otherwise all take on, i.e.
// that of our first instance, which is the first one to share it with our synchronisation group (e.g. Top if our legend
// positions were mixed).
// Note: we also forget where the user moved the legend of our instances, since an instance that adopts the legend
//       position of our group only updates our legend position (see onLegendPositionUpdated()), which may already be
//       that position, in which case its legendPosition prop would otherwise keep saying where the user moved it.

vue.watch(sharedLegendPositions, (shared: boolean) => {
  if (shared) {
    legendPosition.value = instanceLegendPosition(0);
    instanceLegendPositions.value = [];
  }
});

const allLegends = (): boolean => {
  return datasets.value.length > 0 && datasets.value.every((_data, index) => instanceLegend(index));
};

const someLegends = (): boolean => {
  return !allLegends() && datasets.value.some((_data, index) => instanceLegend(index));
};

const onLegendChange = (event: Event): void => {
  const value = (event.target as HTMLInputElement).checked;

  defaultLegend.value = value;
  instanceLegends.value = datasets.value.map(() => value);
};

const onLegendUpdated = (shown: boolean, index: number): void => {
  // Keep track of whether the given instance shows its legend, which is also whether a new instance does, making sure
  // that our other instances keep showing (or hiding) theirs (rather than do what a new instance would do).

  instanceLegends.value = datasets.value.map((_data, i) => (i === index ? shown : instanceLegend(i)));
  defaultLegend.value = shown;
};

// Forget about the settings of the instances that we no longer have, so that an instance that we get again is a new
// instance (see Note #2 above).
// Note: we do this when our number of instances changes rather than when our datasets do, since we have no datasets
//       while we generate new ones (see generateData()).

vue.watch(nbOfInstances, (newNbOfInstances: number) => {
  instanceSettings.value = instanceSettings.value.slice(0, newNbOfInstances);
  instanceLegends.value = instanceLegends.value.slice(0, newNbOfInstances);
  instanceLegendPositions.value = instanceLegendPositions.value.slice(0, newNbOfInstances);
});

// Our data, as given to our instances, i.e. with our title, axis, line, and marker options applied to it.
// Note #1: we only create new data objects when our data or our options change, since giving new data to our instances
//          makes them update their plot.
// Note #2: with mixed lines (or markers), each of our traces has another type of line (or marker) other than none, so
//          that they can be told apart and compared.
// Note #3: with default markers, our traces have no marker style, i.e. they only have markers if they have fewer than
//          20 points, so our other marker options don't apply.
// Note #4: with mixed titles, each of our instances has its title at another position, so that we can check that their
//          plotting areas still line up.

const TITLE_POSITIONS: Record<typeof titlePosition.value, string> = {
  none: 'None',
  top: 'Top',
  left: 'Left',
  right: 'Right',
  bottom: 'Bottom',
  mixed: 'Mixed'
};
const MIXED_TITLE_POSITIONS: PlotTitlePosition[] = ['top', 'left', 'right', 'bottom'];
const LEGEND_POSITIONS: Record<typeof legendPosition.value, string> = {
  top: 'Top',
  left: 'Left',
  right: 'Right',
  bottom: 'Bottom',
  mixed: 'Mixed'
};
const MIXED_LEGEND_POSITIONS: PlotLegendPosition[] = ['top', 'left', 'right', 'bottom'];
const Y_RANGES: Record<typeof yRange.value, [number | null, number | null] | undefined> = {
  auto: undefined,
  fromZero: [0, null],
  upToZero: [null, 0]
};

const LINE_TYPES: Record<typeof lineType.value, string> = {
  solid: 'Solid',
  dash: 'Dash',
  dot: 'Dot',
  dashDot: 'Dash dot',
  dashDotDot: 'Dash dot dot',
  none: 'None',
  mixed: 'Mixed'
};
const MIXED_LINE_TYPES: PlotLineType[] = ['solid', 'dash', 'dot', 'dashDot', 'dashDotDot'];
const LINE_THICKNESSES = [0.5, 1, 2, 3, 5];
const LINE_OPACITIES = [1, 0.5, 0.25];
const MARKER_TYPES: Record<typeof markerType.value, string> = {
  default: 'Default',
  circle: 'Circle',
  square: 'Square',
  diamond: 'Diamond',
  triangleUp: 'Triangle up',
  triangleDown: 'Triangle down',
  triangleLeft: 'Triangle left',
  triangleRight: 'Triangle right',
  xCross: 'X cross',
  plus: 'Plus',
  star: 'Star',
  hDash: 'Horizontal dash',
  vDash: 'Vertical dash',
  none: 'None',
  mixed: 'Mixed'
};
const MIXED_MARKER_TYPES: PlotMarkerType[] = [
  'circle',
  'square',
  'diamond',
  'triangleUp',
  'triangleDown',
  'triangleLeft',
  'triangleRight',
  'xCross',
  'plus',
  'star',
  'hDash',
  'vDash'
];
const MARKER_SIZES = [3, 6, 10, 15];
const MARKER_FILLS: Record<typeof markerFill.value, string> = {
  line: 'Line colour',
  white: 'White',
  transparent: 'None'
};
const MARKER_LINE_THICKNESSES = [0, 1, 2, 3];

const markerStyled = vue.computed<boolean>(() => markerType.value !== 'default' && markerType.value !== 'none');

const transparentColor = (color: string, opacity: number): string => {
  // Return the given colour (i.e. a #RRGGBB or an hsl() colour, see traceColor() in data.ts) with the given opacity.

  if (opacity === 1) {
    return color;
  }

  return color.startsWith('#')
    ? `${color}${Math.round(255 * opacity)
        .toString(16)
        .padStart(2, '0')}`
    : color.replace(/\)$/, ` / ${opacity})`);
};

const plottedDatasets = vue.computed<PlotData[]>(() => {
  const range = Y_RANGES[yRange.value];

  return datasets.value.map((data, index) => ({
    ...data,
    title: titlePosition.value === 'none' ? undefined : `Plot <i>#${index + 1}</i>`,
    titlePosition:
      titlePosition.value === 'none'
        ? undefined
        : titlePosition.value === 'mixed'
          ? MIXED_TITLE_POSITIONS[index % MIXED_TITLE_POSITIONS.length]
          : titlePosition.value,
    xAxis: { ...data.xAxis, ...instanceAxesSettings(index).x },
    yAxis: { ...data.yAxis, range, ...instanceAxesSettings(index).y },
    traces: data.traces.map((trace, traceIndex) => ({
      ...trace,
      line: {
        ...trace.line,
        type:
          lineType.value === 'mixed'
            ? (MIXED_LINE_TYPES[traceIndex % MIXED_LINE_TYPES.length] ?? 'solid')
            : lineType.value,
        color: trace.line?.color && transparentColor(trace.line.color, lineOpacity.value),
        thickness: lineThickness.value
      },
      marker:
        markerType.value === 'default'
          ? undefined
          : {
              type:
                markerType.value === 'mixed'
                  ? (MIXED_MARKER_TYPES[traceIndex % MIXED_MARKER_TYPES.length] ?? 'circle')
                  : markerType.value,
              size: markerSize.value,
              fill: markerFill.value === 'line' ? undefined : markerFill.value === 'white' ? '#ffffff' : 'transparent',
              lineThickness: markerLineThickness.value === 'default' ? undefined : markerLineThickness.value
            }
    }))
  }));
});

// Our instances, laid out in a grid that is as square as possible.

const plotRefs: (PlotInstance | null)[] = [];

const setPlotRef = (plot: unknown, index: number): void => {
  plotRefs[index] = plot as PlotInstance | null;
};

const gridStyle = vue.computed(() => {
  // Return the style of our grid, i.e. one column if our instances are stacked or, otherwise, as many columns as needed
  // for our grid to be as square as possible, and as many rows as needed for all of our instances. If our instances are
  // stacked in a scrollable column, then our rows have a fixed height (rather than share the height of our grid), so
  // that, with enough instances, some of them are scrolled out of view (e.g. to check that hovering an instance which X
  // axis is linked to those of the others doesn't show the hover tooltip of those that are not visible).

  const nbOfColumns = layout.value === 'grid' ? Math.ceil(Math.sqrt(datasets.value.length)) : 1;
  const nbOfRows = Math.ceil(datasets.value.length / Math.max(1, nbOfColumns));
  const rowHeight = layout.value === 'scrollable' ? 'var(--demo-scrollable-row-height)' : 'minmax(0, 1fr)';

  const scale = benchmarkResizeScale.value;

  return {
    gridTemplateColumns: `repeat(${nbOfColumns}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${nbOfRows}, ${rowHeight})`,
    width: scale !== 1 ? `${100 * scale}%` : undefined,
    height: scale !== 1 ? `${100 * scale}%` : undefined
  };
});

// The alignment group of our instances (if their X and/or Y axes are to line up), so that their plotting areas have the
// same left and right edges (e.g. when they are stacked) and/or the same top and bottom edges (e.g. when they are side
// by side).
// Note: we use a symbol rather than a string, so that no other part of the page could end up in our group.

const ALIGN_GROUP = Symbol('demo');

// The synchronisation group of our instances (if their X and/or Y axes are to be synchronised), so that zooming,
// panning, or resetting the zoom of an axis of one of them does the same to the others.

const SYNC_GROUP = Symbol('demo');

// Customise the context menu of our instances, so that the user can choose whether their X and/or Y axes are
// synchronised from there too, in the submenu of each axis, separated from its other items and just before the item
// that only makes sense when it is, if any (i.e. the syncHoverTooltip item of a synchronised X axis). That item is
// disabled when there is only one instance, since there is then no other instance to synchronise with.

const contextMenuItems = (items: ContextMenuItem[]): ContextMenuItem[] => {
  const linkedAxes = { xAxis: linkedXAxes, yAxis: linkedYAxes };

  for (const [id, linked] of Object.entries(linkedAxes)) {
    const axisItem = items.find((item: ContextMenuItem): item is ContextMenuAction => 'id' in item && item.id === id);
    const axisItems = axisItem?.items;

    if (!axisItems) {
      continue;
    }

    const linkedItem: ContextMenuAction = {
      label: 'Linked',
      checked: linked.value,
      disabled: nbOfInstances.value < 2,
      command: () => {
        // Note: our items don't get updated while a custom context menu (see onContextMenu()) is shown, so this item
        //       may still be chosen after our number of instances has dropped to one, hence we check it again.

        if (nbOfInstances.value < 2) {
          return;
        }

        linked.value = !linked.value;
      }
    };
    const syncHoverTooltipIndex = axisItems.findIndex((item: ContextMenuItem) => {
      return 'id' in item && item.id === 'syncHoverTooltip';
    });

    if (syncHoverTooltipIndex === -1) {
      axisItems.push(
        {
          separator: true
        },
        linkedItem
      );
    } else {
      axisItems.splice(syncHoverTooltipIndex, 0, linkedItem);
    }
  }

  return items;
};

// Our frame rate, and the number of points that our instances actually draw compared to their number of points (i.e.
// without level of detail), which we update twice a second (rather than reactively, which would be costly with many
// instances).

const FPS_UPDATE_INTERVAL = 500;

const fps = vue.ref<number>(0);
const plottedPoints = vue.ref<string>('');
const drawnPoints = vue.ref<string>('');
const lodMemoryStatus = vue.ref<string>(''); // Memory used by the levels of detail of our instances.
const logMemoryStatus = vue.ref<string>(''); // Memory used by the logarithm of the values of our instances.
const xRangeStatus = vue.ref<string>(''); // X range of our first instance.
const yRangeStatus = vue.ref<string>(''); // Y range of our first instance.
let firstInstanceRanges: PlotRanges | undefined; // Latest ranges of our first instance (see onRangesUpdated()).
let fpsFrameId = 0;

const formatRange = (range: [number, number], zoomed: boolean): string => {
  // Return the given range, with its ends rounded to 4 significant digits, and whether it is zoomed.

  return `${Number(range[0].toPrecision(4))} to ${Number(range[1].toPrecision(4))}${zoomed ? ' (zoomed)' : ''}`;
};

const onRangesUpdated = (ranges: PlotRanges, index: number): void => {
  // Keep track of the ranges of our first instance, which we show in our status (see updateDrawingStatus()).

  if (index === 0) {
    firstInstanceRanges = ranges;
  }
};

const updateDrawingStatus = (): void => {
  let nbOfPoints = 0;
  let nbOfDrawnPoints = 0;
  const memoryUsage: PlotMemoryUsage = { levelOfDetail: 0, logValues: 0 };

  for (const plot of plotRefs.slice(0, datasets.value.length)) {
    if (plot) {
      const pointCounts = plot.pointCounts();
      const plotMemoryUsage = plot.memoryUsage();

      memoryUsage.levelOfDetail += plotMemoryUsage.levelOfDetail;
      memoryUsage.logValues += plotMemoryUsage.logValues;

      nbOfPoints += pointCounts.nbOfPoints;
      nbOfDrawnPoints += pointCounts.nbOfDrawnPoints;
    }
  }

  if (liveFrameId) {
    liveStatus.value = `${formatNumber(Math.max(0, liveNbOfPoints))} of ${formatNumber(liveTotalNbOfPoints)} per trace`;
  }

  plottedPoints.value = formatNumber(nbOfPoints);
  lodMemoryStatus.value = formatBytes(memoryUsage.levelOfDetail);
  logMemoryStatus.value = formatBytes(memoryUsage.logValues);
  xRangeStatus.value = firstInstanceRanges ? formatRange(firstInstanceRanges.x, firstInstanceRanges.zoomed.x) : '';
  yRangeStatus.value = firstInstanceRanges ? formatRange(firstInstanceRanges.y, firstInstanceRanges.zoomed.y) : '';
  drawnPoints.value = `${formatNumber(nbOfDrawnPoints)}${nbOfPoints ? ` (${percentage(nbOfDrawnPoints / nbOfPoints)})` : ''}`;
};

vue.onMounted(() => {
  let nbOfFrames = 0;
  let startTime = performance.now();

  const onFrame = (time: number): void => {
    ++nbOfFrames;

    if (time - startTime >= FPS_UPDATE_INTERVAL) {
      fps.value = Math.round((1000 * nbOfFrames) / (time - startTime));
      nbOfFrames = 0;
      startTime = time;

      updateDrawingStatus();
    }

    fpsFrameId = requestAnimationFrame(onFrame);
  };

  fpsFrameId = requestAnimationFrame(onFrame);
});

vue.onBeforeUnmount(() => {
  darkModeQuery.removeEventListener('change', onDarkModeChange);
  cancelAnimationFrame(fpsFrameId);

  // Note: we stop our benchmark first since it may show our data live again (see stopBenchmark()).

  stopBenchmark();
  stopLive();
});

// Benchmark, i.e. we redraw all of our instances every frame for a few seconds, and then report our frame rate and how
// long it takes our instances to redraw themselves. We do this for different interactions, one after the other:
//  - zoom: we zoom our instances in (up to BENCHMARK_MAX_ZOOM times, along both axes) and then out again, over and
//    over, so that they get redrawn both when most and when few of their points are visible;
//  - pan: we zoom our instances in along their X axis only (BENCHMARK_PAN_ZOOMS times, so that their Y axis keeps its
//    full range and they don't end up showing an empty area), and we then pan them along their X axis, towards one end
//    of their data and then towards the other, over and over. Without any zoom, all of our points are visible, so we
//    pan our instances by up to half of their X range either way (i.e. so that up to half of their plotting area ends
//    up being empty);
//  - live: we plot our data as if it was being generated (see Live updating above), from no points to all of them in
//    BENCHMARK_LIVE_FRAMES frames, over and over, with a fixed X range (like a simulation that is plotted for its whole
//    duration). This means that every frame, our instances get a few more points (i.e. a continuation of their previous
//    ones, see traceValues.ts), which they need to process and draw; and
//  - resize: we shrink our instances (i.e. our grid of instances) to BENCHMARK_MIN_RESIZE_SCALE of their width and
//    height, and then grow them back, in BENCHMARK_RESIZE_FRAMES frames, over and over (like when resizing a window).
//    This means that every frame, our instances get laid out and drawn again.
// Note #1: our frame rate is normally capped by the refresh rate of the display (e.g. 60 FPS), in which case the time
//          it takes our instances to redraw themselves is what tells us how much headroom we have (our benchmark
//          script, however, may run our benchmark in a browser whose frame rate is not capped, see
//          scripts/benchmark.ts).
// Note #2: our instances redraw themselves in their requestAnimationFrame() callbacks, which they request when they get
//          zoomed, panned, or updated (or when they get resized, once the browser has laid out our frame). So, every
//          frame, we zoom, pan, or update them from a requestAnimationFrame() callback (onFrameEnd()) that we request
//          after that (so that it gets called after theirs in the next frame) and that is preceded by another one
//          (onFrameStart()) that we request before that (so that it gets called before theirs in the next frame). The
//          redraw time of our instances is then the time between the start of onFrameStart() and the end of the frame,
//          i.e. once the browser has rendered it, which is when the message that onFrameEnd() posts gets handled. This
//          includes everything that happens during the frame: our instances redrawing themselves, processing their new
//          data (which they do once onFrameEnd() has returned), and the browser rendering the frame.
// Note #3: we zoom our instances by sending wheel events to them (i.e. to the element of uPlot that handles them, or to
//          their X axis dragger to only zoom along their X axis), we pan them by sending them arrow key presses (i.e.
//          to their plotting area), and we reset their zoom between interactions by sending them a "0" key press.
// Note #4: an arrow key press pans an axis by 10% of its length (see KEYBOARD_PAN_FRACTION in PlotWidget.vue), so with
//          a zoom of Z, our instances get from the middle of their data to one of its ends in 5 * (Z - 1) frames, and
//          from one end to the other in 10 * (Z - 1) frames. Without any zoom, they get panned by half of their X range
//          in 5 frames.

const BENCHMARK_DURATION = 5000; // Duration (in milliseconds) of each of our interactions.
const BENCHMARK_MAX_ZOOM = 100; // Maximum zoom of our zoom interaction.
const BENCHMARK_WHEEL_DELTA = 20; // Biggest wheel delta that our plot accounts for, i.e. a zoom factor of e^0.1.
const BENCHMARK_RESET_DELAY = 500; // Delay (in milliseconds) for our zoom to be reset (since it is animated).
const BENCHMARK_LIVE_FRAMES = 300; // Number of frames in which we plot all of our data live.
const BENCHMARK_MIN_RESIZE_SCALE = 0.6; // Smallest scale of our grid of instances, when we resize them.
const BENCHMARK_RESIZE_FRAMES = 120; // Number of frames in which we shrink our instances and grow them back.

const zoomSteps = (zoom: number): number => {
  // Return the number of wheel events that are needed to zoom in by the given zoom.

  return Math.round((200 / BENCHMARK_WHEEL_DELTA) * Math.log(zoom));
};

const benchmarking = vue.ref<boolean>(false); // Whether we are running our benchmark.
const benchmarkInteraction = vue.ref<string>(''); // Name of the interaction that we are running, if any.
const benchmarkResizeScale = vue.ref<number>(1); // Scale of our grid of instances (see our resize interaction).
const benchmarkResults = vue.shallowRef<Record<string, BenchmarkResult>>({}); // Results of our interactions, by name.
let benchmarkRun = 0; // Number of the current run of our benchmark, so that a stopped run can tell that it was stopped.
let benchmarkFrameStartId = 0; // Id of our next onFrameStart() callback.
let benchmarkFrameEndId = 0; // Id of our next onFrameEnd() callback.
let benchmarkWaitStopper: (() => void) | undefined; // Stops what our benchmark is waiting for, if anything.
let benchmarkReplacedData = false; // Whether our benchmark replaced our data (see our live interaction).

const stopBenchmark = (): void => {
  // Stop our benchmark, if it is running, and show our data as it was if our benchmark replaced it (see our live
  // interaction), whatever stops our benchmark (e.g. the user, a new run of our benchmark, or our unmounting).
  // Note: we stop what our benchmark is waiting for (e.g. an interaction or a delay), so that it can tell that it got
  //       stopped and return (rather than wait forever, since we cancel the animation frames that it is waiting for).

  cancelAnimationFrame(benchmarkFrameStartId);
  cancelAnimationFrame(benchmarkFrameEndId);

  ++benchmarkRun;

  benchmarkFrameStartId = 0;
  benchmarkFrameEndId = 0;
  benchmarking.value = false;
  benchmarkInteraction.value = '';
  benchmarkResizeScale.value = 1;

  benchmarkWaitStopper?.();

  benchmarkWaitStopper = undefined;

  if (benchmarkReplacedData) {
    benchmarkReplacedData = false;

    showDataAgain();
  }
};

const showDataAgain = (): void => {
  // Show our data as it was before our benchmark replaced it (see our live interaction), i.e. all at once or live.

  if (live.value) {
    startLive();
  } else {
    datasets.value = generatedDatasets;
    liveRunning.value = false;
  }
};

const cancelBenchmark = (): void => {
  // Stop our benchmark at the user's request, and leave our instances as they were before it got run, i.e. not zoomed
  // in and showing our data as it was (while the results of the interactions that were run are kept).

  stopBenchmark();
  sendKeyPress('0');
};

const percentile = (values: number[], fraction: number): number => {
  // Return the given percentile (as a fraction) of the given values.

  const sortedValues = [...values].sort((value1, value2) => value1 - value2);

  return sortedValues[Math.min(sortedValues.length - 1, Math.floor(fraction * sortedValues.length))] ?? 0;
};

const benchmarkPlotAreas = (): HTMLElement[] => {
  return [...document.querySelectorAll<HTMLElement>('.demo-plot .plot-area')];
};

const sendWheelEvent = (element: HTMLElement, zoomIn: boolean): void => {
  // Send a wheel event to the middle of the given element, to zoom in or out.

  const rect = element.getBoundingClientRect();

  element.dispatchEvent(
    new WheelEvent('wheel', {
      deltaY: zoomIn ? -BENCHMARK_WHEEL_DELTA : BENCHMARK_WHEEL_DELTA,
      clientX: rect.x + 0.5 * rect.width,
      clientY: rect.y + 0.5 * rect.height,
      bubbles: true,
      cancelable: true
    })
  );
};

const sendKeyPress = (key: string): void => {
  // Send the given key press to all of our instances.

  for (const plotArea of benchmarkPlotAreas()) {
    plotArea.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  }
};

const setBenchmarkWaitStopper = (stopper: () => void): (() => void) => {
  // Make the given stopper the one that stops what our benchmark is waiting for (see stopBenchmark()), and return a
  // function to call once our benchmark is done waiting, which forgets about our stopper, unless it has been replaced
  // since (e.g. by another wait), so that stopBenchmark() doesn't call a stopper that has nothing to stop anymore.

  benchmarkWaitStopper = stopper;

  return (): void => {
    if (benchmarkWaitStopper === stopper) {
      benchmarkWaitStopper = undefined;
    }
  };
};

const runInteraction = (interact: (frame: number) => void): Promise<BenchmarkResult | undefined> => {
  // Run the given interaction every frame for BENCHMARK_DURATION, and return our frame rate and the redraw time of our
  // instances (see Note #2 above), or nothing if our benchmark got stopped.

  const run = benchmarkRun;

  return new Promise((resolve) => {
    const redrawDurations: number[] = [];
    const frameEndChannel = new MessageChannel();
    let startTime = -1;
    let frameStartTime = 0;
    let nbOfFrames = 0;
    let frame = 0;

    frameEndChannel.port1.onmessage = (): void => {
      // Keep track of how long our frame took (but not for our first frame, since our instances haven't had anything to
      // redraw yet).

      if (nbOfFrames > 1) {
        redrawDurations.push(performance.now() - frameStartTime);
      }
    };

    const onFrameStart = (time: number): void => {
      // Start a new frame, unless we are done.

      if (run !== benchmarkRun) {
        frameEndChannel.port1.close();
        doneWaiting();
        resolve(undefined);

        return;
      }

      if (startTime < 0) {
        startTime = time;
      } else if (time - startTime >= BENCHMARK_DURATION) {
        cancelAnimationFrame(benchmarkFrameEndId);
        frameEndChannel.port1.close();
        doneWaiting();

        const averageRedrawDuration =
          redrawDurations.reduce((sum, value) => sum + value, 0) / Math.max(1, redrawDurations.length);

        resolve({
          fps: (1000 * nbOfFrames) / (time - startTime),
          redraw: averageRedrawDuration,
          redraw95: percentile(redrawDurations, 0.95)
        });

        return;
      }

      ++nbOfFrames;

      frameStartTime = performance.now();
      benchmarkFrameStartId = requestAnimationFrame(onFrameStart);
    };

    const doneWaiting = setBenchmarkWaitStopper((): void => {
      frameEndChannel.port1.close();
      resolve(undefined);
    });

    const onFrameEnd = (): void => {
      // Interact with our instances, and get to know when our frame has been rendered.

      interact(frame++);

      frameEndChannel.port2.postMessage(null);

      benchmarkFrameEndId = requestAnimationFrame(onFrameEnd);
    };

    benchmarkFrameStartId = requestAnimationFrame(onFrameStart);
    benchmarkFrameEndId = requestAnimationFrame(onFrameEnd);
  });
};

const nextFrame = (): Promise<void> => {
  // Wait for our next frame, unless our benchmark gets stopped (see stopBenchmark()).

  return new Promise((resolve) => {
    const doneWaiting = setBenchmarkWaitStopper(resolve);

    benchmarkFrameStartId = requestAnimationFrame(() => {
      doneWaiting();
      resolve();
    });
  });
};

const delay = (duration: number): Promise<void> => {
  // Wait for the given duration, unless our benchmark gets stopped (see stopBenchmark()).

  return new Promise((resolve) => {
    const timeoutId = setTimeout(() => {
      doneWaiting();
      resolve();
    }, duration);
    const doneWaiting = setBenchmarkWaitStopper((): void => {
      clearTimeout(timeoutId);
      resolve();
    });
  });
};

const runBenchmark = async (): Promise<void> => {
  // Run our benchmark (see above), making sure that its results can be seen.

  stopBenchmark();
  setSectionCollapsed('benchmark', false);

  const run = benchmarkRun;
  const isStopped = (): boolean => run !== benchmarkRun;
  const record = (name: string, result: BenchmarkResult | undefined): boolean => {
    // Record the result of the given interaction, reset the zoom of our instances, and return whether we can carry on,
    // i.e. unless we got stopped (in which case our instances must be left alone, see cancelBenchmark()).

    if (isStopped()) {
      return false;
    }

    sendKeyPress('0');

    benchmarkInteraction.value = '';

    if (!result) {
      return false;
    }

    benchmarkResults.value = { ...benchmarkResults.value, [name]: result };

    return true;
  };

  benchmarking.value = true;
  benchmarkResults.value = {};

  // Zoom our instances in and out, along both axes.

  benchmarkInteraction.value = 'zoom';

  const maxZoomSteps = zoomSteps(BENCHMARK_MAX_ZOOM);
  const overs = [...document.querySelectorAll<HTMLElement>('.demo-plot .u-over')];

  if (
    !record(
      'zoom',
      await runInteraction((frame) => {
        const zoomIn = Math.floor(frame / maxZoomSteps) % 2 === 0;

        for (const over of overs) {
          sendWheelEvent(over, zoomIn);
        }
      })
    )
  ) {
    return;
  }

  // Pan our instances, at different zooms.

  for (const zoom of BENCHMARK_PAN_ZOOMS) {
    benchmarkInteraction.value = `pan${zoom}`;

    await delay(BENCHMARK_RESET_DELAY);

    if (isStopped()) {
      return;
    }

    // Zoom our instances in along their X axis only (i.e. using their X axis dragger), and wait for them to be done
    // animating.

    const xAxisDraggers = [...document.querySelectorAll<HTMLElement>('.demo-plot .dragger')].filter(
      (dragger) => dragger.style.cursor === 'ew-resize'
    );

    for (let i = zoomSteps(zoom); i > 0; --i) {
      for (const xAxisDragger of xAxisDraggers) {
        sendWheelEvent(xAxisDragger, true);
      }

      await nextFrame();

      if (isStopped()) {
        return;
      }
    }

    await delay(BENCHMARK_RESET_DELAY);

    if (isStopped()) {
      return;
    }

    // Pan our instances from the middle of their data to one of its ends, then to the other, and so on (see Note #4
    // above).

    const halfSweep = Math.max(5 * (zoom - 1), 5);

    if (
      !record(
        `pan${zoom}`,
        await runInteraction((frame) => {
          const sweep = Math.floor((frame + halfSweep) / (2 * halfSweep));

          sendKeyPress(sweep % 2 === 0 ? 'ArrowRight' : 'ArrowLeft');
        })
      )
    ) {
      return;
    }
  }

  // Plot our data live, with a fixed X range, stopping our own live updating, if any, while we do so, and then showing
  // our data as it was before (i.e. all at once or live).
  // Note: when showing all of our data again, we don't measure our time to first draw (i.e. we don't use showData()),
  //       since our instances already exist and only get the rest of their data (i.e. a continuation of their data, see
  //       traceValues.ts), i.e. our time to first draw would otherwise be much shorter than it really is.

  benchmarkInteraction.value = 'live';

  await delay(BENCHMARK_RESET_DELAY);

  if (isStopped()) {
    return;
  }

  stopLive();

  benchmarkReplacedData = true;

  const totalNbOfPoints = nbOfPoints.value;
  const nbOfPointsPerFrame = Math.max(1, Math.ceil(totalNbOfPoints / BENCHMARK_LIVE_FRAMES));
  const xAxisRanges = generatedDatasets.map((data) => xAxisRange(data));
  const liveResult = await runInteraction((frame) => {
    const newNbOfPoints = Math.min(totalNbOfPoints, (frame % (BENCHMARK_LIVE_FRAMES + 1)) * nbOfPointsPerFrame);

    datasets.value = liveDatasets(newNbOfPoints, xAxisRanges);
    liveRunning.value = newNbOfPoints < totalNbOfPoints;
  });

  if (!isStopped()) {
    benchmarkReplacedData = false;

    showDataAgain();
  }

  if (!record('live', liveResult)) {
    return;
  }

  // Resize our instances, i.e. shrink them and grow them back, over and over, and then make them their normal size
  // again.

  benchmarkInteraction.value = 'resize';

  await delay(BENCHMARK_RESET_DELAY);

  if (isStopped()) {
    return;
  }

  const HALF_RESIZE = 0.5 * BENCHMARK_RESIZE_FRAMES;

  const resizeResult = await runInteraction((frame) => {
    const progress = 1 - Math.abs(((frame % BENCHMARK_RESIZE_FRAMES) - HALF_RESIZE) / HALF_RESIZE);

    benchmarkResizeScale.value = 1 - (1 - BENCHMARK_MIN_RESIZE_SCALE) * progress;
  });

  benchmarkResizeScale.value = 1;

  if (!record('resize', resizeResult)) {
    return;
  }

  benchmarking.value = false;
};

// Our benchmark API, i.e. what our benchmark script (see scripts/benchmark.ts) uses to run our benchmark for a given
// scenario, i.e. to set up our demo, wait for our data to be generated and drawn, run our benchmark, and report its
// results.
// Note: if our data doesn't need to be generated again (e.g. if we are run for the same scenario again), then we show
//       it again (i.e. we recreate our instances), so that our time to first draw is for the given scenario too.

const nextFrameUntil = (condition: () => boolean): Promise<void> => {
  return new Promise((resolve) => {
    const check = (): void => {
      if (condition()) {
        resolve();
      } else {
        requestAnimationFrame(check);
      }
    };

    check();
  });
};

const demoBenchmark: DemoBenchmark = {
  run: async (scenario: BenchmarkScenario): Promise<BenchmarkReport> => {
    if (!(scenario.kind in DATA_KINDS)) {
      throw new Error(`Unknown kind of data: ${scenario.kind}.`);
    }

    if (scenario.lineType !== undefined && !(scenario.lineType in LINE_TYPES)) {
      throw new Error(`Unknown type of line: ${scenario.lineType}.`);
    }

    if (tooManyPoints(scenario.instances, scenario.traces, scenario.points)) {
      throw new Error(`Too many points (more than ${formatNumber(MAX_TOTAL_NB_OF_POINTS)}).`);
    }

    stopBenchmark();

    live.value = false;
    lineType.value = scenario.lineType ?? 'mixed';
    kind.value = scenario.kind;
    nbOfTraces.value = scenario.traces;
    nbOfPoints.value = scenario.points;
    nbOfInstances.value = scenario.instances;

    await vue.nextTick();

    if (firstDrawStatus.value) {
      datasets.value = [];

      await nextPaint();

      showData();
    }

    await nextFrameUntil(() => firstDrawStatus.value !== '');
    await delay(BENCHMARK_RESET_DELAY);
    await runBenchmark();

    if (BENCHMARK_INTERACTIONS.some(([name]) => !benchmarkResults.value[name])) {
      throw new Error('The benchmark got stopped.');
    }

    updateDrawingStatus();

    return { results: benchmarkResults.value, firstDraw: firstDrawTime };
  }
};

vue.onMounted(() => {
  (window as unknown as { demoBenchmark?: DemoBenchmark }).demoBenchmark = demoBenchmark;
});

vue.onBeforeUnmount(() => {
  delete (window as unknown as { demoBenchmark?: DemoBenchmark }).demoBenchmark;
});

// CSV export progress.

const csvExportStatus = vue.ref<string>('');

const onCsvExport = (event: PlotCsvExportEvent): void => {
  if (event.type === 'started') {
    csvExportStatus.value = 'Exporting...';
  } else if (event.type === 'progress') {
    csvExportStatus.value = `Exporting... ${event.percent}%`;
  } else {
    csvExportStatus.value = event.success ? 'Exported' : 'Failed';

    setTimeout(() => {
      csvExportStatus.value = '';
    }, 2000);
  }
};

// Our status, i.e. what we show at the top of our sidebar.

const benchmarkRows = vue.computed(() => {
  // The results of our benchmark (see above), i.e. for each of our interactions, whether it is running or our frame
  // rate and redraw time (on average and for 95% of our frames).

  return BENCHMARK_INTERACTIONS.map(([name, label]) => {
    const result = benchmarkResults.value[name];

    return {
      label,
      running: !result && benchmarkInteraction.value === name,
      values: result
        ? [`${Math.round(result.fps)}`, `${result.redraw.toFixed(1)} ms`, `${result.redraw95.toFixed(1)} ms`]
        : ['', '', '']
    };
  });
});

const statusMounted = vue.ref<boolean>(false); // Whether our status is mounted (so it isn't highlighted then).

vue.onMounted(() => {
  void vue.nextTick().then(() => {
    statusMounted.value = true;
  });
});

const statusRows = vue.computed(() => [
  { term: 'Frame rate', value: `${fps.value} FPS` },
  { term: 'Points', value: plottedPoints.value },
  { term: 'Drawn points', value: drawnPoints.value },
  { term: 'Data', value: dataStatus.value },
  { term: 'First draw', value: firstDrawStatus.value },
  { term: 'Data memory', value: dataMemoryStatus.value },
  { term: 'LOD memory', value: lodMemoryStatus.value },
  { term: 'Log memory', value: logMemoryStatus.value },
  { term: 'Live', value: liveStatus.value },
  { term: 'X axis', value: xRangeStatus.value },
  { term: 'Y axis', value: yRangeStatus.value },
  { term: 'CSV export', value: csvExportStatus.value }
]);

const statusValueClass = (value: string, highlightChange = true): Record<string, boolean> => {
  // Return the classes of the given value of our status or of our benchmark results, i.e. whether it gets highlighted
  // once it has changed and while it is in progress (see our template).

  return {
    'demo-status-changed': statusMounted.value && highlightChange,
    'demo-status-in-progress': value.includes('...')
  };
};

// Our sections, which are all expanded by default and each of which can be collapsed, with the ones that are collapsed
// being remembered (in our local storage, if we can use it), so that they stay collapsed when our page gets reloaded.
// Note: our benchmark section gets expanded when our benchmark gets run, so that its results can be seen (see
//       runBenchmark()).

const COLLAPSED_SECTIONS_KEY = 'opencor-plot-demo-collapsed-sections';

const storedCollapsedSections = (): Set<string> => {
  try {
    const sections: unknown = JSON.parse(localStorage.getItem(COLLAPSED_SECTIONS_KEY) ?? 'null');

    if (Array.isArray(sections) && sections.every((section) => typeof section === 'string')) {
      return new Set(sections);
    }
  } catch {
    // Our local storage can't be used or has an invalid value, so none of our sections are collapsed.
  }

  return new Set();
};

const collapsedSections = vue.ref<Set<string>>(storedCollapsedSections());

const setSectionCollapsed = (name: string, collapsed: boolean): void => {
  if (collapsedSections.value.has(name) === collapsed) {
    return;
  }

  const sections = new Set(collapsedSections.value);

  if (collapsed) {
    sections.add(name);
  } else {
    sections.delete(name);
  }

  collapsedSections.value = sections;

  try {
    localStorage.setItem(COLLAPSED_SECTIONS_KEY, JSON.stringify([...sections]));
  } catch {
    // Our local storage can't be used, so our collapsed sections won't be remembered.
  }
};

const sectionBindings = (name: string): { open: boolean; onToggle: (event: Event) => void } => {
  // Return the bindings of the given section, i.e. whether it is expanded and a handler that keeps track of whether it
  // gets collapsed or expanded.

  return {
    open: !collapsedSections.value.has(name),
    onToggle: (event: Event) => {
      setSectionCollapsed(name, !(event.target as HTMLDetailsElement).open);
    }
  };
};

// Custom context menu, which lists our items (including those of submenus) as buttons.

interface CustomMenuItem {
  label: string;
  header?: boolean;
  separator?: boolean;
  disabled?: boolean;
  command?: () => void;
}

const customMenuRef = vue.useTemplateRef<HTMLElement>('customMenuRef');
const customMenu = vue.ref<{ x: number; y: number; items: CustomMenuItem[]; instance: number } | null>(null);

const headerLabel = (header: string): string => {
  // Return the text of the given header, with its line breaks replaced with spaces, so that its lines don't run
  // together.

  const body = new DOMParser().parseFromString(header, 'text/html').body;

  for (const lineBreak of body.querySelectorAll('br')) {
    lineBreak.replaceWith(' ');
  }

  return body.textContent ?? '';
};

const flattenedItems = (items: ContextMenuItem[], prefix: string = '', disabled: boolean = false): CustomMenuItem[] => {
  // Note #1: the items of the submenu of a disabled action are also disabled, since that submenu can't be opened.
  // Note #2: a separator is flagged as such rather than being an item without a command, since an action may have no
  //          command (e.g. a disabled action that is only there to give some information).

  return items.flatMap((item: ContextMenuItem): CustomMenuItem[] => {
    if ('separator' in item) {
      return [{ label: '', separator: true }];
    }

    if ('header' in item) {
      return [{ label: headerLabel(item.header), header: true }];
    }

    const label = `${prefix}${item.label}${item.checked ? ' ✓' : ''}`;

    const itemDisabled = disabled || !!item.disabled;

    return item.items
      ? flattenedItems(item.items, `${label} › `, itemDisabled)
      : [{ label, disabled: itemDisabled, command: item.command }];
  });
};

const onContextMenu = async (event: PlotContextMenuEvent, instance: number): Promise<void> => {
  customMenu.value = { x: event.clientX, y: event.clientY, items: flattenedItems(event.items), instance };

  window.addEventListener('blur', hideCustomMenu);
  window.addEventListener('pointerdown', onWindowPointerDown, true);

  await vue.nextTick();

  customMenuRef.value?.focus();
};

const hideCustomMenu = (): void => {
  if (!customMenu.value) {
    return;
  }

  const instance = customMenu.value.instance;

  customMenu.value = null;

  window.removeEventListener('blur', hideCustomMenu);
  window.removeEventListener('pointerdown', onWindowPointerDown, true);

  plotRefs[instance]?.contextMenuHidden();
};

const onCustomMenuItemClick = (item: CustomMenuItem): void => {
  // Note: a disabled item is flagged using aria-disabled rather than the disabled attribute, so that it can still be
  //       focused and gets announced (as disabled) by assistive technologies, like in our context menu. This means that
  //       we must ignore it ourselves and keep our custom context menu open (again, like in our context menu).

  if (item.disabled) {
    return;
  }

  hideCustomMenu();

  item.command?.();
};

const onWindowPointerDown = (event: PointerEvent): void => {
  if (!(event.target instanceof Node) || !customMenuRef.value?.contains(event.target)) {
    hideCustomMenu();
  }
};
</script>

<style scoped>
  /**
   * Our plots on the left and our sidebar (i.e. our options and status) on the right, or our sidebar below our plots if
   * our window is narrow.
   */

  .demo {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 20rem;
    height: 100%;
  }

  .demo-main {
    display: grid;
    gap: 0.5rem;
    min-height: 0;
    padding: 1rem;
  }

  /**
   * Our plots stacked in a scrollable column, each of them being as tall as a third of our window (but no less than
   * 12rem), so that only a few of them are visible at once (see gridStyle).
   */

  .demo-main-scrollable {
    --demo-scrollable-row-height: max(12rem, 33vh);

    overflow-y: auto;
  }

  .demo-plot {
    min-width: 0;
    min-height: 0;
    border: 1px solid var(--demo-border);
  }

  .demo-sidebar {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    overflow-y: auto;
    padding: 1rem;
    border-left: 1px solid var(--demo-border);
    font-size: 0.875rem;
  }

  @media (width <= 800px) {
    .demo {
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(20rem, 1fr) auto;
      height: auto;
      min-height: 100%;
    }

    .demo-sidebar {
      border-top: 1px solid var(--demo-border);
      border-left: none;
    }
  }

  .demo-sidebar h1 {
    margin: 0;
    font-size: 1.25rem;
  }

  /**
   * A section, i.e. a heading that can be clicked to collapse or expand its contents, with a chevron that points right
   * when it is collapsed and down when it is expanded.
   * Note: our contents are spaced using margins rather than a flex layout, since not all browsers support a flex layout
   *       for a details element.
   */

  .demo-section > summary {
    display: flex;
    gap: 0.375rem;
    align-items: center;
    padding-bottom: 0.25rem;
    border-bottom: 1px solid var(--demo-border);
    list-style: none;
    cursor: pointer;
    user-select: none;
  }

  .demo-section > summary::-webkit-details-marker {
    display: none;
  }

  .demo-section > summary::before {
    width: 0.375rem;
    height: 0.375rem;
    border-right: 1.5px solid currentcolor;
    border-bottom: 1.5px solid currentcolor;
    opacity: 0.7;
    content: '';
    transform: rotate(-45deg);
    transition: transform 0.15s;
  }

  .demo-section[open] > summary {
    margin-bottom: 0.5rem;
  }

  .demo-section[open] > summary::before {
    transform: translateY(-0.125rem) rotate(45deg);
  }

  .demo-section > summary:focus-visible {
    outline: 2px solid currentcolor;
    outline-offset: 2px;
  }

  .demo-section > :not(summary) + * {
    margin-top: 0.5rem;
  }

  .demo-sidebar h2 {
    margin: 0;
    font-size: 0.75rem;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    opacity: 0.7;
  }

  /**
   * A field, i.e. a label on the left and its control on the right, and a checkbox with its label.
   */

  .demo-field {
    display: grid;
    grid-template-columns: 8.5rem minmax(0, 1fr);
    gap: 0.5rem;
    align-items: center;
  }

  .demo-check {
    display: flex;
    gap: 0.5rem;
    align-items: center;
  }

  .demo-sidebar select,
  .demo-sidebar button {
    padding: 0.125rem 0.25rem;
    font: inherit;
  }

  .demo-sidebar button {
    display: block;
    width: 100%;
  }

  /**
   * Our axis settings, i.e. a setting on the left and a checkbox for each axis on the right.
   */

  .demo-axes {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 1.5rem 1.5rem;
    gap: 0.375rem 0.5rem;
    align-items: center;
  }

  .demo-axes input {
    justify-self: center;
    margin: 0;
  }

  .demo-axes-header {
    text-align: center;
    opacity: 0.7;
  }

  /**
   * Our status, i.e. a term on the left and its value on the right.
   */

  .demo-status {
    display: grid;
    grid-template-columns: 8.5rem minmax(0, 1fr);
    gap: 0.375rem 0.5rem;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .demo-status dt {
    opacity: 0.8;
  }

  .demo-status dd {
    min-width: 0;
    margin: 0;
  }

  .demo-status-value {
    display: block;
    overflow: hidden;
    margin: 0 -0.25rem;
    padding: 0 0.25rem;
    border-radius: 0.25rem;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  /**
   * Our benchmark results, i.e. a table with a row for each interaction and a column for each result, which are lined
   * up across rows using a subgrid.
   * Note: our interaction column is as wide as our longest interaction, while our result columns share the rest of our
   *       width equally (whatever their contents), so that our table doesn't change as our results come in.
   */

  .demo-benchmark {
    display: grid;
    grid-template-columns: max-content repeat(3, minmax(0, 1fr));
    gap: 0.375rem 0.5rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .demo-benchmark-row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
  }

  .demo-benchmark-row > :not(:first-child) {
    text-align: end;
  }

  .demo-benchmark-row > :first-child {
    opacity: 0.8;
  }

  .demo-benchmark-header {
    font-size: 0.75rem;
    opacity: 0.7;
  }

  .demo-benchmark .demo-benchmark-running {
    grid-column: span 3;
  }

  /**
   * Note: a changed value keeps our highlight colour for a moment and then fades to no background, while a value in
   *       progress keeps our highlight colour (see our template).
   */

  .demo-status-changed {
    animation: demo-status-changed 2s ease-out;
  }

  .demo-status-in-progress {
    background-color: var(--demo-highlight);
    animation: none;
  }

  @keyframes demo-status-changed {
    0%,
    25% {
      background-color: var(--demo-highlight);
    }

    100% {
      background-color: transparent;
    }
  }

  .demo-custom-menu {
    position: fixed;
    z-index: 1000;
    margin: 0;
    padding: 0.25rem;
    border: 2px dashed #e15759;
    background-color: var(--demo-background);
    list-style: none;
  }

  .demo-custom-menu button {
    width: 100%;
    padding: 0.25rem 0.5rem;
    border: none;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  /**
   * Note: only the label of a disabled item is greyed out, so that its background and focus ring are as visible as
   *       those of an enabled item, like in our context menu.
   */

  .demo-custom-menu button[aria-disabled='true'] {
    cursor: default;
  }

  .demo-custom-menu button[aria-disabled='true'] span {
    opacity: 0.6;
  }

  .demo-custom-menu button:not([aria-disabled='true']):hover,
  .demo-custom-menu button:focus-visible {
    background-color: var(--demo-border);
  }

  .demo-custom-menu strong {
    display: block;
    padding: 0.25rem 0.5rem;
  }

  .demo-custom-menu hr {
    margin: 0.25rem 0;
    border: none;
    border-top: 1px solid var(--demo-border);
  }
</style>
