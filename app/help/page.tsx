"use client";

/**
 * File purpose
 * - Public help center for AgeWinners users.
 * Main responsibilities
 * - Explain the main product areas, contextual help, safety rules, and admin contact.
 * Related APIs, components, or modules
 * - components/HelpIconButton.tsx
 * - lib/api/adminContact.ts
 * - components/auth/AuthContext.tsx
 */

import { NAVIGATION_ICONS } from "@/lib/navigation-icons";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/AuthContext";
import AwButton from "@/components/AwButton";
import CloseButton from "@/components/CloseButton";
import StandardHelpContent from "@/components/help/StandardHelpContent";
import { sendAdminContactMessage } from "@/lib/api/adminContact";
import { getHelpEntriesForSection, getHelpEntry } from "@/lib/helpCatalog";

const startSteps = [
  {
    number: "1",
    title: "Postuj svoje fotky",
    iconPath: NAVIGATION_ICONS.posts,
  },
  {
    number: "2",
    title: "Tipuj věk ostatních",
    iconPath: NAVIGATION_ICONS.tips,
  },
  {
    number: "3",
    title: "Sleduj vývoj svého AW věku",
    iconPath: NAVIGATION_ICONS.stats,
  },
  {
    number: "4",
    title: "Ukaž své proměny v albech",
    iconPath: NAVIGATION_ICONS.challenges,
  },
  {
    number: "5",
    title: "Buduj svou síť kontaktů",
    iconPath: NAVIGATION_ICONS.network,
  },
] as const;

function catalogSection(key: string) {
  const entry = getHelpEntry(key);
  if (!entry) throw new Error(`Chybí nápověda pro ${key}`);
  return { id: entry.sectionId, title: entry.sectionTitle, intro: entry.intro, paragraphs: [] as string[] };
}

const helpSections = [
  {
    id: "account",
    title: "Účet a přihlášení",
    intro: "Založení účtu, první nastavení soukromí, přihlášení a obnova hesla.",
    paragraphs: [],
  },
  {
    id: "inspiration",
    title: "Inspirace",
    intro: "Jak najít články, odemknout skryté části příběhu a publikovat vlastní inspiraci.",
    paragraphs: [],
  },
  catalogSection("profile-card"),
  catalogSection("feed"),
  catalogSection("my-posts"),
  catalogSection("my-tips"),
  catalogSection("changes-overview"),
  {
    id: "stats",
    title: "Můj vývoj",
    intro:
      "Můj vývoj je analytická část AW: místo, kde se jednotlivé fotky, tipy a zápisy skládají do delšího příběhu. Najdeš tu AW věk, AW skóre, aktivitu, návštěvnost, přesnost tipů, výzvy i dobrovolné wellbeing záznamy. Smyslem není jen vidět jedno číslo, ale pochopit trend — co se mění, co zůstává stabilní a kde má smysl podívat se hlouběji.",
    paragraphs: [
      "Můj vývoj spojuje AW věk, AW skóre, aktivitu, návštěvnost, výzvy, přesnost tipů, Power skóre i dobrovolné wellbeing záznamy.",
      "Jednotlivé části mají vlastní otazník, který vysvětluje konkrétní graf, tabulku nebo ovládání.",
      "Obnovit načte nová data tam, kde se sekce průběžně mění. Filtry a časové pohledy pomáhají číst trend, ne jen jednotlivý den.",
    ],
  },
  catalogSection("network"),
  catalogSection("notifications"),
  catalogSection("messages"),
  {
    id: "safety",
    title: "Bezpečí a ochrana soukromí",
    intro:
      "AW má být pozitivní a bezpečné místo, kde lze sdílet fotky a tipovat bez zbytečného rizika. Bezpečí tu znamená nejen ochranu před nevhodným obsahem, jako je násilí, erotika, nenávist nebo rasismus, ale také respekt k soukromí druhých lidí. Fotografie může být problém i tehdy, když sama o sobě nepůsobí závadně, ale zachycuje třetí osobu bez souhlasu, odhaluje citlivé informace nebo narušuje soukromí člověka, který obsah nahlašuje.",
    paragraphs: [
      "Najdeš tu pravidla, princip hlášení i vysvětlení toho, co se děje, když obsah potřebuje kontrolu správcem.",
      "Hlášení není automatický trest. Je to předání konkrétního obsahu ke kontrole, aby AW mohlo chránit jak bezpečné prostředí, tak soukromí uživatelů i dalších osob.",
    ],
  },
] as const;

