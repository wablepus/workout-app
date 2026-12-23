// First-run wizard: what the app does, profile, limitations, equipment, consent and persistent storage. Everything can be changed later.
// Personal data is not prefilled (the repository is public); entered values stay only on this phone.
// A 4-segment progress under the title; the step buttons follow the content (a sticky bottom bar on the long equipment step).
// The equipment can be skipped: the home place is then saved with body weight only and filled in later in the settings.
// The storage result is shown once on Today.
import { useEffect, useRef, useState } from 'react'
import { useApp } from '../../app/context'
import { db, setSetting } from '../../db/db'
import { defaultGym, defaultHome, defaultLimitations, defaultProfile } from '../../db/defaults'
import { getLang, switchLang, tr } from '../../core/i18n'
import { todayStr, uid } from '../../core/text'
import type { Limitation, Location, Profile } from '../../core/types'
import { WEIGHT_INPUT_KG } from '../../core/nutrition/types'
import { ActivityPicker } from '../ActivityPicker'
import { Btn, Card, CardTitle, ChoiceChips, Field, Muted, Notice, NumInput, Page, Toggle } from '../kit'
import { LocationEditor } from '../LocationEditor'
import { StepBar, StepProgress } from '../Wizard'

const HOME_MODES = [['equipment', tr('Zadať vybavenie', 'Enter equipment')], ['bodyweight', tr('Len vlastná váha', 'Bodyweight only')]] as const
/** "age, height and weight" */
const listText = (items: string[]): string => (items.length > 1 ? `${items.slice(0, -1).join(', ')}${tr(' a ', ' and ')}${items[items.length - 1]}` : items[0] ?? '')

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
  const missing = [!profile.sex && tr('pohlavie', 'sex'), profile.ageYears < 10 && tr('vek', 'age'), profile.heightCm < 100 && tr('výšku', 'height'), (weight == null || weight < WEIGHT_INPUT_KG.min) && tr('hmotnosť', 'weight')].filter((x): x is string => !!x)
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

  const steps = tr(['Vitaj', 'Profil', 'Obmedzenia', 'Vybavenie doma'], ['Welcome', 'Profile', 'Limitations', 'Home equipment'])
  return (
    <Page title={tr(`Nastavenie: ${steps[step]}`, `Setup: ${steps[step]}`)}>
      <StepProgress step={step} total={steps.length} label={tr('Postup nastavenia', 'Setup progress')} />
      {step === 0 && (
        <>
          {/* the other language, named in that language: a person who cannot read this screen can still find it */}
          <div className="-mb-2 flex justify-end"><Btn variant="ghost" size="sm" lang={getLang() === 'en' ? 'sk' : 'en'} onClick={() => switchLang(getLang() === 'en' ? 'sk' : 'en')}>{getLang() === 'en' ? 'Slovenčina' : 'English'}</Btn></div>{/* i18n-ok */}
          <Card>
            <p className="text-base font-medium">{tr('Aplikácia ti navrhne tréning podľa vybavenia a obmedzení, ktoré máš.', 'The app suggests a workout based on the equipment and limitations you have.')}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-base">
              <li>{tr('Zapisuješ v nej série, jedlo a telesnú hmotnosť.', 'You log sets, food and body weight in it.')}</li>
              <li>{tr('Všetky dáta ostávajú v tomto telefóne, bez účtu a bez servera.', 'All data stays on this phone, with no account and no server.')}</li>
              <li>{tr('Funguje aj bez internetu.', 'It also works without the internet.')}</li>
            </ul>
            <p className="mt-2 text-base">{tr('Údaje z úvodného nastavenia kedykoľvek zmeníš v časti Viac.', 'You can change what you enter during setup at any time in More.')}</p>
          </Card>
          <Notice tone="warn">{tr('Aplikácia dáva všeobecné informácie o tréningu. Nie je to lekárska ani výživová rada, nediagnostikuje a nesľubuje nápravu. Pri bolesti cvičenie preruš a obráť sa na fyzioterapeuta alebo lekára. Výstupy generátora sú návrh, ktorý posúdiš ty.', 'The app gives general information about training. It is not medical or dietary advice, it does not diagnose and does not promise to fix anything. If you feel pain, stop exercising and see a physiotherapist or a doctor. The generator\'s outputs are a suggestion for you to judge.')}</Notice>
          <Toggle label={tr('Rozumiem a súhlasím', 'I understand and agree')} checked={accepted} onChange={setAccepted} />
          <StepBar><Btn size="lg" className="flex-1" disabled={!accepted} onClick={() => setStep(1)}>{tr('Pokračovať', 'Continue')}</Btn></StepBar>
          {!accepted && <Muted>{tr('Najprv zapni Rozumiem a súhlasím.', 'First turn on I understand and agree.')}</Muted>}
        </>
      )}
      {step === 1 && (
        <>
          <Card className="space-y-3">
            <ChoiceChips label={tr('Pohlavie', 'Sex')} options={[['male', tr('Muž', 'Male')], ['female', tr('Žena', 'Female')]] as const} value={profile.sex} onChange={(v) => setProfile({ ...profile, sex: v })} />
            <div className="grid grid-cols-3 gap-2">
              <Field label={tr('Vek', 'Age')}><NumInput className="w-full" min={10} max={100} unit={tr('rokov', 'years')} value={profile.ageYears || null} onChange={(v) => setProfile({ ...profile, ageYears: v ?? 0 })} ariaLabel={tr('Vek', 'Age')} /></Field>
              <Field label={tr('Výška (cm)', 'Height (cm)')}><NumInput className="w-full" min={100} max={250} unit="cm" value={profile.heightCm || null} onChange={(v) => setProfile({ ...profile, heightCm: v ?? 0 })} ariaLabel={tr('Výška v cm', 'Height in cm')} /></Field>
              <Field label={tr('Hmotnosť (kg)', 'Weight (kg)')}><NumInput className="w-full" step={0.1} min={WEIGHT_INPUT_KG.min} max={WEIGHT_INPUT_KG.max} unit="kg" value={weight} onChange={setWeight} ariaLabel={tr('Hmotnosť v kg', 'Weight in kg')} /></Field>
            </div>
            <ChoiceChips label={tr('Koľkokrát týždenne chceš trénovať', 'How many times a week you want to train')} options={[[2, '2'], [3, '3'], [4, '4']] as const} value={profile.plannedSessionsPerWeek} onChange={(n) => setProfile({ ...profile, plannedSessionsPerWeek: n })} hint={tr('Môže sa to meniť z týždňa na týždeň. Dnes ukazuje, koľko tréningov máš tento týždeň za sebou.', 'It can change from week to week. Today shows how many workouts you have done this week.')} />
            <ActivityPicker value={profile.activityLevel} onChange={(v) => setProfile({ ...profile, activityLevel: v })} />
          </Card>
          {!profileOk && <Muted>{tr('Ešte vyplň:', 'Still to fill in:')} {listText(missing)}.</Muted>}
          <StepBar><Btn variant="secondary" size="lg" onClick={() => setStep(0)}>{tr('Späť', 'Back')}</Btn><Btn size="lg" className="flex-1" disabled={!profileOk} onClick={() => setStep(2)}>{tr('Pokračovať', 'Continue')}</Btn></StepBar>
        </>
      )}
      {step === 2 && (
        <>
          <Card className="space-y-2">
            <CardTitle>{tr('Zápästie', 'Wrist')}</CardTitle>
            <Toggle label={tr('Neznesiem opierať sa o dlane na rovnej podlahe', 'I cannot put weight on my palms on a flat floor')} hint={tr('Kľuky na dlaniach, plank na dlaniach a podobné cviky sa nebudú ponúkať. Kľuky pôjdu len na podperách.', 'Push-ups on the palms, a plank on the palms and similar exercises will not be offered. Push-ups will be done only on handles.')} checked={wrist.status === 'active'} onChange={(v) => setLim(wrist.id, { status: v ? 'active' : 'resolved' })} />
            {/* always shown (disabled without the limitation): ticking the box above must not move the pelvis choices under the finger */}
            <Toggle label={tr('Kľak na štyroch na predlaktiach alebo päsťach zvládam', 'I can kneel on all fours on my forearms or fists')} hint={tr('Len pri obmedzení zápästia. Až potom sa ponúknu bird dog a mačka-krava.', 'Only with the wrist limitation. Only then are the bird dog and cat-cow offered.')} disabled={wrist.status !== 'active'} checked={wrist.status === 'active' && !!wrist.quadrupedOk} onChange={(v) => setLim(wrist.id, { quadrupedOk: v })} />
          </Card>
          <Card className="space-y-2">
            <CardTitle>{tr('Náklon panvy', 'Pelvic tilt')}</CardTitle>
            <ChoiceChips label={tr('Typ náklonu', 'Type of tilt')} value={pelvis.status === 'resolved' ? 'off' : pelvis.pelvicTiltType}
              options={[['unknown', tr('Neviem', 'Not sure')], ['anterior', tr('Predný', 'Anterior')], ['posterior', tr('Zadný', 'Posterior')], ['off', tr('Nechcem sledovať', 'Do not track')]] as const}
              onChange={(v) => setLim(pelvis.id, v === 'off' ? { status: 'resolved' } : { status: 'active', pelvicTiltType: v })}
              hint={tr('Ak typ nepoznáš (napríklad od fyzioterapeuta), zvoľ Neviem. Dostaneš všeobecný blok na trup a sedacie svaly.', 'If you do not know the type (for example from a physiotherapist), choose Not sure. You get a general block for the core and glutes.')} />
          </Card>
          <Notice>{tr('Sú to tvoje údaje, nie diagnózy. Aplikácia nesľubuje nápravu. Pri bolesti sa obráť na fyzioterapeuta alebo lekára.', 'This is your own information, not a diagnosis. The app does not promise to fix anything. If you feel pain, see a physiotherapist or a doctor.')}</Notice>
          <StepBar><Btn variant="secondary" size="lg" onClick={() => setStep(1)}>{tr('Späť', 'Back')}</Btn><Btn size="lg" className="flex-1" onClick={() => setStep(3)}>{tr('Pokračovať', 'Continue')}</Btn></StepBar>
        </>
      )}
      {step === 3 && (
        <>
          <Card>
            <ChoiceChips label={tr('S čím cvičíš doma', 'What you train with at home')} options={HOME_MODES} value={bodyweightOnly ? 'bodyweight' : 'equipment'} onChange={(v) => setBodyweightOnly(v === 'bodyweight')}
              hint={bodyweightOnly
                ? tr('Doma ti aplikácia navrhne cviky s vlastnou váhou. Vybavenie doplníš kedykoľvek vo Viac > Miesta a vybavenie.', 'At home the app suggests bodyweight exercises. You can add equipment at any time in More > Places and equipment.')
                : tr('Skontroluj vybavenie nižšie. Aplikácia ponúkne len váhy, ktoré z neho vieš zložiť. Ak ho nemáš alebo ho chceš zadať neskôr, zvoľ Len vlastná váha.', 'Check the equipment below. The app offers only weights you can put together from it. If you have none or want to enter it later, choose Bodyweight only.')} />
          </Card>
          {!bodyweightOnly && <LocationEditor value={home} onChange={setHome} />}
          <Muted>{tr('Posilňovňa je predvyplnená bežným vybavením, upravíš ju vo Viac > Miesta a vybavenie. Pri dokončení aplikácia požiada prehliadač, aby jej dáta nemazal pri nedostatku miesta.', 'The gym is prefilled with common equipment, you can edit it in More > Places and equipment. When you finish, the app asks the browser not to delete its data when storage runs low.')}</Muted>
          <StepBar sticky><Btn variant="secondary" size="lg" onClick={() => setStep(2)}>{tr('Späť', 'Back')}</Btn><Btn size="lg" className="flex-1" disabled={saving} onClick={finish}>{tr('Dokončiť', 'Finish')}</Btn></StepBar>
        </>
      )}
    </Page>
  )
}
