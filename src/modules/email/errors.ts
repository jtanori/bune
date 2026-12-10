/** A provider rejection we can distinguish from an ambiguous post-send outcome. */
export class EmailDeliveryError extends Error {
  readonly confirmed: boolean;
  readonly cause?: unknown;

  constructor(message: string, options: { confirmed: boolean; cause?: unknown }) {
    super(message);
    this.name = "EmailDeliveryError";
    this.confirmed = options.confirmed;
    this.cause = options.cause;
  }
}
