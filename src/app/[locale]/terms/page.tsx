import { LegalDocumentPage } from "@/components/sections/legal-document-page";

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <LegalDocumentPage locale={locale} documentKey="terms" />;
}
