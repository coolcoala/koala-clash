module.exports = {
  forbidden: [{ name: 'circular-imports', severity: 'error', from: {}, to: { circular: true } }],
  options: {
    tsConfig: { fileName: 'tsconfig.web.json' },
    includeOnly: '^src/',
    doNotFollow: { path: 'node_modules' }
  }
}
