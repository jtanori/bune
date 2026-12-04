import { ContactMessageSchema, submitContactMessage } from "@/modules/contact/service";
import { handleApi, json, parseJsonBody } from "../_lib/http";

export const POST = handleApi(async (request) => {
  const input = await parseJsonBody(request, ContactMessageSchema);
  await submitContactMessage(input);
  return json({ data: { accepted: true } }, { status: 202 });
});
