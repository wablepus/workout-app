// The alert for a storage failure that no screen reported (storageAlert.ts). It stays over whatever is on the screen until it is
// closed: the change it speaks of may be lost, so it must not pass unnoticed. Rendered next to the app root, like a sheet, so an
// alert that comes while a sheet is open can still be read and closed. It needs nothing from the app context.
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { tr } from '../core/i18n'
import { storageAlertText } from '../ui/errors'
import { Btn, Notice } from '../ui/kit'
import { storageAlert } from './storageAlert'

export function StorageAlertBar() {
  const alert = useSyncExternalStore(storageAlert.subscribe, storageAlert.get, storageAlert.get)
  if (!alert) return null
  return createPortal(
    // above a sheet and its scrim; only the notice itself takes taps, the strip beside it lets them through
    <div role="alert" className="pointer-events-none fixed inset-x-0 top-0 z-60 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))]">
      <div className="pointer-events-auto mx-auto max-w-xl rounded-xl shadow-float">
        <Notice tone="danger">
          <div className="flex items-start gap-2">
            <span className="min-w-0 flex-1 break-words">
              {storageAlertText(alert.kind)}
              <span className="mt-1 block break-words">{tr('Podrobnosť:', 'Details:')} {alert.detail}</span>
            </span>
            <Btn variant="ghost" size="sm" className="-my-2 -mr-2 shrink-0" onClick={() => storageAlert.clear()}>{tr('Zavrieť', 'Close')}</Btn>
          </div>
        </Notice>
      </div>
    </div>,
    document.body,
  )
}
