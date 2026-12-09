import { NextRequest, NextResponse } from "next/server";
import { WebhookValidationError } from "@/modules/payments/types";
import { paymentService } from "@/modules/payments/service";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-conekta-signature") || req.headers.get("digest") || "";

    if (!signature) {
      return NextResponse.json({ error: "Missing Conekta signature header" }, { status: 400 });
    }

    const result = await paymentService.processWebhook({
      provider: "conekta",
      rawBody,
      signatureHeader: signature,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof WebhookValidationError) {
      return NextResponse.json({ error: "Invalid webhook" }, { status: 400 });
    }
    // Unexpected database and provider failures should be retried by the provider.
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
