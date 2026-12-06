"use client";

/** Choose an AI persona, then open the regular AgeWinners interface in read-only mode. */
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
  const [search,setSearch] = useState("");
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

  const visible=profiles?.filter(profile=>profile.name.toLocaleLowerCase("cs").includes(search.trim().toLocaleLowerCase("cs")));
  return <main className="aw-auth-surface min-h-screen text-white">
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-10">
      <header className="rounded-2xl border border-white/15 bg-white/8 p-6 sm:p-10">
        <div className="aw-theme-header flex flex-wrap items-center justify-between gap-4">
          <Link className="text-xl font-bold tracking-tight" href="/">Age<span className="text-[#98f398]">Winners</span></Link>
          {profiles ? <button type="button" className="rounded-lg border border-white/20 px-4 py-2 text-sm font-semibold hover:bg-white/10" onClick={()=>void signOutCloudflare().then(()=>window.location.assign("/login")).catch(()=>setError("Odhlášení se nepodařilo."))}>Odhlásit se</button> : <Link href="/login" className="text-sm font-semibold text-[#b4f6b4] underline underline-offset-4">Zpět na přihlášení</Link>}
        </div>
        <h1 className="mt-7 text-3xl font-bold tracking-tight sm:text-5xl">Prohlédni si AgeWinners v DEMU</h1>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-white/80">Podívej se, jak AgeWinners funguje z pohledu jednoho z ukázkových AI účtů.</p>
        <details className="mt-5 max-w-xl rounded-xl border border-white/15 p-4 text-sm">
          <summary className="cursor-pointer font-semibold text-[#b4f6b4]">O demu</summary>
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
        <label className="block text-sm font-semibold">Heslo <input className="mt-1 block min-h-11 w-full rounded-lg bg-white px-3 py-2 text-base font-normal text-slate-950" name="password" type="password" autoComplete="current-password" required /></label>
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
            <input className="mt-1 block min-h-11 w-full rounded-lg bg-white px-3 py-2 text-base font-normal text-slate-950" name="email" type="email" autoComplete="email" maxLength={254} required />
          </label>
          <button className="min-h-11 rounded-lg border border-[#98f398]/60 px-4 py-2 font-semibold text-[#b4f6b4] hover:bg-white/10 disabled:opacity-60" type="submit" disabled={requestStatus === "sending"}>
            {requestStatus === "sending" ? "Odesílám…" : "Požádat o heslo"}
          </button>
        </form>}
        <div role="status">{requestStatus === "sent" && <p className="rounded-lg bg-[#98f398]/10 p-3 text-sm text-[#b4f6b4]">Žádost byla odeslána administrátorovi.</p>}</div>
        {requestError && <p role="alert" className="text-sm text-red-200">{requestError}</p>}
      </section>
      </div>}
      {profiles && <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-2xl font-semibold tracking-tight">Vyber AI účet</h2>
          <label className="grid gap-1 text-sm font-semibold">Hledat podle jména<input className="rounded-lg border border-white/20 bg-white px-3 py-2 font-normal text-slate-950" value={search} onChange={event=>setSearch(event.target.value)} type="search" placeholder="Například Hana" /></label>
        </div>
        <div className="mt-4 grid gap-2.5 min-[420px]:grid-cols-2 lg:grid-cols-4">
          {visible?.map((profile,index)=>{
            const name = profile.name.replace(/^AI\s+/,"");
            return <button type="button" key={profile.id} disabled={pending!==null} onClick={()=>void chooseProfile(profile)} className="flex min-h-[94px] overflow-hidden rounded-xl border border-white/15 bg-white/8 text-left transition hover:border-[#98f398] focus-visible:outline-2 focus-visible:outline-[#98f398] disabled:opacity-60">
              <span aria-hidden="true" className={`relative grid w-[74px] shrink-0 place-items-center font-bold ${avatarColors[index%avatarColors.length]}`}>
                {name.charAt(0)}
                {Boolean(profile.hasAvatar) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={api+"?avatar="+encodeURIComponent(profile.id)} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover object-[center_35%]" onError={event=>{event.currentTarget.hidden=true;}} />
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col items-start justify-between gap-2 p-2.5">
                <span className="max-w-full break-words font-semibold">{name}</span>
                <span className="rounded-md border border-[#98f398]/60 px-2 py-1 text-xs font-semibold text-[#b4f6b4]">{pending===profile.id?"Otevírám…":"Otevřít →"}</span>
              </span>
            </button>;
          })}
        </div>
        {visible?.length===0 && <p className="mt-4 text-white/80">Žádný AI účet neodpovídá hledání.</p>}
      </section>}
    </div>
  </main>;
}
