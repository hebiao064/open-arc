import {
  desktopCapturer,
  dialog,
  type BaseWindow,
  type MediaAccessPermissionRequest,
  type MessageBoxOptions,
  type OpenExternalPermissionRequest,
  type Session
} from 'electron'

type RequestHandler = NonNullable<Parameters<Session['setPermissionRequestHandler']>[0]>
type Permission = Parameters<RequestHandler>[1]
type RequestDetails = Parameters<RequestHandler>[3]

/** Granted without asking, as Chrome does. */
const ALWAYS_ALLOWED = new Set<Permission>([
  'fullscreen',
  'clipboard-sanitized-write',
  'pointerLock',
  'keyboardLock',
  'screen-wake-lock',
  'persistent-storage',
  'background-sync'
])

/** Permissions we ask about, phrased to follow "<site> wants to …". Anything else is denied. */
const PROMPTS: Partial<Record<Permission, string>> = {
  geolocation: 'know your location',
  'geolocation-approximate': 'know your approximate location',
  notifications: 'show notifications',
  'clipboard-read': 'see text and images you copy',
  midi: 'use your MIDI devices',
  midiSysex: 'control and reprogram your MIDI devices',
  'idle-detection': 'know when you’re actively using this device',
  'window-management': 'manage windows on all your displays',
  'local-fonts': 'use the fonts installed on your computer',
  'storage-access': 'use cookies it saved on other sites',
  'top-level-storage-access': 'use cookies it saved on other sites'
}

export interface PermissionContext {
  window(): BaseWindow | null
  /** Saved decisions keyed by `${origin} ${permission}`; mutated in place. */
  decisions: () => Record<string, boolean>
  save(): void
}

function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return url
  }
}

function siteName(origin: string): string {
  try {
    return new URL(origin).host || origin
  } catch {
    return origin
  }
}

function mediaKeys(origin: string, types: string[]): string[] {
  const kinds = types.length ? types : ['audio', 'video']
  return kinds.map((kind) => `${origin} media:${kind}`)
}

function describeMedia(types: string[]): string {
  const video = types.includes('video')
  const audio = types.includes('audio')
  if (video && !audio) return 'use your camera'
  if (audio && !video) return 'use your microphone'
  return 'use your camera and microphone'
}

let queue: Promise<unknown> = Promise.resolve()

/** Runs prompts one at a time so dialogs don't stack. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}

async function ask(
  context: PermissionContext,
  message: string,
  options: { detail?: string; allow?: string; deny?: string; rememberable?: boolean } = {}
): Promise<{ allowed: boolean; remember: boolean }> {
  const rememberable = options.rememberable ?? true
  const box: MessageBoxOptions = {
    type: 'question',
    message,
    detail: options.detail,
    buttons: [options.allow ?? 'Allow', options.deny ?? 'Block'],
    defaultId: 0,
    cancelId: 1,
    ...(rememberable ? { checkboxLabel: 'Remember this decision', checkboxChecked: true } : {})
  }
  const window = context.window()
  const result = window ? await dialog.showMessageBox(window, box) : await dialog.showMessageBox(box)
  return { allowed: result.response === 0, remember: rememberable && result.checkboxChecked }
}

/** Asks before a site uses the camera, location, notifications and similar powerful features. */
export function installPermissions(session: Session, context: PermissionContext): void {
  session.setPermissionRequestHandler((webContents, permission, callback, details: RequestDetails) => {
    if (ALWAYS_ALLOWED.has(permission)) return callback(true)
    const origin = originOf(details.requestingUrl || webContents.getURL())

    if (permission === 'openExternal') {
      const url = (details as OpenExternalPermissionRequest).externalURL ?? ''
      const scheme = url.split(':')[0]
      void enqueue(() =>
        ask(context, `${siteName(origin)} wants to open a “${scheme}” link in another app`, {
          detail: url,
          allow: 'Open',
          deny: 'Cancel',
          rememberable: false
        })
      ).then(({ allowed }) => callback(allowed))
      return
    }

    let keys: string[]
    let what: string | undefined
    if (permission === 'media') {
      const types = (details as MediaAccessPermissionRequest).mediaTypes ?? []
      keys = mediaKeys(origin, types)
      what = describeMedia(types)
    } else {
      keys = [`${origin} ${permission}`]
      what = PROMPTS[permission]
    }
    if (!what) return callback(false)

    const decisions = context.decisions()
    if (keys.every((key) => key in decisions)) return callback(keys.every((key) => decisions[key]))

    void enqueue(() => ask(context, `${siteName(origin)} wants to ${what}`)).then(({ allowed, remember }) => {
      if (remember) {
        for (const key of keys) context.decisions()[key] = allowed
        context.save()
      }
      callback(allowed)
    })
  })

  // Sites check before they request; answering "granted" only for saved decisions makes them ask.
  session.setPermissionCheckHandler((_webContents, permission, requestingOrigin, details) => {
    if (ALWAYS_ALLOWED.has(permission)) return true
    const origin = originOf(requestingOrigin)
    const decisions = context.decisions()
    if (permission === 'media') {
      const kind = details.mediaType
      return kind === 'audio' || kind === 'video' ? decisions[`${origin} media:${kind}`] === true : false
    }
    return decisions[`${origin} ${permission}`] === true
  })

  // Screen sharing. On recent macOS the system picker handles this; the callback is the fallback.
  session.setDisplayMediaRequestHandler(
    (request, callback) => {
      void enqueue(async () => {
        const origin = originOf(request.securityOrigin ?? request.frame?.url ?? '')
        const { allowed } = await ask(context, `${siteName(origin)} wants to share your screen`, {
          detail: 'Your main display will be shared.',
          allow: 'Share',
          deny: 'Cancel',
          rememberable: false
        })
        if (!allowed) return callback({})
        const [screen] = await desktopCapturer.getSources({ types: ['screen'] })
        callback(screen ? { video: screen } : {})
      })
    },
    { useSystemPicker: true }
  )
}
