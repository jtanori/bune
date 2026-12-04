import { z } from "zod";
import { subscribeToNewsletter } from "@/modules/marketing/newsletter-service";
import { ApiError, handleApi, json, parseJsonBody } from "../_lib/http";

const NewsletterSchema = z.object({
  email: z.string().trim().min(3).max(255).email(),
  source: z.string().trim().max(100).optional(),
  /** Honeypot field: any value is treated as a bot and dropped silently. */
  website: z.string().max(255).optional(),
});

export const POST = handleApi(async (request) => {
  const input = await parseJsonBody(request, NewsletterSchema);

  if (input.website && input.website.trim().length > 0) {
    return json({ data: { status: "subscribed" } }, { status: 202 });
  }

  const status = await subscribeToNewsletter(input.email, input.source);
  if (status === "invalid") {
    throw new ApiError(400, "invalid_email", "A valid email address is required");
  }
  if (status === "error") {
    throw new ApiError(503, "newsletter_unavailable", "Newsletter signup is temporarily unavailable");
  }

  return json(
    { data: { status } },
    { status: status === "subscribed" ? 201 : 200 }
  );
});
