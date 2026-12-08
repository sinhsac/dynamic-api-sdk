import { defineConfig } from 'tsup';

export default defineConfig([
  // 1. ESM + CJS + TypeScript Declarations (.d.ts) for Node.js & Bundlers
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    clean: false,
    sourcemap: true,
    minify: false,
    target: 'es2022',
    outExtension({ format }) {
      return { js: format === 'esm' ? '.mjs' : '.cjs' };
    },
  },
  // 2. Minified Browser IIFE Bundle (window.DynamicApi) for <script> / CDN
  {
    entry: { 'dynamic-api': 'src/index.ts' },
    format: ['iife'],
    globalName: 'DynamicApi',
    dts: false,
    clean: false,
    sourcemap: true,
    minify: true,
    target: 'es2020',
  },
]);
