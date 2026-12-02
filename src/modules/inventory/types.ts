export interface InventoryReservationItem {
  variantId: string;
  quantity: number;
}

export class InsufficientStockError extends Error {
  public readonly variantId: string;
  public readonly requested: number;
  public readonly available: number;

  constructor(variantId: string, requested: number, available: number) {
    super(
      `Insufficient stock for variant ${variantId}: requested ${requested}, available ${available}`
    );
    this.name = "InsufficientStockError";
    this.variantId = variantId;
    this.requested = requested;
    this.available = available;
  }
}
