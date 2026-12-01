import vuePlugin from '@vitejs/plugin-vue';
import * as vite from 'vite';

// Note #1: this configuration is for our demo app, which uses our component from its sources (rather than from our
//          library build, see vite.lib.config.ts), so that changes to our component get hot-reloaded.
// Note #2: our demo app refers to its assets using relative paths, so that it works wherever it is served from (e.g.,
//          https://opencor.github.io/plot/, see .github/workflows/demo.yml).

export default vite.defineConfig({
  base: './',
  root: 'demo',
  plugins: [vuePlugin()]
});
