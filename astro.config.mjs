import { defineConfig } from 'astro/config';

// Static output only. The curl/JSON and SSH interfaces are separate programs
// that read the same content through lib/.
export default defineConfig({
  site: 'https://const-nishant.in',
  output: 'static',
  compressHTML: true,
  devToolbar: { enabled: false },
});
