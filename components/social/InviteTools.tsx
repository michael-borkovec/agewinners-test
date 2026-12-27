/** Personal invitation links and QR stay local until the member chooses a destination. */
"use client";
import { useState, useRef } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { sources, withSource, type Source } from "@/lib/social/sources";
import { ShareCards } from "./ShareCards";
const button =
  "inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-200 bg-white px-3 font-semibold text-emerald-900 hover:bg-emerald-50";
export function InviteTools({ url }: { url: string }) {
  const [src, select] = useState<Source>("system"),
    [message, setMessage] = useState(
      "Ahoj, máš dobrý odhad na věk? Pojď si zkusit první tip na AgeWinners.",
    ),
    [status, say] = useState(""),
    [qr, show] = useState(false);
  const ref = useRef<HTMLCanvasElement>(null);
  if (!url) return null;
  const link = withSource(url, src),
    body = (message.trim() + "\n\n" + link).trim();
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      say("Zkopírováno.");
    } catch {
      say("Kopírování není dostupné. Vyber odkaz nebo text ručně.");
    }
  }
  async function share() {
    if (!navigator.share) {
      await copy(body);
      return;
    }
    try {
      await navigator.share({ text: message.trim(), url: link });
      say("");
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        say("Sdílení není dostupné. Zkopíruj text s odkazem.");
    }
  }
  return (
    <div className="grid min-w-0 gap-3 text-sm text-slate-900">
      <label className="grid gap-1 font-bold">
        Zdroj pozvánky
        <select
          className="min-h-11 rounded-xl border border-[#78988b] bg-white px-3"
          value={src}
          onChange={(e) => {
            select(e.target.value as Source);
            say("");
          }}
        >
          {Object.entries(sources)
            .filter(([id]) => !["unknown", "qr", "card"].includes(id))
            .map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
        </select>
      </label>
      <label className="grid gap-1 font-semibold">
        Text pozvánky
        <textarea
          className="rounded-xl border border-[#78988b] bg-white p-3 font-normal"
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={700}
        />
      </label>
      <input
        aria-label="Osobní odkaz se zdrojem"
        className="min-h-11 w-full min-w-0 rounded-lg border border-[#78988b] bg-white px-2"
        value={link}
        readOnly
        onFocus={(e) => e.target.select()}
      />
      <p className="text-xs">
        Odkaz se přiloží k textu. Zvolený zdroj se zobrazí ve statistikách. V
        nabídce telefonu vyber cílovou aplikaci, například Messenger.
      </p>
      <div className="flex flex-wrap gap-2">
        {src === "whatsapp" && (
          <a
            className={button}
            href={"https://wa.me/?text=" + encodeURIComponent(body)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Otevřít WhatsApp
          </a>
        )}
        {src === "email" && (
          <a
            className={button}
            href={"mailto:?subject=AgeWinners&body=" + encodeURIComponent(body)}
          >
            Otevřít e-mail
          </a>
        )}
        <button
          type="button"
          className="min-h-11 rounded-xl bg-[#92ef99] px-4 font-bold text-slate-950"
          onClick={() => void share()}
        >
          Sdílet pozvánku
        </button>
        <button
          type="button"
          className={button}
          onClick={() => void copy(link)}
        >
          Kopírovat odkaz
        </button>
        <button
          type="button"
          className={button}
          onClick={() => void copy(body)}
        >
          Kopírovat text s odkazem
        </button>
        <button
          type="button"
          className={button}
          aria-expanded={qr}
          onClick={() => show(!qr)}
        >
          {qr ? "Skrýt QR kód" : "Ukázat QR kód"}
        </button>
      </div>
      {status && <p role="status">{status}</p>}
      {qr && (
        <div className="grid justify-items-center gap-2 rounded-xl bg-white p-3">
          <QRCodeCanvas
            ref={ref}
            size={512}
            style={{ width: "min(100%, 256px)", height: "auto" }}
            marginSize={4}
            level="M"
            title="Osobní AW pozvánka"
            value={withSource(url, "qr")}
          />
          <button
            type="button"
            className={button}
            onClick={() => {
              if (!ref.current) return;
              const a = document.createElement("a");
              a.href = ref.current.toDataURL();
              a.download = "AW-pozvanka.png";
              a.click();
            }}
          >
            Uložit QR kód
          </button>
        </div>
      )}
      <ShareCards inviteUrl={url} />
    </div>
  );
}
