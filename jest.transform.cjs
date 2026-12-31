const swc = require('@swc/jest').createTransformer({
  jsc: {
    parser: { syntax: 'typescript', tsx: true },
    transform: { react: { runtime: 'automatic' } },
  },
  module: { type: 'commonjs' },
});

// Jest can't read Vite's import.meta.env, so point it at process.env.
module.exports = {
  ...swc,
  process: (source, filename, options) =>
    swc.process(source.replaceAll('import.meta.env', 'process.env'), filename, options),
};
