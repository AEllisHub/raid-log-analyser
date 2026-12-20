import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// A new id for every build. The site also serves it as version.txt, so an open or cached copy can tell it is out of date.
const BUILD_ID = String(Date.now());
const versionFile = (): Plugin => ({ name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.txt', source: BUILD_ID }); } });

// Builds everything (code, styles, fonts) into one dist/index.html that opens with a double-click.
export default defineConfig({
  base: './',
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [react(), viteSingleFile(), versionFile()],
  build: { target: 'es2022', cssCodeSplit: false, assetsInlineLimit: 100_000_000, reportCompressedSize: false },
});
