// First-run wizard: what the app does, profile, limitations, equipment, consent and persistent storage. Everything can be changed later.
// Personal data is not prefilled (the repository is public); entered values stay only on this phone.
// A 4-segment progress under the title; the step buttons follow the content (a sticky bottom bar on the long equipment step).
// The equipment can be skipped: the home place is then saved with body weight only and filled in later in the settings.
// The storage result is shown once on Today.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/context'
import { db, setSetting } from '../../db/db'
import { defaultGym, defaultHome, defaultLimitations, defaultProfile } from '../../db/defaults'
import { todayStr, uid } from '../../core/text'
import type { Limitation, Location, Profile } from '../../core/types'
import { WEIGHT_INPUT_KG } from '../../core/nutrition/types'
import { ActivityPicker } from '../ActivityPicker'
import { Btn, Card, CardTitle, ChoiceChips, Field, Muted, Notice, NumInput, Page, Toggle } from '../kit'
import { LocationEditor } from '../LocationEditor'
import { StepBar, StepProgress } from '../Wizard'

const HOME_MODES = [['equipment', 'Zadať vybavenie'], ['bodyweight', 'Len vlastná váha']] as const
/** "vek, výšku a hmotnosť" */
const listText = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')} a ${items[items.length - 1]}` : items[0] ?? '')

