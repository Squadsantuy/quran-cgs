// Ajakan memasang aplikasi sebagai PWA — khusus peramban web.
//
// Tampilan kartu tetap sama (`.play-cta-card`), namun tombol "Pasang" sekarang memanggil
// dialog/panduan pemasangan PWA dari `../services/install.js` (bukan lagi ke Play Store).
// Tidak pernah muncul di dalam APK Capacitor, di aplikasi yang dibuka dari Play (TWA),
// atau di PWA yang sudah dipasang (standalone).
import { APP } from '../config.js'
import { icon } from './icons.js'
import { isNativePlatform } from '../services/platform.js'
import { installApp, installCopy } from '../services/install.js'

/** Irama kemunculan: sekali tiap 30 detik. */
export const PLAY_CTA_EVERY_MS = 30_000
/** Lama kartu bertahan sebelum turun sendiri. */
export const PLAY_CTA_VISIBLE_MS = 15_000
/** Kemunculan pertama tidak perlu menunggu satu putaran penuh. */
export const PLAY_CTA_FIRST_MS = 5_000
/** Jeda setelah pengguna menutupnya sendiri. */
export const PLAY_CTA_SNOOZE_MS = 2 * 60_000
// Kunci versi baru agar jeda dari skrip lama tidak ikut terbawa.
const SNOOZE_KEY = 'quranku:pwa-cta-snooze:v1'
const SNOOZE_MAX_MS = PLAY_CTA_SNOOZE_MS * 6

export function playCtaEligible({ native = false, twa = false, standalone = false } = {}) {
  return !native && !twa && !standalone
}

