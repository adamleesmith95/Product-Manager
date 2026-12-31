module.exports = {
  projects: [
    {
      displayName: 'web',
      testEnvironment: 'jsdom',
      testMatch: ['<rootDir>/src/**/__tests__/**/*.test.{ts,tsx}'],
      transform: { '\\.[jt]sx?$': '<rootDir>/jest.transform.cjs' },
      setupFilesAfterEnv: ['@testing-library/jest-dom'],
    },
    {
      displayName: 'server',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/server/**/__tests__/**/*.test.cjs'],
      transform: {},
    },
  ],
};
