const { createRequire } = require('node:module');
const toolingRequire = createRequire(
  require.resolve('./tooling/package.json'),
);

module.exports = {
  roots: ['<rootDir>/src'],
  moduleDirectories: ['node_modules', 'src'],
  moduleFileExtensions: ['js', 'jsx', 'ts', 'tsx', 'json'],
  moduleNameMapper: {
    '\\.svg\\?react$': '<rootDir>/tooling/mocks/svgComponentMock.js',
    '\\.(jpg|jpeg|png|gif|eot|otf|webp|svg|ttf|woff|woff2|mp4|webm|wav|mp3|m4a|aac|oga)$':
      '<rootDir>/tooling/mocks/fileMock.js',
    '\\.(css|less|sass|scss)$': 'identity-obj-proxy',
  },
  setupFiles: ['./scripts/test-setup.cjs'],
  testEnvironment: 'jsdom',
  testEnvironmentOptions: {
    url: 'http://localhost/',
  },

  // Exercise the real editor and its ESM dependencies in renderer tests.
  transformIgnorePatterns: ['node_modules/(?!(@lexical|lexical|@preact)/)'],
  transform: {
    '\\.(ts|tsx|js|jsx)$': [
      toolingRequire.resolve('ts-jest'),
      {
        compiler: toolingRequire.resolve('typescript'),
        tsconfig: {
          isolatedModules: true,
          module: 'commonjs',
        },
      },
    ],
  },
};
