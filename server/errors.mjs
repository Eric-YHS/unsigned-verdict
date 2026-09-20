/** Errors safe to show to players. Never attach provider payloads or saved data. */
export class GameError extends Error {
  constructor(message, status = 400, code) {
    super(message); this.status = status; this.code = code;
  }
}
