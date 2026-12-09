"use client";

import { useTheme } from "@/components/ThemeProvider";
import { Sun, Moon } from "lucide-react";
import { useEffect, useState } from "react";

export default function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="w-10 h-10 md:w-9 md:h-9 rounded-full border border-[var(--em-line-2)] bg-[var(--em-card-2)]" />
    );
  }

  const isDark = resolvedTheme === "dark";

  return (
    <button
      type="button"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className="relative min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 md:h-9 md:w-9 inline-flex items-center justify-center rounded-full border border-[var(--em-line-2)] bg-[var(--em-card-2)] text-[var(--em-ink-2)] hover:bg-[var(--em-well)] hover:text-[var(--em-ink)] transition-all"
      aria-label="Toggle tema gelap / terang"
      title={isDark ? "Beralih ke mode terang" : "Beralih ke mode gelap"}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-[#ff875c] transition-transform rotate-0 hover:rotate-45" />
      ) : (
        <Moon className="w-4 h-4 text-[var(--em-ink-2)] transition-transform -rotate-12 hover:rotate-0" />
      )}
    </button>
  );
}
