export interface InventoryReservationItem {
  variantId: string;
  quantity: number;
}

export class StockOutOfRangeError extends Error {
  public readonly code = "stock_out_of_range";
  public readonly variantId: string;
  public readonly requestedTotal: number;

  constructor(variantId: string, requestedTotal: number) {
    super(`Stock for variant ${variantId} would exceed the database integer range`);
    this.name = "StockOutOfRangeError";
    this.variantId = variantId;
    this.requestedTotal = requestedTotal;
  }
}

export class StockBelowReservedError extends Error {
  public readonly code = "stock_below_reserved";
  public readonly variantId: string;
  public readonly requestedTotal: number;
  public readonly reservedStock: number;

  constructor(variantId: string, requestedTotal: number, reservedStock: number) {
    super(
      `Stock for variant ${variantId} cannot be set to ${requestedTotal}; ${reservedStock} units are reserved`,
    );
    this.name = "StockBelowReservedError";
    this.variantId = variantId;
    this.requestedTotal = requestedTotal;
    this.reservedStock = reservedStock;
  }
}

export class InsufficientStockError extends Error {
  public readonly variantId: string;
  public readonly requested: number;
  public readonly available: number;

  constructor(variantId: string, requested: number, available: number) {
    super(
      `Insufficient stock for variant ${variantId}: requested ${requested}, available ${available}`,
    );
    this.name = "InsufficientStockError";
    this.variantId = variantId;
    this.requested = requested;
    this.available = available;
  }
}
