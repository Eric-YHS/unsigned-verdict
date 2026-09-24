// Deliberate release identity, shared by the browser and the running process.
export const RELEASE_ID = '2026.09.24.2';
export function releaseStatus(serverRelease) {
  return !serverRelease ? 'unreported' : serverRelease === RELEASE_ID ? 'matched' : 'mismatch';
}
