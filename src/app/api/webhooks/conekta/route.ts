import { NextRequest, NextResponse } from "next/server";
import { paymentService } from "@/modules/payments/service";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature =
      req.headers.get("x-conekta-signature") ||
      req.headers.get("digest") ||
      "";

    if (!signature) {
      return NextResponse.json(
        { error: "Missing Conekta signature header" },
        { status: 400 }
      );
    }

    const result = await paymentService.processWebhook({
      provider: "conekta",
      rawBody,
      signatureHeader: signature,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
