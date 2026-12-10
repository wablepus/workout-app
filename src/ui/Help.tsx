// Explanations of terms behind a "?" (written once here, the screens show only the short form).
// Content follows docs/02 (R03, R05) and what the app does with the values; no new training rules.
import { HelpButton } from './kit'

/** The reserve (RIR): what it means and how the app uses it. */
export function RirHelp() {
  return (
    <HelpButton title="Rezerva opakovaní" label="Čo je rezerva opakovaní">
      <p>Rezerva je počet opakovaní, ktoré by si na konci série ešte zvládol s dobrou technikou. Odborne sa volá RIR (repetitions in reserve).</p>
      <ul className="list-disc space-y-1 pl-5">
        <li><b>Rezerva 0:</b> ďalšie opakovanie by už nešlo (zlyhanie).</li>
        <li><b>Rezerva 2:</b> sériu končíš, keď by išli ešte asi dve opakovania.</li>
      </ul>
      <p>Pri ťažšej váhe (do 15 opakovaní) stačí rezerva 1 až 3, do zlyhania netreba. Pri ľahkej váhe (viac ako 15 opakovaní) choď bližšie k zlyhaniu, s rezervou 0 až 1.</p>
      <p>Odhad sa bežne mýli asi o jedno opakovanie, pri viac ako 12 opakovaniach je len orientačný.</p>
      <p className="text-sm text-slate-600 dark:text-slate-300">Zapísať rezervu je voliteľné. Keď ju zapíšeš, návrh na ďalší tréning ju zohľadní a série s rezervou 4 a viac sa v súhrne nepočítajú medzi série na sval.</p>
    </HelpButton>
  )
}

/** How the summary counts sets per muscle and volume. */
export function MuscleSetsHelp() {
  return (
    <HelpButton title="Série na sval" label="Ako sa počítajú série na sval">
      <p>Každá pracovná séria sa pripíše svalom, ktoré cvik zaťažuje: hlavnému svalu celá séria, pomocnému polovica. Preto môže byť súčet vyšší ako počet odcvičených sérií.</p>
      <p>Nepočítajú sa rozcvičkové série, výdrže, mobilita, cviky na kontrolu pohybu (napríklad dead bug) a série s rezervou 4 a viac.</p>
      <p className="text-sm text-slate-600 dark:text-slate-300">Objem je váha × opakovania, pri dvoch jednoručkách sa počítajú obe činky.</p>
    </HelpButton>
  )
}