const statsEntries = getHelpEntriesForSection("stats");
const statsGroups = statsEntries.filter(entry => !entry.groupTitle).map(entry => ({
  title: entry.title,
  topics: statsEntries.filter(topic => topic.groupTitle === entry.title).map(topic => topic.title),
}));

export default function HelpPage() {
  const { isLoggedIn, isDemoSession } = useAuth();
  const searchParams = useSearchParams();
  const [activeSectionId, setActiveSectionId] = useState<string | null>(searchParams.get("section"));
  const [activeStatsGroupTitle, setActiveStatsGroupTitle] = useState<string | null>(searchParams.get("group"));
  const [activeTopicId, setActiveTopicId] = useState<string | null>(searchParams.get("topic"));
  const [contactOpen, setContactOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  async function handleSendAdminMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSentMessage(null);
    setSendError(null);

    if (!message.trim()) {
      setSendError("Napiš prosím zprávu pro správce.");
      return;
    }

    setSending(true);
    try {
      await sendAdminContactMessage(message);
      setMessage("");
      setSentMessage("Zpráva byla doručena správcům.");
    } catch (error: unknown) {
      setSendError(error instanceof Error ? error.message : "Zprávu se nepodařilo odeslat.");
    } finally {
      setSending(false);
    }
  }

  const activeSection = helpSections.find((section) => section.id === activeSectionId) ?? null;
  const activeStatsGroup = activeSectionId === "stats" ? statsGroups.find(item => item.title === activeStatsGroupTitle) : null;
  const activeTopic = getHelpEntriesForSection(activeSectionId ?? "").find(
    entry => entry.key === activeTopicId || entry.title === activeTopicId
  );

  function goHome() {
    setActiveSectionId(null);
    setActiveStatsGroupTitle(null);
    setActiveTopicId(null);
  }

  function openSection(sectionId: string) {
    setActiveSectionId(sectionId);
    setActiveStatsGroupTitle(null);
    setActiveTopicId(null);
  }

  function openStatsGroup(title: string) {
    setActiveSectionId("stats");
    setActiveStatsGroupTitle(title);
    setActiveTopicId(null);
  }

  function openStatsTopic(title: string) {
    setActiveSectionId("stats");
    const owningGroup = statsGroups.find((group) => group.topics.includes(title));
    setActiveStatsGroupTitle(owningGroup?.title ?? null);
    const matchingEntry = getHelpEntriesForSection("stats").find((entry) => entry.title === title && entry.groupTitle === owningGroup?.title);
    setActiveTopicId(matchingEntry?.key ?? title);
  }

  function openHelpEntry(key: string) {
    const entry = getHelpEntry(key);
    if (!entry) return;
    setActiveSectionId(entry.sectionId);
    setActiveStatsGroupTitle(entry.groupTitle ?? null);
    setActiveTopicId(entry.key);
  }

  function HelpBreadcrumb() {
    const isHome = !activeSection;
    const isSectionLevel = Boolean(activeSection && !activeStatsGroup && !activeTopic);
    const isGroupLevel = Boolean(activeStatsGroup && !activeTopic);

    return (
      <nav className="flex flex-wrap items-center gap-2 rounded-xl bg-gradient-to-r from-[#e8fbe8] via-white to-white px-3 py-2 text-sm text-slate-600 shadow-[0_10px_30px_rgba(50,205,50,0.10)]">
        <button
          type="button"
          onClick={goHome}
          className={isHome ? "font-semibold text-emerald-900 hover:underline" : "font-normal text-slate-500 hover:text-emerald-800 hover:underline"}
        >
          Nápověda
        </button>
        {activeSection ? (
          <>
            <span className="text-slate-400">&gt;</span>
            <button
              type="button"
              onClick={() => openSection(activeSection.id)}
              className={isSectionLevel ? "font-semibold text-emerald-900 hover:underline" : "font-normal text-slate-500 hover:text-emerald-800 hover:underline"}
            >
              {activeSection.title}
            </button>
          </>
        ) : null}
        {activeStatsGroup ? (
          <>
            <span className="text-slate-400">&gt;</span>
            {activeTopic ? (
              <button
                type="button"
                onClick={() => openStatsGroup(activeStatsGroup.title)}
                className="font-normal text-slate-500 hover:text-emerald-800 hover:underline"
              >
                {activeStatsGroup.title}
              </button>
            ) : (
              <span className={isGroupLevel ? "font-semibold text-emerald-900" : "font-normal text-slate-500"}>{activeStatsGroup.title}</span>
            )}
          </>
        ) : null}
        {activeTopic ? (
          <>
            <span className="text-slate-400">&gt;</span>
            <span className="font-semibold text-emerald-900">{activeTopic.title}</span>
          </>
        ) : null}
      </nav>
    );
  }

  function HelpHome() {
    return (
      <>
        <section className="space-y-4">
          <h1 className="text-3xl font-black tracking-tight text-slate-950">Jak se v AW rychle zorientovat</h1>
          <p className="max-w-3xl text-sm leading-6 text-slate-700">
            AgeWinners je sociální aplikace založená na fotkách, tipování věku a sledování toho, jak člověk působí na ostatní. AW věk je dojem z konkrétních fotek, ne zdravotní ani lékařský údaj.
          </p>
          <p className="max-w-3xl text-sm leading-6 text-slate-700">
            Krátkou nápovědu najdeš přímo v aplikaci pod ikonou otazníku. Tato stránka je širší rozcestník: když víš, co chceš udělat, rychle tě pošle do správné části.
          </p>
        </section>

        <section id="start" className="scroll-mt-24 space-y-3">
          <h2 className="text-xl font-bold text-slate-950">5 kroků, jak používat AW</h2>
          <div className="rounded-3xl bg-slate-50 p-4 sm:p-5">
            <div className="grid gap-3 md:grid-cols-5 md:items-end">
              {startSteps.map((step, index) => (
                <div
                  key={step.number}
                  className="flex min-h-[150px] flex-col rounded-2xl bg-white p-4 shadow-[0_12px_30px_rgba(50,205,50,0.10)]"
                  style={{ minHeight: `${150 + index * 34}px` }}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-2xl font-black text-emerald-700">{step.number}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={step.iconPath}
                      alt=""
                      className="object-contain"
                      style={{ width: `${28 * (1 + index * 0.25)}px`, height: `${28 * (1 + index * 0.25)}px` }}
                    />
                  </div>
                  <p className="mt-auto text-sm font-semibold leading-6 text-slate-900">{step.title}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-bold text-slate-950">Sekce AW</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {helpSections.map((section) => (
              <article
                key={section.id}
                className="rounded-2xl bg-gradient-to-br from-[#e8fbe8] via-white to-white p-4 shadow-[0_12px_30px_rgba(50,205,50,0.10)]"
              >
                <button
                  type="button"
                  onClick={() => openSection(section.id)}
                  className="text-left text-lg font-bold text-slate-950 hover:text-emerald-800 hover:underline"
                >
                  {section.title}
                </button>
                <p className="mt-1 text-sm leading-6 text-slate-700">{section.intro}</p>
              </article>
            ))}
          </div>
        </section>

      </>
    );
  }

  function HelpSectionDetail() {
    if (!activeSection) return null;
    const entries = getHelpEntriesForSection(activeSection.id);
    const overview = entries.find(entry => entry.title === activeSection.title);
    const contextualEntries = entries.filter(entry => entry !== overview);

    return (
      <>
        <section className="space-y-3">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-950">{activeSection.title}</h1>
            {!overview ? <p className="mt-1 text-sm leading-6 text-slate-700">{activeSection.intro}</p> : null}
          </div>
          {overview ? (
            <StandardHelpContent hideTitle entry={overview} />
          ) : (
            <div className="space-y-3 text-sm leading-6 text-slate-700">
              {activeSection.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          )}
        </section>

        {activeSection.id === "stats" ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-slate-950">Části sekce Můj vývoj</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {statsGroups.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() => openStatsGroup(item.title)}
                  className="rounded-2xl bg-slate-50 p-4 text-left transition hover:bg-slate-100"
                >
                  <div className="text-sm font-bold text-slate-950">{item.title}</div>
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {activeSection.id !== "stats" && contextualEntries.length > 0 ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-slate-950">Nápovědy v této části</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {contextualEntries.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => openHelpEntry(entry.key)}
                  className="rounded-2xl bg-slate-50 p-4 text-left transition hover:bg-slate-100"
                >
                  <div className="text-sm font-bold text-slate-950">{entry.title}</div>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </>
    );
  }

  function HelpStatsGroupDetail() {
    if (!activeStatsGroup) return null;
    const groupHelpEntry =
      getHelpEntriesForSection("stats").find((entry) => entry.title === activeStatsGroup.title && !entry.groupTitle) ?? null;

    return (
      <>
        <section className="space-y-3">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-slate-950">{activeStatsGroup.title}</h1>
          </div>
          {groupHelpEntry ? (
            <StandardHelpContent hideTitle entry={groupHelpEntry} />
          ) : null}
        </section>

        {activeStatsGroup.topics.length > 0 ? (
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-slate-950">Nápovědy v této části</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {activeStatsGroup.topics.map((title) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => openStatsTopic(title)}
                  className="rounded-2xl bg-slate-50 p-4 text-left transition hover:bg-slate-100"
                >
                  <div className="text-sm font-bold text-slate-950">{title}</div>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </>
    );
  }

  function HelpTopicDetail() {
    if (!activeTopic) return null;

    return (
      <section className="space-y-3">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-slate-950">{activeTopic.title}</h1>
        </div>
        <StandardHelpContent hideTitle entry={activeTopic} />
      </section>
    );
  }

  return (
    <div className="rounded-lg bg-white p-6">
      <div className="max-w-4xl space-y-8">
        <HelpBreadcrumb />

        {!activeSection ? <HelpHome /> : activeTopic ? <HelpTopicDetail /> : activeStatsGroup ? <HelpStatsGroupDetail /> : <HelpSectionDetail />}

        <HelpBreadcrumb />
        {isLoggedIn && !isDemoSession && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 p-4">
            <h2 className="font-semibold text-slate-950">Potřebuješ další pomoc?</h2>
            <AwButton type="button" variant="tertiary" onClick={() => {
              setSendError(null);
              setSentMessage(null);
              setContactOpen(true);
            }}>Zpráva správci</AwButton>
          </section>
        )}
      </div>

      {isLoggedIn && !isDemoSession && contactOpen ? (
        <div className="fixed inset-0 z-[150] flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setContactOpen(false)} role="dialog" aria-modal="true" aria-labelledby="admin-contact-title">
          <form className="max-h-full w-full max-w-lg overflow-y-auto rounded-lg bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()} onSubmit={handleSendAdminMessage}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="admin-contact-title" className="text-base font-semibold text-slate-900">Zpráva správci</h2>
              <CloseButton onClick={() => setContactOpen(false)} label="Zavřít zprávu správci" />
            </div>
            <p className="mt-3 text-sm leading-6 text-slate-600">Napiš, s čím potřebuješ pomoci. Zprávu uvidí správci AW. Neuváděj heslo ani přihlašovací kódy.</p>
            <label className="mt-4 block text-sm font-medium text-slate-700">Zpráva
              <textarea disabled={sending} value={message} onChange={(event) => setMessage(event.target.value)} rows={6} maxLength={4000} className="mt-2 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20" placeholder="Popiš prosím, co potřebuješ vyřešit..." />
            </label>
            {sendError ? <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{sendError}</p> : null}
            {sentMessage ? <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{sentMessage}</p> : null}
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AwButton type="button" variant="tertiary" onClick={() => setContactOpen(false)}>Zavřít</AwButton>
              <AwButton variant="primary" type="submit" disabled={sending || !message.trim()}>{sending ? "Odesílám..." : "Odeslat správcům"}</AwButton>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}




