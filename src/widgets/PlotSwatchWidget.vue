<template>
  <svg class="swatch" :width="lineStyleUtils.LEGEND_SWATCH_WIDTH" :height="lineStyleUtils.LEGEND_SWATCH_HEIGHT" aria-hidden="true" focusable="false">
    <line v-if="line" :x1="line.x1" :x2="line.x2"
      :y1="0.5 * lineStyleUtils.LEGEND_SWATCH_HEIGHT"
      :y2="0.5 * lineStyleUtils.LEGEND_SWATCH_HEIGHT"
      :stroke="lineColor"
      :stroke-width="line.thickness"
      :stroke-dasharray="line.dash.join(' ') || undefined"
      stroke-linecap="round"
    />
    <circle v-if="markers"
      :cx="0.5 * lineStyleUtils.LEGEND_SWATCH_WIDTH"
      :cy="0.5 * lineStyleUtils.LEGEND_SWATCH_HEIGHT"
      :r="lineStyleUtils.LEGEND_MARKER_RADIUS"
      :fill="markerColor"
    />
  </svg>
</template>

<script setup lang="ts">
import * as lineStyleUtils from '../common/lineStyleUtils';

// The swatch of a trace, i.e. its line (see legendLine() in lineStyleUtils.ts), if any, and its markers, if any, which we
// use in our legend and in our hover tooltip, so that a trace looks the same in both.
// Note: our SVG export draws our swatch itself (see PlotWidget.vue), so it must be kept in sync with our template.

defineProps<{
  line: lineStyleUtils.LegendLine | undefined;
  lineColor: string;
  markers: boolean;
  markerColor: string;
}>();
</script>

<style scoped>
  .swatch {
    flex: none;
  }
</style>
