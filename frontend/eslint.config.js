// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*'] },
  // The build fills in this name. See scripts/build-service-worker.mjs.
  { files: ['scripts/service-worker.js'], languageOptions: { globals: { __FILES__: 'readonly' } } },
]);
