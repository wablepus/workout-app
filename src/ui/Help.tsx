// Explanations of terms behind a "?" (written once here, the screens show only the short form).
// Content follows docs/02 (R03, R05) and what the app does with the values; no new training rules.
import { tr } from '../core/i18n'
import { HelpButton, Muted } from './kit'

/** The text about the reserve, shared by its own help and the help of the workout proposal. */
function RirText() {
  return (
    <>
      <p>{tr('Rezerva je počet opakovaní, ktoré by na konci série ešte išli s dobrou technikou. Odborne sa volá RIR (repetitions in reserve).', 'The reserve is the number of reps you could still do with good technique at the end of a set. The technical term is RIR (reps in reserve).')}</p>
      <ul className="list-disc space-y-1 pl-5">
        <li><b>{tr('Rezerva 0:', 'Reserve 0:')}</b> {tr('ďalšie opakovanie by už nešlo (zlyhanie).', 'you could not do another rep (failure).')}</li>
        <li><b>{tr('Rezerva 2:', 'Reserve 2:')}</b> {tr('sériu končíš, keď by išli ešte asi dve opakovania.', 'you end the set when you could still do about two more reps.')}</li>
      </ul>
      <p>{tr('Pri ťažšej váhe (do 15 opakovaní) stačí rezerva 1 až 3, do zlyhania netreba. Pri ľahkej váhe (viac ako 15 opakovaní) choď bližšie k zlyhaniu, s rezervou 0 až 1.', 'With a heavier weight (up to 15 reps) a reserve of 1 to 3 is enough, there is no need to go to failure. With a light weight (more than 15 reps) go closer to failure, with a reserve of 0 to 1.')}</p>
      <p>{tr('Odhad sa bežne mýli asi o jedno opakovanie, pri viac ako 12 opakovaniach je len orientačný.', 'The estimate is usually off by about one rep, above 12 reps it is only a rough guide.')}</p>
      <p className="text-sm text-muted">{tr('Zapísať rezervu je voliteľné. Keď ju zapíšeš, návrh na ďalší tréning ju zohľadní a série s rezervou 4 a viac sa v súhrne nepočítajú medzi série na sval.', 'Logging the reserve is optional. If you log it, the suggestion for the next workout takes it into account, and sets with a reserve of 4 or more are not counted as sets per muscle in the summary.')}</p>
    </>
  )
}

/** The reserve (RIR): what it means and how the app uses it. */
export function RirHelp() {
  return <HelpButton title={tr('Rezerva opakovaní', 'Reps in reserve')} label={tr('Čo je rezerva opakovaní', 'What are reps in reserve')}><RirText /></HelpButton>
}

/** The workout proposal: how its time is estimated, a meal before it, the images offline and the reserve. */
export function PlanHelp({ budgetMin, workSec, mealHint, imagesReady, rir }: { budgetMin: number | null; workSec: number; mealHint?: string; imagesReady: boolean; rir: boolean }) {
  return (
    <HelpButton title={tr('Ako čítať návrh', 'How to read the proposal')} label={tr('Ako čítať návrh tréningu', 'How to read the workout proposal')}>
      <h3 className="font-semibold">{tr('Čas', 'Time')}</h3>
      <p>{tr(`Čas je odhad: asi ${workSec} s na sériu a k tomu prestávky.`, `The time is an estimate: about ${workSec} s per set, plus the rests.`)} {budgetMin ? tr(`Zadaný čas: ${budgetMin} min.`, `Time entered: ${budgetMin} min.`) : tr('Návrh je bez časového limitu.', 'The proposal has no time limit.')}</p>
      {mealHint && <><h3 className="pt-1 font-semibold">{tr('Jedlo pred tréningom', 'Food before the workout')}</h3><p>{mealHint}</p></>}
      {rir && <><h3 className="pt-1 font-semibold">{tr('Rezerva', 'Reserve')}</h3><RirText /></>}
      {imagesReady && <Muted className="pt-1">{tr('Obrázky sú pripravené aj bez internetu.', 'The images are ready even without the internet.')}</Muted>}
    </HelpButton>
  )
}

/** What the corrective block is and is not. */
export function CorrectiveHelp() {
  return (
    <HelpButton title={tr('Korekčný blok', 'Corrective block')} label={tr('Čo je korekčný blok', 'What is the corrective block')}>
      <p>{tr('Je to mobilita a posilnenie, nie oprava panvy. Pri bolesti sa obráť na fyzioterapeuta.', 'It is mobility and strengthening, not a repair of the pelvis. If you feel pain, see a physiotherapist.')}</p>
    </HelpButton>
  )
}

/** How the summary compares a workout with the previous one. */
export function CompareHelp() {
  return (
    <HelpButton title={tr('Oproti minulému tréningu', 'Compared with last time')} label={tr('Ako sa porovnáva s minulým tréningom', 'How it is compared with the last workout')}>
      <p>{tr('Porovnáva sa najlepšia séria: najvyššia váha a pri nej najviac opakovaní.', 'The best set is compared: the highest weight and the most reps with it.')}</p>
    </HelpButton>
  )
}

/** Where the suggestion for the next workout comes from. */
export function NextTimeHelp() {
  return (
    <HelpButton title={tr('Návrh na nabudúce', 'Suggestion for next time')} label={tr('Ako vzniká návrh na nabudúce', 'How the suggestion for next time is made')}>
      <p>{tr('Keď vo všetkých sériách zvládneš horný okraj rozsahu, aplikácia nabudúce navrhne vyššiu váhu, a keď ťažšia nie je, ťažší variant alebo viac opakovaní.', 'When you reach the top of the range in all sets, the app suggests a higher weight next time, and if there is no heavier one, a harder variant or more reps.')}</p>
      <p>{tr('Je to návrh, rozhoduješ ty.', 'It is a suggestion, you decide.')}</p>
    </HelpButton>
  )
}

/** How the summary counts sets per muscle and volume. */
export function MuscleSetsHelp() {
  return (
    <HelpButton title={tr('Série na sval', 'Sets per muscle')} label={tr('Ako sa počítajú série na sval', 'How sets per muscle are counted')}>
      <p>{tr('Každá pracovná séria sa pripíše svalom, ktoré cvik zaťažuje: hlavnému svalu celá séria, pomocnému polovica. Preto môže byť súčet vyšší ako počet odcvičených sérií.', 'Each working set is credited to the muscles the exercise loads: a whole set to the main muscle, half to a supporting one. So the total can be higher than the number of sets done.')}</p>
      <p>{tr('Nepočítajú sa rozcvičkové série, výdrže, mobilita, cviky na kontrolu pohybu (napríklad dead bug) a série s rezervou 4 a viac.', 'Warm-up sets, holds, mobility, movement control exercises (for example the dead bug) and sets with a reserve of 4 or more are not counted.')}</p>
      <p className="text-sm text-muted">{tr('Objem je váha × opakovania, pri dvoch jednoručkách sa počítajú obe činky.', 'Volume is weight × reps, with two dumbbells both are counted.')}</p>
    </HelpButton>
  )
}
