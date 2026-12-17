// @ts-check
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['public/vendor/**', 'dist/**', 'node_modules/**', '.wrangler/**'] },
  {
    files: ['**/*.js', '**/*.mjs'],
    rules: {
      'no-empty': ['error', { allowEmptyCatch: false }],
      'no-unused-vars': ['error', { args: 'after-used', caughtErrors: 'none' }],
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-unsafe-finally': 'error',
      'no-constant-condition': 'error',
      'no-undef': js.configs.recommended.rules['no-undef'],
    },
  },
  {
    files: ['src/client/**/*.js', 'public/sw.js'],
    languageOptions: { globals: globals.browser },
    rules: { 'no-undef': 'error' },
  },
  ...['account', 'catalog', 'series', 'player', 'subtitles', 'cast', 'tv-mode', 'library'].map(
    (feature, _, features) => ({
      files: ['src/client/features/' + feature + '/**/*.js'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: features
              .filter((other) => other !== feature)
              .flatMap((other) => [
                {
                  group: ['**/' + other + '/**', '**/features/' + other + '/**'],
                  message: 'Las features se conectan mediante contratos explícitos en main y core.',
                },
              ]),
          },
        ],
      },
    }),
  ),
  {
    files: ['tests/client/**/*.js'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: [
      'src/server/**/*.js',
      'src/shared/**/*.js',
      'functions/**/*.js',
      'netlify/edge-functions/**/*.js',
    ],
    languageOptions: { globals: globals.worker },
  },
  {
    files: ['scripts/**/*.mjs', 'tests/**/*.mjs', 'tests/**/*.js', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
];
