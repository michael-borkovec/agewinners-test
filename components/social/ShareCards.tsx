/** Opt-in local rendering. The displayed PNG is the file exported or sent to the OS. */
"use client";
import { useEffect, useState } from "react";
import { formats, shareSvg, type Artwork } from "@/lib/social/social-card";
import { buildReferralUrl, ensureMyReferralSlug } from "@/lib/api/referrals";
import { useAuth } from "@/components/auth/AuthContext";
import { withSource } from "@/lib/social/sources";
type Format = keyof typeof formats;
export type CardMetrics = {
  tier: number;
  route?: string;
  baseline?: number | null;
  baseline_day?: string;
  score: number | null;
  accuracy?: number | null;
};
const label = (n: number) =>
  n.toLocaleString("cs-CZ", { maximumFractionDigits: 2 });
const captions = [
  "Začínám na AgeWinners.",
  "Tipuji a sleduji svůj vývoj.",
  "Pomáhám ostatním svými tipy.",
  "Mám radost z nového titulu!",
];
export function cardChoices(d?: CardMetrics) {
  const choices: Record<string, Artwork> = {};
  if (!d)
    return {
      Pozvánka: {
        tier: 1,
        heading: "Zkus si první tip",
        value: "Tipneš věk?",
        lines: ["Přidej se na AgeWinners.", "Jak dobrý máš odhad?"],
      },
    };
  const tier = d.tier;
  choices["Moje úroveň"] = {
    tier,
    heading: "Moje úroveň",
    badge: true,
    value: "",
    lines: [captions[tier]],
  };
  if (d.route)
    choices["Titul AgeWinner"] = {
      tier: 3,
      heading: "Můj titul",
      badge: true,
      value: "",
      lines: [captions[3]],
    };
  if (d.accuracy != null && Number.isFinite(d.accuracy))
    choices["Přesnost tipů"] = {
      tier,
      heading: "Moje přesnost tipů",
      value: label(d.accuracy) + " %",
      lines: ["Jak dobrý odhad máš ty?"],
    };
  if (
    d.baseline != null &&
    d.score != null &&
    d.baseline_day &&
    d.baseline - d.score >= 0.005
  ) {
    const change = d.baseline - d.score;
    choices["Můj pokrok"] = {
      tier,
      heading:
        "Můj pokrok od " +
        new Date(d.baseline_day).toLocaleDateString("cs-CZ", {
          timeZone: "UTC",
        }),
      value: label(change) + " p. b.",
      lines: ["O tolik se zlepšilo moje AW skóre."],
    };
  }
  return choices;
}
async function renderPng(svg: string, format: Format) {
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = formats[format];
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error();
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(new File([blob], "AgeWinners.png", { type: "image/png" }))
          : reject(Error()),
      "image/png",
    ),
  );
}
const control =
  "min-h-11 rounded-xl border border-[#78988b] bg-white px-3 font-semibold text-slate-900";
