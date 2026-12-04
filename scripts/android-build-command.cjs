const path = require('node:path');
/** `tasks`: APK (assembleRelease) by default; with bundleRelease the same run also writes the AAB the Play Store asks for (04/12/2026). */
function androidBuildCommand(wrapper, platform = process.platform, comspec = process.env.ComSpec || 'cmd.exe', tasks = [':app:assembleRelease']) {
  if (!path.isAbsolute(wrapper)) throw Error('Gradle wrapper must be an absolute path.');
  if (!tasks.length || tasks.some(task => !/^:app:(assemble|bundle)Release$/.test(task))) throw Error('Unknown Gradle release task.');
  return platform === 'win32'
    ? { file: comspec, args: ['/d', '/s', '/c', `""${wrapper}" ${tasks.join(' ')} --console=plain"`], options: { windowsVerbatimArguments: true } }
    : { file: wrapper, args: [...tasks, '--console=plain'], options: {} };
}
module.exports = { androidBuildCommand };
