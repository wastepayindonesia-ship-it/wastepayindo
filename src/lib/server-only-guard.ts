/**
 * Penjaga "server-only" tanpa dependency eksternal.
 *
 * Modul yang mengimpor ini TIDAK boleh masuk bundle browser. Next.js menandai
 * modul server melalui `server-only`, tetapi paket itu belum terpasang; file ini
 * memberi efek yang sama dengan memeriksa keberadaan `window` saat modul
 * dievaluasi.
 *
 * Modul ini sengaja tidak mengimpor apa pun agar aman diimpor dari mana saja.
 */
if (typeof window !== "undefined") {
  throw new Error(
    "Modul database server-side tidak boleh diimpor dari browser. " +
      "Pindahkan pemakaian ke Server Component / Route Handler / Server Action."
  );
}

export {};
