// ============================================================================
// KONFIGURASI GEMINI TAALO (SERVER-SIDE SECRET DIUTAMAKAN)
// ============================================================================
// Demi keamanan, simpan GEMINI_API_KEY di environment / Secrets server
// (bukan ditulis langsung di file klien publik ini).
// Jika server belum dikonfigurasi, Taalo otomatis menggunakan mode asisten
// panduan Markaz yang cepat dan selalu tersedia.
export const TAALO_GEMINI_API_KEY = '';
export const TAALO_GEMINI_MODEL = 'gemini-2.5-flash';
