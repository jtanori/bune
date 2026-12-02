"use client";

import React, { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { submitContactFormAction } from "@/app/actions/contact";
import { storeConfig } from "@/config/store.config";

export default function ContactPage() {
  const t = useTranslations("Pages");
  const [isPending, startTransition] = useTransition();
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await submitContactFormAction(formData);
      if (res.success) {
        setSubmitted(true);
      }
    });
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold text-zinc-900">{t("contactTitle")}</h1>
      <p className="mt-2 text-base text-zinc-600">{t("contactSubtitle")}</p>

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {submitted ? (
            <div data-testid="contact-success" className="rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-sm font-semibold text-emerald-800">
              {t("contactSuccess")}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
              <div>
                <label className="block text-xs font-bold text-zinc-700">{t("contactName")}</label>
                <input name="name" required className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700">{t("contactEmail")}</label>
                <input name="email" type="email" required className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm" />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-zinc-700">{t("contactSubject")}</label>
                  <input name="subject" required className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-700">{t("contactOrderNumber")}</label>
                  <input name="orderNumber" className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700">{t("contactMessage")}</label>
                <textarea name="message" rows={4} required className="mt-1 w-full rounded-md border border-zinc-300 px-3 py-2 text-sm" />
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-md bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800"
              >
                {t("contactSubmit")}
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-6 space-y-4">
            <h2 className="text-base font-bold text-zinc-900">{t("contactInfoTitle")}</h2>
            <p className="text-sm text-zinc-600">{storeConfig.brand.email}</p>
            <p className="text-sm text-zinc-600">{storeConfig.brand.phone}</p>
            <p className="text-sm text-zinc-600">{storeConfig.brand.address}</p>
            <p className="text-xs text-zinc-500 pt-2 border-t border-zinc-200">{t("contactHours")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
