/**
 * Carrier sends are ENABLED (owner approval 2026-12-02): issuing/emailing,
 * resending, and the edit & resend flow mail the carrier for real. Every
 * non-test send also BCCs the company billing inbox — the client never sees
 * the copy. Test sends always go to the signed-in staff member only.
 */
export const CARRIER_SEND_ENABLED = true
