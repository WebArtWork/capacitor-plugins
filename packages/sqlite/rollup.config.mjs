export default [
  {
    input: 'dist/esm/index.js',
    output: [
      {
        file: 'dist/plugin.js',
        format: 'iife',
        name: 'capacitorWawjsSqlite',
        globals: {
          '@capacitor/core': 'capacitorExports',
        },
        sourcemap: true,
        inlineDynamicImports: true,
      },
      {
        file: 'dist/plugin.cjs.js',
        format: 'cjs',
        sourcemap: true,
        inlineDynamicImports: true,
      },
    ],
    external: ['@capacitor/core'],
  },
  {
    // The Electron implementation, loaded by @capawesome/capacitor-electron in the main process.
    input: 'electron/build/plugin.js',
    output: {
      file: 'electron/dist/plugin.mjs',
      format: 'es',
      sourcemap: true,
    },
    external: id => id === 'electron' || id.startsWith('node:'),
  },
];
