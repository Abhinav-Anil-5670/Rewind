const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  { ignores: ['.expo/**', '.expo-home/**', '.npm-cache/**', 'dist/**', 'coverage/**'] },
  { files: ['tests/**/*.test.js'], languageOptions: { globals: { test: 'readonly', expect: 'readonly' } } },
]);
