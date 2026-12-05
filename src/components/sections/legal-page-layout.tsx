import React from "react";

interface LegalSection {
  id: string;
  title: string;
  body: string;
}

interface LegalPageLayoutProps {
  title: string;
  subtitle: string;
  lastUpdatedLabel: string;
  lastUpdated: string;
  versionLabel: string;
  version: string;
  onThisPageLabel: string;
  sections: LegalSection[];
  children?: React.ReactNode;
}

export function LegalPageLayout({
  title,
  subtitle,
  lastUpdatedLabel,
  lastUpdated,
  versionLabel,
  version,
  onThisPageLabel,
  sections,
  children,
}: LegalPageLayoutProps) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-zinc-200 pb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          {lastUpdatedLabel}: <time dateTime={lastUpdated}>{lastUpdated.slice(0, 10)}</time>
          {" · "}{versionLabel}: <span data-testid="legal-version">{version}</span>
        </p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
          {title}
        </h1>
        <p className="mt-3 text-base text-zinc-600">{subtitle}</p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12">
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-xl border border-zinc-200 bg-zinc-50 p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
              {onThisPageLabel}
            </h2>
            <ul className="mt-3 space-y-2 text-sm">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="text-zinc-600 hover:text-zinc-900 hover:underline">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-8">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="text-xl font-bold text-zinc-900">{s.title}</h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-zinc-600">{s.body}</p>
            </section>
          ))}
          {children}
        </div>
      </div>
    </div>
  );
}
