import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The build is one self-contained dist/index.html that also runs from file://
export default defineConfig({ base: './', plugins: [viteSingleFile()] });
