"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Vote,
  Radio,
  ShieldCheck,
  Check,
  Share2,
} from "lucide-react";
import { useState } from "react";

export function Navbar() {
  const pathname = usePathname();
  const [copied, setCopied] = useState(false);

  const handleCopyLiveLink = async () => {
    try {
      const liveUrl = `${window.location.origin}/live`;
      await navigator.clipboard.writeText(liveUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const navLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200"
        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-slate-200/80 shadow-xs">
            <Image
              src="/images/logo.png"
              alt="Logo E-Vote Komit"
              width={36}
              height={36}
              className="h-full w-full object-contain p-0.5"
              priority
            />
          </div>
          <div>
            <span className="block text-sm font-bold tracking-tight text-slate-900 sm:text-base">
              E-Vote Komit
            </span>
            <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
              Pemilihan Anonim &amp; Real-Time
            </span>
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          <Link href="/" className={navLinkClass(pathname === "/")}>
            <Vote className="h-4 w-4" />
            <span className="hidden xs:inline sm:inline">Bilik Suara</span>
          </Link>
          <Link href="/live" className={navLinkClass(pathname === "/live")}>
            <Radio className="h-4 w-4 text-emerald-600" />
            <span>Hasil Live</span>
          </Link>
          {pathname.startsWith("/admin") ? (
            <Link
              href="/admin"
              className={navLinkClass(pathname.startsWith("/admin"))}
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Admin</span>
            </Link>
          ) : null}

          <button
            type="button"
            onClick={handleCopyLiveLink}
            title="Salin link publik hasil real-time"
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 md:inline-flex"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">Link Disalin</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                <span>Salin Link Live</span>
              </>
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}