export function isPlayWrapper(
  referrer = typeof document !== 'undefined' ? document.referrer : '',
  packageId = APP.packageId
) {
  const paket = /^android-app:\/\/([^/?#]+)/i.exec(String(referrer || '').trim())
  return Boolean(paket) && paket[1].toLowerCase() === String(packageId).toLowerCase()
}

// Dipertahankan untuk kompatibilitas jika ada file lain yang masih meng-import fungsi ini.
export function installHref() {
  return location.origin + '/'
}

const isStandaloneMode = () => {
  try {
    return (
      (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
      window.navigator?.standalone === true
    )
  } catch {
    return false
  }
}

export function playCtaStatus() {
  const native = isNativePlatform()
  const twa = isPlayWrapper()
  const standalone = isStandaloneMode()
  const eligible = playCtaEligible({ native, twa, standalone })
  const reason = native
    ? 'sedang berjalan sebagai APK Capacitor (bukan peramban)'
    : twa
      ? 'dibuka dari aplikasi (TWA)'
      : standalone
        ? 'PWA sudah terpasang (mode standalone)'
        : 'peramban web'
  return {
    native,
    twa,
    standalone,
    eligible,
    reason,
    snoozedForMs: Math.max(0, snoozedUntil() - Date.now()),
    everyMs: PLAY_CTA_EVERY_MS,
    visibleMs: PLAY_CTA_VISIBLE_MS
  }
}

function snoozedUntil() {
  try {
    const sampai = Number(sessionStorage.getItem(SNOOZE_KEY) || 0)
    return Math.min(sampai, Date.now() + SNOOZE_MAX_MS)
  } catch {
    return 0
  }
}

function snooze(ms) {
  try {
    sessionStorage.setItem(SNOOZE_KEY, String(Date.now() + ms))
  } catch {}
}

function markup() {
  const copy = installCopy()
  return `
    <div class="play-cta-card">
      <span class="play-cta-sheen" aria-hidden="true"></span>
      <img class="play-cta-icon" src="/icons/icon-192-v2.png" alt="" width="56" height="56" decoding="async" aria-hidden="true" />
      <div class="play-cta-text">
        <p class="play-cta-eyebrow">Aplikasi Web (PWA)</p>
        <strong>QuranKu — Al-Qur'an digital</strong>
        <p>Bacaan, murottal, dan pengingat salat dalam satu aplikasi. Tanpa akun, tanpa iklan.</p>
      </div>
      <div class="play-cta-actions">
        <button type="button" class="play-cta-open" data-play-cta-open aria-label="${copy.label}">${icon('download')}<span>${copy.action}</span></button>
        <button type="button" class="play-cta-close" data-play-cta-close aria-label="Tutup ajakan pasang PWA">${icon('close')}</button>
      </div>
    </div>`
}

export function initPlayCta(options = {}) {
  const every = Number(options.every) > 0 ? Number(options.every) : PLAY_CTA_EVERY_MS
  const visibleFor = Number(options.visibleFor) > 0 ? Number(options.visibleFor) : PLAY_CTA_VISIBLE_MS
  const snoozeFor = Number(options.snoozeFor) >= 0 ? Number(options.snoozeFor) : PLAY_CTA_SNOOZE_MS
  if (typeof document === 'undefined' || !document.body) return null
  if (!playCtaEligible({ native: isNativePlatform(), twa: isPlayWrapper(), standalone: isStandaloneMode() })) return null

  let card = null
  let hideTimer = 0
  let nudgeTimer = 0
  let lastShownAt = 0

  const busy = () => document.body.classList.contains('sheet-open') || document.visibilityState === 'hidden'

  const hide = () => {
    clearTimeout(hideTimer)
    if (card) card.classList.remove('show')
  }

  const mount = () => {
    if (card && card.isConnected) return card
    card = document.createElement('aside')
    card.id = 'play-cta'
    card.className = 'play-cta'
    card.setAttribute('role', 'complementary')
    card.setAttribute('aria-label', 'Ajakan memasang aplikasi web QuranKu (PWA)')
    card.innerHTML = markup()
    card.querySelector('[data-play-cta-close]').addEventListener('click', () => {
      hide()
      snooze(snoozeFor)
    })
    card.querySelector('[data-play-cta-open]').addEventListener('click', async () => {
      hide()
      const hasil = await installApp()
      if (hasil === 'accepted') {
        snooze(snoozeFor * 6)
      } else {
        snooze(snoozeFor)
      }
    })
    document.body.appendChild(card)
    return card
  }

  const show = () => {
    if (snoozedUntil() > Date.now() || busy()) return false
    lastShownAt = Date.now()
    const el = mount()
    requestAnimationFrame(() => el.classList.add('show'))
    clearTimeout(hideTimer)
    if (visibleFor > 0) hideTimer = setTimeout(hide, visibleFor)
    return true
  }

  const stop = () => {
    clearTimeout(firstTimer)
    clearTimeout(nudgeTimer)
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('pageshow', nudge)
    document.removeEventListener('pointerdown', nudge)
    document.removeEventListener('keydown', nudge)
    hide()
    if (card) card.remove()
    card = null
  }

  function nudge() {
    if (document.visibilityState === 'hidden') return
    if (Date.now() - lastShownAt < 10_000) return
    clearTimeout(nudgeTimer)
    nudgeTimer = setTimeout(show, 350)
  }

  function onVisible() {
    if (document.visibilityState === 'visible') nudge()
  }

  const firstTimer = setTimeout(show, PLAY_CTA_FIRST_MS)
  const timer = setInterval(show, every)
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('pageshow', nudge)
  document.addEventListener('pointerdown', nudge, { passive: true })
  document.addEventListener('keydown', nudge)
  return {
    show,
    hide,
    stop,
    get visible() {
      return Boolean(card && card.classList.contains('show'))
    }
  }
}

export function startPlayCta() {
  let ctl = null
  try {
    ctl = initPlayCta()
  } catch (err) {
    ctl = null
    if (typeof console !== 'undefined') console.warn('[pwa-cta] gagal dipasang:', err)
  }
  if (typeof console !== 'undefined' && console.info) {
    const st = playCtaStatus()
    if (ctl) console.info('[pwa-cta] aktif — tiap', PLAY_CTA_EVERY_MS / 1000, 'dtk; periksa: playCta.status()')
    else console.info('[pwa-cta] tidak ditampilkan —', st.reason)
  }
  if (typeof window !== 'undefined') {
    window.playCta = {
      status: playCtaStatus,
      show: () => (ctl ? ctl.show() : (window.playCta.retry(), false)),
      hide: () => ctl && ctl.hide(),
      retry: () => {
        ctl = initPlayCta()
        return Boolean(ctl)
      },
      get visible() {
        return Boolean(ctl && ctl.visible)
      }
    }
  }
  return ctl
}
