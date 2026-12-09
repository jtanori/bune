/** A deliberately public, fixed error contract for expected domain failures. */
const CONTRACTS = {
  not_found: { status: 404, message: "Resource not found" },
  forbidden: { status: 403, message: "Forbidden" },
  booking_conflict: {
    status: 409,
    message: "The booking cannot be changed or the selected slot is unavailable.",
  },
} as const;

export class DomainError extends Error {
  readonly status: number;
  readonly publicMessage: string;
  constructor(
    readonly code: keyof typeof CONTRACTS,
    internalMessage: string,
  ) {
    super(internalMessage);
    this.name = "DomainError";
    this.status = CONTRACTS[code].status;
    this.publicMessage = CONTRACTS[code].message;
  }
}
