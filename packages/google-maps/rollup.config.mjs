export default {
  input: 'dist/esm/index.js',
  output: [
    {
      file: 'dist/plugin.js',
      format: 'iife',
      name: 'capacitorWawjsGoogleMaps',
      globals: {
        '@capacitor/core': 'capacitorExports',
        '@googlemaps/js-api-loader': 'googleMapsJsApiLoader',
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
  external: ['@capacitor/core', '@googlemaps/js-api-loader'],
};