export function Onboarding() {
  const { rules } = useApp()
  const [step, setStep] = useState(0)
  const [accepted, setAccepted] = useState(false)
  const [profile, setProfile] = useState<Profile>(() => defaultProfile(rules))
  const [weight, setWeight] = useState<number | null>(null)
  const [lims, setLims] = useState<Limitation[]>(() => defaultLimitations())
  const [home, setHome] = useState<Location>(() => defaultHome(rules))
  const [bodyweightOnly, setBodyweightOnly] = useState(false) // the equipment is left for later
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false) // a double tap must not create two weight entries
  useEffect(() => { window.scrollTo(0, 0) }, [step]) // each step starts at its title
  const wrist = lims.find((l) => l.code === 'wrist_extension_load')!
  const pelvis = lims.find((l) => l.code === 'pelvic_tilt')!
  const setLim = (id: string, patch: Partial<Limitation>) => setLims((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x)))
  // a number out of range reaches this screen as an empty field (NumInput says the range under it), so it counts as missing
  const missing = [!profile.sex && 'pohlavie', profile.ageYears < 10 && 'vek', profile.heightCm < 100 && 'výšku', (weight == null || weight < WEIGHT_INPUT_KG.min) && 'hmotnosť'].filter((x): x is string => !!x)
  const profileOk = missing.length === 0

  async function finish() {
    if (savingRef.current) return
    savingRef.current = true; setSaving(true)
    try { await save() } finally { savingRef.current = false; setSaving(false) }
  }

  async function save() {
    const granted = (await navigator.storage?.persist?.().catch(() => false)) ?? false
    const t = new Date().toISOString()
    // body weight only: the home place keeps just the mat, the same as a new place in the settings (body weight is always available)
    const place: Location = bodyweightOnly ? { ...home, equipment: [{ token: 'mat' }] } : home
    await db.transaction('rw', [db.profile, db.limitations, db.locations, db.settings, db.weightEntries], async () => {
      await db.profile.put({ ...profile, updatedAt: t })
      if (weight != null) await db.weightEntries.put({ id: uid(), date: todayStr(), kg: weight, updatedAt: t }) // body weight is stored only in weightEntries
      await db.limitations.bulkPut(lims.map((l) => ({ ...l, updatedAt: t })))
      if (!(await db.locations.count())) await db.locations.bulkPut([{ ...place, updatedAt: t }, defaultGym()])
      else await db.locations.put({ ...place, updatedAt: t })
      await setSetting('persistGranted', granted)
      await setSetting('disclaimerAcceptedAt', t)
      await setSetting('welcomePending', true) // Today says once whether the storage is protected (this screen unmounts right away)
      await setSetting('onboardingDone', true)
    })
  }

  const steps = ['Vitaj', 'Profil', 'Obmedzenia', 'Vybavenie doma']
  return (
    <Page title={`Nastavenie: ${steps[step]}`}>
      <StepProgress step={step} total={steps.length} label="Postup nastavenia" />
      {step === 0 && (
        <>
          <Card>
            <p className="text-base font-medium">Aplikácia ti navrhne tréning podľa vybavenia a obmedzení, ktoré máš.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-base">
              <li>Zapisuješ v nej série, jedlo a telesnú hmotnosť.</li>
              <li>Všetky dáta ostávajú v tomto telefóne, bez účtu a bez servera.</li>
              <li>Funguje aj bez internetu.</li>
            </ul>
            <p className="mt-2 text-base">Údaje z úvodného nastavenia kedykoľvek zmeníš v časti Viac.</p>
          </Card>
          <Notice tone="warn">Aplikácia dáva všeobecné informácie o tréningu. Nie je to lekárska ani výživová rada, nediagnostikuje a nesľubuje nápravu. Pri bolesti cvičenie preruš a obráť sa na fyzioterapeuta alebo lekára. Výstupy generátora sú návrh, ktorý posúdiš ty.</Notice>
          <Toggle label="Rozumiem a súhlasím" checked={accepted} onChange={setAccepted} />
          <StepBar><Btn size="lg" className="flex-1" disabled={!accepted} onClick={() => setStep(1)}>Pokračovať</Btn></StepBar>
          {!accepted && <Muted>Najprv zapni Rozumiem a súhlasím.</Muted>}
        </>
      )}
      {step === 1 && (
        <>
          <Card className="space-y-3">
            <ChoiceChips label="Pohlavie" options={[['male', 'Muž'], ['female', 'Žena']] as const} value={profile.sex} onChange={(v) => setProfile({ ...profile, sex: v })} />
            <div className="grid grid-cols-3 gap-2">
              <Field label="Vek"><NumInput className="w-full" min={10} max={100} unit="rokov" value={profile.ageYears || null} onChange={(v) => setProfile({ ...profile, ageYears: v ?? 0 })} ariaLabel="Vek" /></Field>
              <Field label="Výška (cm)"><NumInput className="w-full" min={100} max={250} unit="cm" value={profile.heightCm || null} onChange={(v) => setProfile({ ...profile, heightCm: v ?? 0 })} ariaLabel="Výška v cm" /></Field>
              <Field label="Hmotnosť (kg)"><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" value={weight} onChange={setWeight} ariaLabel="Hmotnosť v kg" /></Field>
            </div>
            <ChoiceChips label="Koľkokrát týždenne chceš trénovať" options={[[2, '2'], [3, '3'], [4, '4']] as const} value={profile.plannedSessionsPerWeek} onChange={(n) => setProfile({ ...profile, plannedSessionsPerWeek: n })} hint="Môže sa to meniť z týždňa na týždeň. Dnes ukazuje, koľko tréningov máš tento týždeň za sebou." />
            <ActivityPicker value={profile.activityLevel} onChange={(v) => setProfile({ ...profile, activityLevel: v })} />
          </Card>
          {!profileOk && <Muted>Ešte vyplň: {listText(missing)}.</Muted>}
          <StepBar><Btn variant="secondary" size="lg" onClick={() => setStep(0)}>Späť</Btn><Btn size="lg" className="flex-1" disabled={!profileOk} onClick={() => setStep(2)}>Pokračovať</Btn></StepBar>
        </>
      )}
      {step === 2 && (
        <>
          <Card className="space-y-2">
            <CardTitle>Zápästie</CardTitle>
            <Toggle label="Neznesiem opierať sa o dlane na rovnej podlahe" hint="Kľuky na dlaniach, plank na dlaniach a podobné cviky sa nebudú ponúkať. Kľuky pôjdu len na podperách." checked={wrist.status === 'active'} onChange={(v) => setLim(wrist.id, { status: v ? 'active' : 'resolved' })} />
            {/* always shown (disabled without the limitation): ticking the box above must not move the pelvis choices under the finger */}
            <Toggle label="Kľak na štyroch na predlaktiach alebo päsťach zvládam" hint="Len pri obmedzení zápästia. Až potom sa ponúknu bird dog a mačka-krava." disabled={wrist.status !== 'active'} checked={wrist.status === 'active' && !!wrist.quadrupedOk} onChange={(v) => setLim(wrist.id, { quadrupedOk: v })} />
          </Card>
          <Card className="space-y-2">
            <CardTitle>Náklon panvy</CardTitle>
            <ChoiceChips label="Typ náklonu" value={pelvis.status === 'resolved' ? 'off' : pelvis.pelvicTiltType}
              options={[['unknown', 'Neviem'], ['anterior', 'Predný'], ['posterior', 'Zadný'], ['off', 'Nechcem sledovať']] as const}
              onChange={(v) => setLim(pelvis.id, v === 'off' ? { status: 'resolved' } : { status: 'active', pelvicTiltType: v })}
              hint="Ak typ nepoznáš (napríklad od fyzioterapeuta), zvoľ Neviem. Dostaneš všeobecný blok na trup a sedacie svaly." />
          </Card>
          <Notice>Sú to tvoje údaje, nie diagnózy. Aplikácia nesľubuje nápravu. Pri bolesti sa obráť na fyzioterapeuta alebo lekára.</Notice>
          <StepBar><Btn variant="secondary" size="lg" onClick={() => setStep(1)}>Späť</Btn><Btn size="lg" className="flex-1" onClick={() => setStep(3)}>Pokračovať</Btn></StepBar>
        </>
      )}
      {step === 3 && (
        <>
          <Card>
            <ChoiceChips label="S čím cvičíš doma" options={HOME_MODES} value={bodyweightOnly ? 'bodyweight' : 'equipment'} onChange={(v) => setBodyweightOnly(v === 'bodyweight')}
              hint={bodyweightOnly
                ? 'Doma ti aplikácia navrhne cviky s vlastnou váhou. Vybavenie doplníš kedykoľvek vo Viac > Miesta a vybavenie.'
                : 'Skontroluj vybavenie nižšie. Aplikácia ponúkne len váhy, ktoré z neho vieš zložiť. Ak ho nemáš alebo ho chceš zadať neskôr, zvoľ Len vlastná váha.'} />
          </Card>
          {!bodyweightOnly && <LocationEditor value={home} onChange={setHome} />}
          <Muted>Posilňovňa je predvyplnená bežným vybavením, upravíš ju vo Viac &gt; Miesta a vybavenie. Pri dokončení aplikácia požiada prehliadač, aby jej dáta nemazal pri nedostatku miesta.</Muted>
          <StepBar sticky><Btn variant="secondary" size="lg" onClick={() => setStep(2)}>Späť</Btn><Btn size="lg" className="flex-1" disabled={saving} onClick={finish}>Dokončiť</Btn></StepBar>
        </>
      )}
    </Page>
  )
}
