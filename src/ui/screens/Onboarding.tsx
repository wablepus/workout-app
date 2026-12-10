// Sprievodca prvého spustenia: profil, obmedzenia, vybavenie, súhlas a trvalé úložisko. Všetko sa dá neskôr zmeniť.
import { useState } from 'react'
import { useApp } from '../../app/context'
import { db, setSetting } from '../../db/db'
import { defaultGym, defaultHome, defaultLimitations, defaultProfile } from '../../db/defaults'
import type { Limitation, Location, Profile } from '../../core/types'
import { Btn, Card, Chip, Field, Muted, Notice, Page, Toggle } from '../kit'
import { LocationEditor } from '../LocationEditor'

const ACTIVITY = [
  { id: 'sedentary', label: 'Sedavý deň, málo pohybu', pal: '1,40' },
  { id: 'default', label: 'Sedavá práca, bežný pohyb a 2 až 4 tréningy', pal: '1,55' },
  { id: 'active', label: 'Aktívny deň (asi hodina pohybu) alebo fyzická práca', pal: '1,75' },
  { id: 'veryActive', label: 'Veľmi aktívny', pal: '2,00' },
] as const

export function Onboarding() {
  const { rules } = useApp()
  const [step, setStep] = useState(0)
  const [accepted, setAccepted] = useState(false)
  const [profile, setProfile] = useState<Profile>(() => defaultProfile(rules))
  const [lims, setLims] = useState<Limitation[]>(() => defaultLimitations())
  const [home, setHome] = useState<Location>(() => defaultHome(rules))
  const [persistMsg, setPersistMsg] = useState('')
  const wrist = lims.find((l) => l.code === 'wrist_extension_load')!
  const pelvis = lims.find((l) => l.code === 'pelvic_tilt')!
  const setLim = (id: string, patch: Partial<Limitation>) => setLims((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))

  async function finish() {
    const granted = (await navigator.storage?.persist?.().catch(() => false)) ?? false
    setPersistMsg(granted ? 'Úložisko je chránené pred automatickým mazaním.' : 'Prehliadač zatiaľ nepotvrdil trvalé úložisko. Pravidelne si rob zálohu.')
    const t = new Date().toISOString()
    await db.transaction('rw', db.profile, db.limitations, db.locations, db.settings, async () => {
      await db.profile.put({ ...profile, updatedAt: t })
      await db.limitations.bulkPut(lims.map((l) => ({ ...l, updatedAt: t })))
      await db.locations.bulkPut([{ ...home, updatedAt: t }, defaultGym()])
      await setSetting('persistGranted', granted)
      await setSetting('disclaimerAcceptedAt', t)
      await setSetting('onboardingDone', true)
    })
  }

  const steps = ['Vitaj', 'Profil', 'Obmedzenia', 'Vybavenie doma']
  return (
    <Page title={`Nastavenie ${step + 1}/4`}>
      <p className="-mt-2 text-lg font-semibold text-sky-700 dark:text-sky-300">{steps[step]}</p>
      {step === 0 && (
        <>
          <Card>
            <p className="text-base">Osobná aplikácia na posilňovanie a stravu. Všetky dáta ostávajú len v tomto telefóne. Nič sa neposiela na server.</p>
            <p className="mt-2 text-base">Údaje z úvodného nastavenia sú predvyplnené a kedykoľvek ich zmeníš.</p>
          </Card>
          <Notice tone="warn">Aplikácia dáva všeobecné informácie o tréningu. Nie je to lekárska ani výživová rada, nediagnostikuje a nesľubuje nápravu. Pri bolesti cvičenie preruš a obráť sa na fyzioterapeuta alebo lekára. Výstupy generátora sú návrh, ktorý posúdiš ty.</Notice>
          <Toggle label="Rozumiem a súhlasím" checked={accepted} onChange={setAccepted} />
          <Btn size="lg" className="w-full" disabled={!accepted} onClick={() => setStep(1)}>Pokračovať</Btn>
        </>
      )}
      {step === 1 && (
        <>
          <Card className="space-y-3">
            <div className="flex gap-2">
              <Chip active={profile.sex === 'male'} onClick={() => setProfile({ ...profile, sex: 'male' })}>Muž</Chip>
              <Chip active={profile.sex === 'female'} onClick={() => setProfile({ ...profile, sex: 'female' })}>Žena</Chip>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Field label="Vek"><input type="number" inputMode="numeric" className="w-full" value={profile.ageYears} onChange={(e) => setProfile({ ...profile, ageYears: Number(e.target.value) })} /></Field>
              <Field label="Výška (cm)"><input type="number" inputMode="numeric" className="w-full" value={profile.heightCm} onChange={(e) => setProfile({ ...profile, heightCm: Number(e.target.value) })} /></Field>
              <Field label="Hmotnosť (kg)"><input type="number" inputMode="decimal" className="w-full" value={profile.weightKg} onChange={(e) => setProfile({ ...profile, weightKg: Number(e.target.value) })} /></Field>
            </div>
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Plánovaný počet tréningov za týždeň</span>
              <div className="flex gap-2">{([2, 3, 4] as const).map((n) => <Chip key={n} active={profile.plannedSessionsPerWeek === n} onClick={() => setProfile({ ...profile, plannedSessionsPerWeek: n })}>{n}</Chip>)}</div>
              <Muted className="mt-1">Mení sa z týždňa na týždeň, plán sa prispôsobí.</Muted>
            </div>
            <div>
              <span className="mb-1 block text-sm font-medium text-slate-600 dark:text-slate-300">Aktivita mimo tréningu</span>
              {ACTIVITY.map((a) => (
                <label key={a.id} className="flex min-h-12 items-center gap-3 py-1">
                  <input type="radio" name="act" checked={profile.activityLevel === a.id} onChange={() => setProfile({ ...profile, activityLevel: a.id })} className="h-5 w-5 shrink-0" />
                  <span>{a.label} <span className="text-slate-500">(PAL {a.pal})</span></span>
                </label>
              ))}
            </div>
          </Card>
          <div className="flex gap-2"><Btn variant="secondary" size="lg" onClick={() => setStep(0)}>Späť</Btn><Btn size="lg" className="flex-1" disabled={!profile.sex} onClick={() => setStep(2)}>Pokračovať</Btn></div>
        </>
      )}
      {step === 2 && (
        <>
          <Card className="space-y-2">
            <h3 className="font-semibold">Zápästie</h3>
            <Toggle label="Neznesiem opierať sa o dlane na rovnej podlahe" hint="Kľuky na dlaniach, plank na dlaniach a podobné cviky sa nebudú ponúkať. Kľuky pôjdu len na podperách." checked={wrist.status === 'active'} onChange={(v) => setLim(wrist.id, { status: v ? 'active' : 'resolved' })} />
          </Card>
          <Card className="space-y-2">
            <h3 className="font-semibold">Náklon panvy</h3>
            <Muted>Typ ti nikto nemusel určiť. Pri voľbe "neviem" dostaneš všeobecný blok na trup a sedacie svaly.</Muted>
            <div className="flex flex-wrap gap-2">
              {([['unknown', 'Neviem'], ['anterior', 'Predný'], ['posterior', 'Zadný']] as const).map(([v, l]) => <Chip key={v} active={pelvis.status === 'active' && pelvis.pelvicTiltType === v} onClick={() => setLim(pelvis.id, { status: 'active', pelvicTiltType: v })}>{l}</Chip>)}
              <Chip active={pelvis.status === 'resolved'} onClick={() => setLim(pelvis.id, { status: 'resolved' })}>Nechcem sledovať</Chip>
            </div>
          </Card>
          <Notice>Sú to tvoje údaje, nie diagnózy. Aplikácia nesľubuje nápravu. Pri bolesti sa obráť na fyzioterapeuta alebo lekára.</Notice>
          <div className="flex gap-2"><Btn variant="secondary" size="lg" onClick={() => setStep(1)}>Späť</Btn><Btn size="lg" className="flex-1" onClick={() => setStep(3)}>Pokračovať</Btn></div>
        </>
      )}
      {step === 3 && (
        <>
          <Notice>Skontroluj vybavenie doma. Aplikácia ponúkne len váhy, ktoré z toho vieš zložiť. Posilňovňa je predvyplnená bežným vybavením a upravíš ju v nastaveniach.</Notice>
          <LocationEditor value={home} onChange={setHome} />
          {persistMsg && <Notice>{persistMsg}</Notice>}
          <div className="flex gap-2"><Btn variant="secondary" size="lg" onClick={() => setStep(2)}>Späť</Btn><Btn size="lg" className="flex-1" onClick={finish}>Dokončiť</Btn></div>
          <Muted>Pri dokončení požiada prehliadač o trvalé úložisko, aby sa dáta nemazali pri nedostatku miesta.</Muted>
        </>
      )}
    </Page>
  )
}
