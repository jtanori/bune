import { LegalDocumentPage } from "@/components/sections/legal-document-page";

export default async function AccessibilityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <LegalDocumentPage locale={locale} documentKey="accessibility" />;
}
