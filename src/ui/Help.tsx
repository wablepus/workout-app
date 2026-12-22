// Explanations of terms behind a "?" (written once here, the screens show only the short form).
// Content follows docs/02 (R03, R05) and what the app does with the values; no new training rules.
import { HelpButton, Muted } from './kit'

/** The text about the reserve, shared by its own help and the help of the workout proposal. */
function RirText() {
  return (
    <>
      <p>Rezerva je počet opakovaní, ktoré by na konci série ešte išli s dobrou technikou. Odborne sa volá RIR (repetitions in reserve).</p>
      <ul className="list-disc space-y-1 pl-5">
        <li><b>Rezerva 0:</b> ďalšie opakovanie by už nešlo (zlyhanie).</li>
        <li><b>Rezerva 2:</b> sériu končíš, keď by išli ešte asi dve opakovania.</li>
      </ul>
      <p>Pri ťažšej váhe (do 15 opakovaní) stačí rezerva 1 až 3, do zlyhania netreba. Pri ľahkej váhe (viac ako 15 opakovaní) choď bližšie k zlyhaniu, s rezervou 0 až 1.</p>
      <p>Odhad sa bežne mýli asi o jedno opakovanie, pri viac ako 12 opakovaniach je len orientačný.</p>
      <p className="text-sm text-muted">Zapísať rezervu je voliteľné. Keď ju zapíšeš, návrh na ďalší tréning ju zohľadní a série s rezervou 4 a viac sa v súhrne nepočítajú medzi série na sval.</p>
    </>
  )
}

/** The reserve (RIR): what it means and how the app uses it. */
export function RirHelp() {
  return <HelpButton title="Rezerva opakovaní" label="Čo je rezerva opakovaní"><RirText /></HelpButton>
}

/** The workout proposal: how its time is estimated, a meal before it, the images offline and the reserve. */
export function PlanHelp({ budgetMin, workSec, mealHint, imagesReady, rir }: { budgetMin: number | null; workSec: number; mealHint?: string; imagesReady: boolean; rir: boolean }) {
  return (
    <HelpButton title="Ako čítať návrh" label="Ako čítať návrh tréningu">
      <h3 className="font-semibold">Čas</h3>
      <p>Čas je odhad: asi {workSec} s na sériu a k tomu prestávky. {budgetMin ? `Zadaný čas: ${budgetMin} min.` : 'Návrh je bez časového limitu.'}</p>
      {mealHint && <><h3 className="pt-1 font-semibold">Jedlo pred tréningom</h3><p>{mealHint}</p></>}
      {rir && <><h3 className="pt-1 font-semibold">Rezerva</h3><RirText /></>}
      {imagesReady && <Muted className="pt-1">Obrázky sú pripravené aj bez internetu.</Muted>}
    </HelpButton>
  )
}

/** What the corrective block is and is not. */
export function CorrectiveHelp() {
  return (
    <HelpButton title="Korekčný blok" label="Čo je korekčný blok">
      <p>Je to mobilita a posilnenie, nie oprava panvy. Pri bolesti sa obráť na fyzioterapeuta.</p>
    </HelpButton>
  )
}

/** How the summary compares a workout with the previous one. */
export function CompareHelp() {
  return (
    <HelpButton title="Oproti minulému tréningu" label="Ako sa porovnáva s minulým tréningom">
      <p>Porovnáva sa najlepšia séria: najvyššia váha a pri nej najviac opakovaní.</p>
    </HelpButton>
  )
}

/** Where the suggestion for the next workout comes from. */
export function NextTimeHelp() {
  return (
    <HelpButton title="Návrh na nabudúce" label="Ako vzniká návrh na nabudúce">
      <p>Keď vo všetkých sériách zvládneš horný okraj rozsahu, aplikácia nabudúce navrhne vyššiu váhu, a keď ťažšia nie je, ťažší variant alebo viac opakovaní.</p>
      <p>Je to návrh, rozhoduješ ty.</p>
    </HelpButton>
  )
}

/** How the summary counts sets per muscle and volume. */
export function MuscleSetsHelp() {
  return (
    <HelpButton title="Série na sval" label="Ako sa počítajú série na sval">
      <p>Každá pracovná séria sa pripíše svalom, ktoré cvik zaťažuje: hlavnému svalu celá séria, pomocnému polovica. Preto môže byť súčet vyšší ako počet odcvičených sérií.</p>
      <p>Nepočítajú sa rozcvičkové série, výdrže, mobilita, cviky na kontrolu pohybu (napríklad dead bug) a série s rezervou 4 a viac.</p>
      <p className="text-sm text-muted">Objem je váha × opakovania, pri dvoch jednoručkách sa počítajú obe činky.</p>
    </HelpButton>
  )
}
