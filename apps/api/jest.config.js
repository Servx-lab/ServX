const { compilerOptions } = require('./tsconfig.json');

module.exports = {
  transform: {
    // isolatedModules: transpile only. Type-checking here loads the whole API and runs out of memory; use tsc.
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { ...compilerOptions, isolatedModules: true } }],
  },
  testEnvironment: 'node',
};