export function ShareCards({
  metrics,
  inviteUrl,
}: {
  metrics?: CardMetrics;
  inviteUrl?: string;
}) {
  const [open, toggle] = useState(false);
  return (
    <details
      onToggle={(e) => toggle(e.currentTarget.open)}
      className="rounded-xl border border-emerald-100 bg-white p-3 text-sm text-slate-900"
    >
      <summary className="cursor-pointer font-bold">
        {metrics ? "Sdílet výsledky na kartě" : "Vytvořit obrázkovou pozvánku"}
      </summary>
      {open && <Composer metrics={metrics} inviteUrl={inviteUrl} />}
    </details>
  );
}
function Composer({
  metrics,
  inviteUrl,
}: {
  metrics?: CardMetrics;
  inviteUrl?: string;
}) {
  const { isDemoSession } = useAuth();
  const [personal, setPersonal] = useState(inviteUrl);
  const [pending, setPending] = useState(false);
  const options = cardChoices(metrics);
  const [selection, choose] = useState(Object.keys(options)[0]),
    [format, setFormat] = useState<Format>("4:5"),
    [name, setName] = useState(""),
    [attach, setAttach] = useState(false);
  const [result, setResult] = useState<{
      file: File;
      url: string;
      svg: string;
    } | null>(null),
    [status, say] = useState("");
  const art = options[selection] ?? Object.values(options)[0];
  const svg = shareSvg({ ...art, name: name.trim() }, format);
  const current = result?.svg === svg ? result : null;
  const link =
    personal && attach
      ? withSource(personal, "card")
      : "https://agewinners.cz/";
  useEffect(() => {
    let stale = false,
      url = "";
    say("");
    void renderPng(svg, format)
      .then((file) => {
        if (stale) return;
        url = URL.createObjectURL(file);
        setResult({ file, url, svg });
      })
      .catch(() => {
        if (!stale) say("Obrázek se nepodařilo vytvořit. Zkus jiný prohlížeč.");
      });
    return () => {
      stale = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [svg, format]);
  async function share() {
    if (!current) return;
    try {
      await navigator.share({ files: [current.file], text: link });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        say("Ulož obrázek a odkaz přidej zvlášť.");
    }
  }
  const supported =
    current &&
    navigator.canShare?.({ files: [current.file] }) &&
    typeof navigator.share === "function";
  return (
    <div className="mt-4 grid min-w-0 items-start gap-4 sm:grid-cols-2">
      <div className="grid min-w-0 gap-3">
        {metrics && (
          <label className="grid gap-1">
            Co ukázat
            <select
              className={control}
              value={selection}
              onChange={(e) => choose(e.target.value)}
            >
              {Object.keys(options).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        )}
        {metrics && !options["Můj pokrok"] && (
          <p className="text-xs">
            Karta pokroku se objeví po zlepšení AW skóre proti doložené výchozí
            hodnotě.
          </p>
        )}
        <label className="grid gap-1">
          Formát
          <select
            value={format}
            className={control}
            onChange={(e) => setFormat(e.target.value as Format)}
          >
            {Object.keys(formats).map((v, i) => (
              <option value={v} key={v}>
                {["Příspěvek", "Příběh", "Na šířku"][i]} · {v}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Křestní jméno (nepovinné)
          <input
            className={control + " min-w-0"}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={18}
            autoComplete="off"
          />
        </label>
        {!isDemoSession && (
          <label>
            <input
              type="checkbox"
              checked={attach}
              disabled={pending}
              onChange={async (e) => {
                const enabled = e.target.checked;
                if (!enabled || personal) {
                  setAttach(enabled);
                  return;
                }
                setPending(true);
                try {
                  const slug = await ensureMyReferralSlug();
                  if (!slug) throw Error();
                  setPersonal(buildReferralUrl(slug));
                  setAttach(true);
                } catch {
                  say("Nepodařilo se získat osobní odkaz.");
                } finally {
                  setPending(false);
                }
              }}
            />{" "}
            Přiložit můj pozvánkový odkaz
          </label>
        )}
        <p className="break-all text-xs">Doprovodný text · {link}</p>
        <p className="text-xs text-slate-600">
          Obrázek může po sdílení zůstat mimo AW. Některé aplikace přenesou jen
          obrázek. V tom případě vlož odkaz zvlášť.
        </p>
      </div>
      <div className="grid min-w-0 justify-items-center gap-3">
        {current && (
          <>
            <img
              alt={"Náhled karty · " + selection}
              className="max-h-96 max-w-full rounded-xl border border-slate-100"
              src={current.url}
            />
            <div className="flex flex-wrap justify-center gap-2">
              {supported && (
                <button
                  type="button"
                  className="min-h-11 rounded-xl bg-[#92ef99] px-4 font-bold"
                  onClick={() => void share()}
                >
                  Sdílet kartu
                </button>
              )}
              <a
                download="AgeWinners.png"
                className={control + " inline-flex items-center"}
                href={current.url}
              >
                Uložit PNG
              </a>
              <button
                type="button"
                className={control}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    say("Odkaz zkopírován.");
                  } catch {
                    say("Vyber a zkopíruj odkaz ručně.");
                  }
                }}
              >
                Kopírovat odkaz
              </button>
            </div>
          </>
        )}
        <p role="status">{status}</p>
      </div>
    </div>
  );
}
