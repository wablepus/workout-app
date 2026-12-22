/**
 * An error whose message is a finished Slovak sentence for the person using the app. The screens show the message of this class
 * as it is (`errorText` in src/ui/errors.ts); the message of any other error is technical and never reaches the screen.
 */
export class UserError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserError'
  }
}
