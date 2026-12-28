"use client";

/** Choose an AI persona, then open the regular AgeWinners interface in read-only mode. */
import PasswordInput from "@/components/PasswordInput";
import { useEffect, useState } from "react";
import Link from "next/link";
import { signInWithCloudflareEmail, signOutCloudflare } from "@/lib/cloudflare/client-auth";
import { DEMO_EMAIL } from "@/lib/demo-account";

type Persona = { id: string; name: string; hasAvatar: number };
const api = "/api/cloudflare/demo";
const avatarColors = [
  "bg-emerald-100 text-emerald-900","bg-sky-100 text-sky-900",
  "bg-amber-100 text-amber-900","bg-violet-100 text-violet-900",
];

export default function DemoPage() {
  const [profiles,setProfiles] = useState<Persona[]|null>(null);
  const [busy,setBusy] = useState(true);
  const [pending,setPending] = useState<string|null>(null);
  const [error,setError] = useState("");
  const [requestStatus, setRequestStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [requestError, setRequestError] = useState("");

  async function requestPassword(email: string) {
    setRequestStatus("sending");
    setRequestError("");
    try {
      const response = await fetch(api + "/request-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (response.ok) {
        setRequestStatus("sent");
        return;
      }
      setRequestError(response.status === 429
        ? "Počkej prosím minutu a zkus to znovu."
        : response.status === 400
          ? "Zkontroluj prosím svůj e-mail."
          : "Žádost se nepodařilo odeslat. Zkus to prosím znovu.");
    } catch {
      setRequestError("Žádost se nepodařilo odeslat. Zkus to prosím znovu.");
    }
    setRequestStatus("idle");
  }

  useEffect(()=>{
    const controller=new AbortController();
    void fetch(api,{cache:"no-store",signal:controller.signal}).then(async response=>{
      if(response.status===401) return;
      if(!response.ok) throw new Error();
      const data=await response.json() as {profiles:Persona[]};
      setProfiles(data.profiles);
    }).catch(()=>{if(!controller.signal.aborted)setError("Přehled DEMO se nepodařilo načíst.");})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[]);

  async function chooseProfile(profile:Persona) {
    setPending(profile.id);
    setError("");
    try {
      const response=await fetch(api+"?profile="+encodeURIComponent(profile.id),{cache:"no-store"});
      if(!response.ok) throw new Error();
      document.cookie="aw_demo_persona="+profile.id+"; Path=/; SameSite=Strict"+(window.location.protocol==="https:"?"; Secure":"");
      window.location.assign("/");
    } catch {
      setError("Profil se nepodařilo otevřít. Zkus to znovu.");
      setPending(null);
    }
  }

  return <main className="aw-auth-surface min-h-screen text-white">
    <div className="mx-auto max-w-7xl px-5 pt-6 pb-24 sm:px-10 sm:pt-8">
      <header className="text-center">
        <div className="aw-theme-header flex flex-wrap items-center justify-between gap-4">
          <div className="relative text-left">
            <Link href="/" className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/aw-v4.svg" alt="" width={56} height={32} className="w-10 sm:w-14" />
              <span className="text-xl font-semibold leading-tight sm:text-[1.88rem] [html[data-aw-theme=light]_&]:text-slate-800">Age<span className="text-[#32CD32]">Winners</span></span>
            </Link>
            <nav aria-label="Informace o AgeWinners" className="mt-1 flex gap-2 text-[10px] italic sm:ml-16 sm:whitespace-nowrap">
              <Link className="hover:underline" href="/about">O nás</Link>
              <Link className="hover:underline" href="/help">Nápověda</Link>
              <Link className="hover:underline" href="/privacy-terms">Soukromí &amp; podmínky</Link>
            </nav>
          </div>
          {profiles ? <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-800/20 bg-white px-4 text-sm font-semibold text-emerald-950 shadow-sm transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-500" onClick={()=>void signOutCloudflare().then(()=>window.location.assign("/login")).catch(()=>setError("Odhlášení se nepodařilo."))}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 4H4v16h6M10 12h11m-5-5 5 5-5 5"/></svg>
            Odhlásit se
          </button> : <Link href="/login" className="text-sm font-semibold text-[#b4f6b4] underline underline-offset-4">Zpět na přihlášení</Link>}
        </div>
        <h1 className="mt-5 flex flex-wrap items-center justify-center gap-3 text-3xl font-bold tracking-tight sm:text-4xl">Vyzkoušej si AgeWinners <span className="inline-flex items-center gap-2 rounded-lg bg-emerald-950 px-3 py-2 text-sm font-bold tracking-widest text-emerald-50 shadow-sm ring-1 ring-emerald-400/50"><span aria-hidden="true" className="size-2 rounded-full bg-[#32CD32]"/>DEMO</span></h1>
        <p className="mt-2 text-base text-white/80">Vyber si ukázkový AI profil a prohlédni si AgeWinners jeho očima.</p>
        <details className="group mx-auto mt-4 max-w-xl rounded-2xl text-sm open:bg-white/8 open:pb-4 open:px-4 open:pt-2">
          <summary className="mx-auto flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-4 font-semibold text-[#b4f6b4] transition hover:bg-emerald-500/20 [&::-webkit-details-marker]:hidden">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.25"/></svg>
            O demu
            <svg aria-hidden="true" className="transition-transform group-open:rotate-180" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 9 6 6 6-6"/></svg>
          </summary>
          <p className="mt-2 text-white/80">Můžeš procházet obsah, číst zprávy a zkusit tipnout věk. Tvoje prohlížení a zkušební tipy se neukládají a zprávy se neodesílají.</p>
        </details>
      </header>
      {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-red-800">{error}</p>}
      {busy && <p role="status" className="mt-6">Načítám DEMO…</p>}
      {!busy && !profiles && <div className="mt-6 grid gap-4 sm:grid-cols-2">
      <form className="space-y-3 rounded-2xl border border-white/15 bg-black/30 p-5" onSubmit={async event=>{
        event.preventDefault();
        const data=new FormData(event.currentTarget);
        setPending("login");
        setError("");
        try {
          await signInWithCloudflareEmail(DEMO_EMAIL,String(data.get("password")??""));
          window.location.reload();
        } catch {setError("Přihlášení k účtu DEMO se nepodařilo.");setPending(null);}
      }}>
        <h2 className="text-xl font-semibold">Přihlášení do dema</h2>
        <p className="text-sm text-white/75">{DEMO_EMAIL}</p>
        <div className="block text-sm font-semibold">
          <label htmlFor="demo-password-1">Heslo</label>
          <PasswordInput
            id="demo-password-1"
            wrapperClassName="mt-1"
            className="block min-h-11 w-full rounded-lg border border-[#648477] bg-white px-3 py-2 text-base font-normal text-slate-950"
            name="password"
            autoComplete="current-password"
            required
          />
        </div>
        <button className="min-h-11 rounded-lg bg-[#98f398] px-4 py-2 font-semibold text-emerald-950 hover:bg-white disabled:opacity-60" disabled={pending!==null} type="submit">Přihlásit se do dema</button>
      </form>
      <section className="space-y-3 rounded-2xl border border-white/15 bg-white/8 p-5" aria-labelledby="demo-request-title">
        <h2 id="demo-request-title" className="text-xl font-semibold">Chceš vyzkoušet demo?</h2>
        <p className="text-sm text-white/80">Požádej administrátora o heslo. Ozve se ti na e-mail, který uvedeš níže.</p>
        {requestStatus !== "sent" && <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          if (requestStatus !== "sending") void requestPassword(String(new FormData(event.currentTarget).get("email") ?? ""));
        }}>
          <label className="block text-sm font-semibold">Tvůj e-mail
            <input className="mt-1 block min-h-11 w-full rounded-lg border border-[#648477] bg-white px-3 py-2 text-base font-normal text-slate-950" name="email" type="email" autoComplete="email" maxLength={254} required />
          </label>
          <button className="min-h-11 rounded-lg border border-[#98f398]/60 px-4 py-2 font-semibold text-[#b4f6b4] hover:bg-white/10 disabled:opacity-60" type="submit" disabled={requestStatus === "sending"}>
            {requestStatus === "sending" ? "Odesílám…" : "Požádat o heslo"}
          </button>
        </form>}
        <div role="status">{requestStatus === "sent" && <p className="rounded-lg bg-[#98f398]/10 p-3 text-sm text-[#b4f6b4]">Žádost byla odeslána administrátorovi.</p>}</div>
        {requestError && <p role="alert" className="text-sm text-red-200">{requestError}</p>}
      </section>
      </div>}
      {profiles && <section className="mt-5">
        <h2 className="sr-only">Vyber AI účet</h2>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 xl:grid-cols-7">
          {profiles.map((profile,index)=>{
            const name = profile.name.replace(/^AI\s+/,"");
            return <button type="button" key={profile.id} disabled={pending!==null} onClick={()=>void chooseProfile(profile)} className="group min-w-0 self-start rounded-2xl text-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#98f398] disabled:opacity-60">
              <span aria-hidden="true" className={`relative grid aspect-[4/5] w-full place-items-center overflow-hidden rounded-2xl border border-white/15 text-4xl font-bold transition-shadow group-hover:ring-2 group-hover:ring-emerald-400 group-hover:shadow-lg group-hover:shadow-emerald-500/20 ${avatarColors[index%avatarColors.length]}`}>
                {name.charAt(0)}
                {Boolean(profile.hasAvatar) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={api+"?avatar="+encodeURIComponent(profile.id)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-[center_35%] motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105" onError={event=>{event.currentTarget.hidden=true;}} />
                )}
              </span>
              <span className="mt-2 block break-words text-lg font-semibold group-hover:text-[#b4f6b4]">{name}{pending===profile.id ? " …" : ""}</span>
            </button>;
          })}
        </div>
      </section>}
    </div>
  </main>;
}
