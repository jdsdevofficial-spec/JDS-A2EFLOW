"use client";

/**
 * "Message us" — the two ways to reach a human, shown wherever the user is
 * standing (the canvas side panels and public support pages).
 *
 * Email opens a compose window addressed to us; Discord opens the owner's
 * profile (https://discord.com/users/…) where the Message button starts a
 * DM — a plain handle has no click-to-DM URL of its own, so the handle stays
 * visible as text and the link rides alongside it.
 */

export const DISCORD_HANDLE = "jdsdev.official";
export const DISCORD_URL = "https://discord.com/users/1519802157141069834";
export const CONTACT_EMAIL = "jdsdev.official@gmail.com";
export const CONTACT_SUBJECT = "A2E Flow — question";

const btnCls = "underline underline-offset-2 transition hover:text-ink";

export function ContactLinks({ className }: { className?: string }) {
  return (
    <div className={className}>
      <span className="text-mute">Message us: </span>
      <a
        href={DISCORD_URL}
        target="_blank"
        rel="noreferrer"
        className={btnCls}
        title={`Discord — ${DISCORD_HANDLE} (opens our profile; press Message)`}
      >
        Discord
      </a>
      <span className="text-mute"> | </span>
      <a
        href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(CONTACT_SUBJECT)}`}
        className={btnCls}
        title={`Email — ${CONTACT_EMAIL}`}
      >
        Email
      </a>
    </div>
  );
}
