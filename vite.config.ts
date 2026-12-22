// Keep deployment portable and include license text for the bundled packages.
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

export default defineConfig({
  build: { license: { fileName: 'third-party-licenses.md' } },
  plugins: [{
    name: 'include-tensorpass-notice',
    generateBundle() {
      for (const file of ['NOTICE', 'LICENSE']) {
        const source = readFileSync('node_modules/@tensorpass/aiconnect/' + file, 'utf8');
        this.emitFile({ type: 'asset', fileName: 'AI-Connect-' + file + '.txt', source });
      }
    },
  }],
});
