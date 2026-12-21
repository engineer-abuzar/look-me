import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**'],
  },
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { boundaries },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: ['packages/domain/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['@prisma/client', '@nestjs/common', '@nestjs/core', 'ioredis'],
          patterns: ['node:fs', 'node:net', 'node:http', 'node:https'],
        },
      ],
      'no-restricted-properties': [
        'error',
        {
          object: 'Date',
          property: 'now',
          message: 'Inject Clock instead of reading system time.',
        },
        {
          object: 'Math',
          property: 'random',
          message: 'Inject randomness instead of using Math.random().',
        },
      ],
    },
  },
  {
    files: ['apps/api/src/modules/**/*.controller.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['@creator/db'],
          patterns: ['**/*.repository.js', '**/repositories/**'],
        },
      ],
    },
  },
  {
    files: ['apps/api/src/modules/**/*.service.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['**/*.controller.js', '**/controllers/**'] }],
    },
  },
  {
    files: [
      'apps/web/src/**/*.{ts,tsx}',
      'apps/mobile/app/**/*.{ts,tsx}',
      'apps/mobile/src/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['@creator/db', '@creator/domain', '@creator/adapters'],
          patterns: [
            '@nestjs/**',
            'apps/api/**',
            'apps/worker/**',
            'packages/db/**',
            'packages/domain/**',
            'packages/adapters/**',
          ],
        },
      ],
    },
  },
  {
    files: ['apps/worker/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['@creator/web', '@creator/mobile'],
          patterns: [
            'apps/api/**',
            'apps/web/**',
            'apps/mobile/**',
            'react',
            'react/**',
            'expo',
            'expo/**',
          ],
        },
      ],
    },
  },
  {
    files: [
      'apps/api/src/**/*.ts',
      'apps/worker/src/**/*.ts',
      'apps/web/src/**/*.{ts,tsx}',
      'apps/mobile/app/**/*.{ts,tsx}',
      'apps/mobile/src/**/*.{ts,tsx}',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: ['stripe', 'twilio'],
          patterns: [
            '@aws-sdk/**',
            '@stripe/**',
            '@sendgrid/**',
            'firebase-admin/**',
            'livekit-server-sdk/**',
          ],
        },
      ],
    },
  },
);
