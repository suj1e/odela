// Electron prefixes every rejected ipcRenderer.invoke with
// "Error invoking remote method 'channel': " and the error class. The chat
// banner should show the core's message, not the transport wrapper.
const IPC_WRAPPER = /^Error invoking remote method '[^']+':\s*/
const ERROR_CLASS_NAME = /^(?:[A-Za-z]+)?Error:\s*/

/** Returns the message a user can act on, without Electron's IPC plumbing. */
export function cleanSessionError(message: string): string {
  return message.replace(IPC_WRAPPER, '').replace(ERROR_CLASS_NAME, '').trim()
}
