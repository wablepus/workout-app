// What the app shows instead of a white screen. Two cases:
// - an unexpected error of a screen: the data in the database are untouched, a reload or going to Dnes helps;
// - stored data that cannot be reached (the database does not open, or a query of it fails while a screen is drawn): nothing can be
//   shown or saved, and the screen says so without promising that the data are safe, because the app cannot know that.
// The boundary is used twice: around the screens (App.tsx), and around the whole app with the provider of the app data (main.tsx),
// where the first queries of the database run. It needs nothing from the app context.
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { tr } from '../core/i18n'
import { storageDetail, storageFailure } from '../db/storageErrors'
import { storageDownText } from '../ui/errors'
import { Btn, Notice } from '../ui/kit'
import { Disclosure } from '../ui/Section'
import { nav } from './router'
import { storageAlert } from './storageAlert'

const Details = ({ text }: { text: string }) => (
  // the technical message is for whoever looks into the error, so it waits under "Podrobnosti"
  <Disclosure label={tr('Podrobnosti', 'Details')}>
    <p className="whitespace-pre-wrap break-words rounded-xl bg-well p-3 text-sm">{text}</p>
  </Disclosure>
)

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack)
    if (storageFailure(error)) storageAlert.silence() // the screen below says it for every query that fails from now on
  }
  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const storage = storageFailure(error)
    if (storage) {
      return (
        <div className="mx-auto max-w-xl space-y-3 p-6" role="alert">
          <h1 className="text-xl font-bold">{tr('Aplikácia sa nedostala k uloženým dátam', 'The app could not reach its stored data')}</h1>
          <p>{storageDownText(storage)}</p>
          {/* the natural "fix" of a broken web app is the one step that would destroy the data for good */}
          <Notice tone="warn">{tr('Nemaž dáta stránky v prehliadači: zmazali by sa aj tréningy, jedlá a váženia.', 'Do not clear the site data in the browser: that would delete the workouts, meals and weigh-ins too.')}</Notice>
          <Btn onClick={() => location.reload()}>{tr('Obnoviť', 'Reload')}</Btn>
          <Details text={storageDetail(error)} />
        </div>
      )
    }
    return (
      <div className="mx-auto max-w-xl space-y-3 p-6">
        <h1 className="text-xl font-bold">{tr('Niečo sa pokazilo', 'Something went wrong')}</h1>
        <p>{tr('Tvoje dáta ostali uložené. Obnov obrazovku alebo prejdi na Dnes.', 'Your data is still saved. Reload the screen or go to Today.')}</p>
        <div className="flex flex-wrap gap-2"><Btn onClick={() => location.reload()}>{tr('Obnoviť', 'Reload')}</Btn><Btn variant="secondary" onClick={() => { this.setState({ error: null }); nav('/') }}>{tr('Prejsť na Dnes', 'Go to Today')}</Btn></div>
        <Details text={error.message || tr('Chyba nemá popis.', 'The error has no description.')} />
      </div>
    )
  }
}
