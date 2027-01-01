// electron-builder's settings
module.exports = {
  appId: 'io.github.c-crescent.fk-fps',
  productName: 'fk-fps',
  // The app carries the game's version number
  extraMetadata: { version: require('../package.json').version },
  directories: { output: 'out' },
  files: ['main.cjs', 'preload.cjs', 'updates.cjs', 'game/index.html'],
  electronLanguages: ['en', 'en-US'],
  icon: 'icon.png',
  win: { target: [{ target: 'nsis', arch: ['x64'] }], artifactName: 'fk-fps-windows.exe' },
  nsis: { oneClick: true, perMachine: false, differentialPackage: false },
  // The workflow publishes
  publish: null,
  // For trying the app in a container
  linux: { target: ['dir'] },
}
