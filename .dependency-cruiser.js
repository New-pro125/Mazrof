export default {
  forbidden: [
    {
      name: 'no-cross-feature-imports',
      comment: 'Feature modules depend on core, never on another feature module.',
      severity: 'error',
      from: { path: '^dist/src/modules/([^/]+)/' },
      to: { path: '^dist/src/modules/', pathNot: '^dist/src/modules/$1/' },
    },
    {
      name: 'no-core-to-modules',
      comment: 'Core may not depend on feature modules except two recorded baseline seams.',
      severity: 'error',
      from: {
        path: '^dist/src/core/',
        pathNot: [
          '^dist/src/core/http/principal\\.reader\\.js$',
          '^dist/src/core/config/app\\.config\\.js$',
        ],
      },
      to: { path: '^dist/src/modules/' },
    },
    {
      name: 'no-circular',
      comment: 'Circular dependencies make container wiring and initialization order fragile.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
  },
};
