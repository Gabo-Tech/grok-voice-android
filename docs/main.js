/* Landing languages. The switch and the home-page redirect both read GV_LANGS.
   Ship a language by setting available: true, adding GV_UI[htmlLang],
   the page at path, and the hreflang links. Keys match <html lang>.
   The English home page loads this file from the head, so a redirect
   runs before the body paints. */
const GV_LANG_KEY = "gv-lang";
const GV_THEME_KEY = "gv-theme";

const GV_LANGS = [
  { id: "en", htmlLang: "en", hreflang: "en", name: "English", path: "/", available: true },
  { id: "es", htmlLang: "es", hreflang: "es", name: "Español", path: "/es/", available: true },
  { id: "de", htmlLang: "de-CH", hreflang: "de-CH", name: "Deutsch", path: "/de/", available: true },
  { id: "nl", htmlLang: "nl", hreflang: "nl", name: "Nederlands", path: "/nl/", available: true },
  { id: "ca", htmlLang: "ca-ES-valencia", hreflang: "ca-ES-valencia", name: "Valencià", path: "/va/", available: true },
  { id: "it", htmlLang: "it", hreflang: "it", name: "Italiano", path: "/it/", available: true },
  { id: "pt", htmlLang: "pt-BR", hreflang: "pt-BR", name: "Português", path: "/pt/", available: true },
];

const GV_UI = {
  en: {
    language: "Language",
    themeLight: "Switch to light mode",
    themeDark: "Switch to dark mode",
    play: "Play",
    pause: "Pause",
    mute: "Mute",
    unmute: "Unmute",
    playIntro: "Play the introduction",
    pauseIntro: "Pause the introduction",
    muteIntro: "Mute the introduction",
    unmuteIntro: "Unmute the introduction",
    copied: "Copied.",
    copyFail: "Select the command and copy it.",
    phUpcomingTitle: "Groki launches on Product\u00A0Hunt",
    phLiveTitle: "We're live, upvote us",
    phUpcomingCta: "Get notified on Product Hunt",
    phLiveCta: "Upvote on Product Hunt",
    close: "Close",
    maybeLater: "Maybe later",
    days: "Days",
    hours: "Hours",
    minutes: "Minutes",
  },
  es: {
    language: "Idioma",
    themeLight: "Cambiar al modo claro",
    themeDark: "Cambiar al modo oscuro",
    play: "Reproducir",
    pause: "Pausar",
    mute: "Silenciar",
    unmute: "Activar sonido",
    playIntro: "Reproducir la introducción",
    pauseIntro: "Pausar la introducción",
    muteIntro: "Silenciar la introducción",
    unmuteIntro: "Activar el sonido de la introducción",
    copied: "Copiado.",
    copyFail: "Selecciona el comando y cópialo.",
    phUpcomingTitle: "Groki se estrena en Product\u00A0Hunt",
    phLiveTitle: "Ya estamos en vivo: danos tu voto",
    phUpcomingCta: "Avísame en Product Hunt",
    phLiveCta: "Votar en Product Hunt",
    close: "Cerrar",
    maybeLater: "Ahora no",
    days: "Días",
    hours: "Horas",
    minutes: "Minutos",
  },
  "de-CH": {
    language: "Sprache",
    themeLight: "Zum hellen Modus wechseln",
    themeDark: "Zum dunklen Modus wechseln",
    play: "Wiedergeben",
    pause: "Pause",
    mute: "Stumm",
    unmute: "Ton an",
    playIntro: "Einleitung wiedergeben",
    pauseIntro: "Einleitung pausieren",
    muteIntro: "Einleitung stummschalten",
    unmuteIntro: "Ton der Einleitung einschalten",
    copied: "Kopiert.",
    copyFail: "Markiere den Befehl und kopiere ihn.",
    phUpcomingTitle: "Groki startet auf Product\u00A0Hunt",
    phLiveTitle: "Wir sind live, gib uns deine Stimme",
    phUpcomingCta: "Benachrichtigung auf Product Hunt",
    phLiveCta: "Auf Product Hunt abstimmen",
    close: "Schliessen",
    maybeLater: "Später",
    days: "Tage",
    hours: "Stunden",
    minutes: "Minuten",
  },
  nl: {
    language: "Taal",
    themeLight: "Naar de lichte modus",
    themeDark: "Naar de donkere modus",
    play: "Afspelen",
    pause: "Pauzeren",
    mute: "Dempen",
    unmute: "Geluid aan",
    playIntro: "Intro afspelen",
    pauseIntro: "Intro pauzeren",
    muteIntro: "Intro dempen",
    unmuteIntro: "Geluid van de intro aanzetten",
    copied: "Gekopieerd.",
    copyFail: "Selecteer het commando en kopieer het.",
    phUpcomingTitle: "Groki lanceert op Product\u00A0Hunt",
    phLiveTitle: "We zijn live, geef ons je stem",
    phUpcomingCta: "Laat het me weten op Product Hunt",
    phLiveCta: "Stem op Product Hunt",
    close: "Sluiten",
    maybeLater: "Later",
    days: "Dagen",
    hours: "Uren",
    minutes: "Minuten",
  },
  "ca-ES-valencia": {
    language: "Llengua",
    themeLight: "Canviar al mode clar",
    themeDark: "Canviar al mode fosc",
    play: "Reproduir",
    pause: "Pausa",
    mute: "Silencia",
    unmute: "Activa el so",
    playIntro: "Reproduir la introducció",
    pauseIntro: "Pausar la introducció",
    muteIntro: "Silenciar la introducció",
    unmuteIntro: "Activar el so de la introducció",
    copied: "Copiat.",
    copyFail: "Selecciona l’ordre i copia’l.",
    phUpcomingTitle: "Groki s’estrena a Product\u00A0Hunt",
    phLiveTitle: "Ja estem en directe: dona’ns el teu vot",
    phUpcomingCta: "Avisa’m a Product Hunt",
    phLiveCta: "Vota a Product Hunt",
    close: "Tanca",
    maybeLater: "Ara no",
    days: "Dies",
    hours: "Hores",
    minutes: "Minuts",
  },
  it: {
    language: "Lingua",
    themeLight: "Passa alla modalità chiara",
    themeDark: "Passa alla modalità scura",
    play: "Riproduci",
    pause: "Pausa",
    mute: "Silenzia",
    unmute: "Attiva audio",
    playIntro: "Riproduci l’introduzione",
    pauseIntro: "Metti in pausa l’introduzione",
    muteIntro: "Silenzia l’introduzione",
    unmuteIntro: "Attiva l’audio dell’introduzione",
    copied: "Copiato.",
    copyFail: "Seleziona il comando e copialo.",
    phUpcomingTitle: "Groki arriva su Product\u00A0Hunt",
    phLiveTitle: "Siamo online, dacci il tuo voto",
    phUpcomingCta: "Avvisami su Product Hunt",
    phLiveCta: "Vota su Product Hunt",
    close: "Chiudi",
    maybeLater: "Più tardi",
    days: "Giorni",
    hours: "Ore",
    minutes: "Minuti",
  },
  "pt-BR": {
    language: "Idioma",
    themeLight: "Mudar para o modo claro",
    themeDark: "Mudar para o modo escuro",
    play: "Reproduzir",
    pause: "Pausar",
    mute: "Silenciar",
    unmute: "Ativar som",
    playIntro: "Reproduzir a introdução",
    pauseIntro: "Pausar a introdução",
    muteIntro: "Silenciar a introdução",
    unmuteIntro: "Ativar o som da introdução",
    copied: "Copiado.",
    copyFail: "Selecione o comando e copie.",
    phUpcomingTitle: "O Groki estreia no Product\u00A0Hunt",
    phLiveTitle: "Estamos no ar: deixe o seu voto",
    phUpcomingCta: "Avise-me no Product Hunt",
    phLiveCta: "Votar no Product Hunt",
    close: "Fechar",
    maybeLater: "Agora não",
    days: "Dias",
    hours: "Horas",
    minutes: "Minutos",
  },
};

function gvTag(value) {
  return String(value || "").toLowerCase();
}

function gvMatches(lang, tag) {
  return tag === lang.id || tag.startsWith(`${lang.id}-`);
}

function gvUi() {
  const tag = document.documentElement.lang || "en";
  if (GV_UI[tag]) return GV_UI[tag];
  const lower = tag.toLowerCase();
  const exact = Object.keys(GV_UI).find((key) => key.toLowerCase() === lower);
  if (exact) return GV_UI[exact];
  const base = lower.split("-")[0];
  const alias = { de: "de-CH", pt: "pt-BR", ca: "ca-ES-valencia" }[base];
  return GV_UI[base] || (alias && GV_UI[alias]) || GV_UI.en;
}

function gvLabel(key, node) {
  const fromNode = node?.dataset?.[key];
  if (fromNode) return fromNode;
  const ui = gvUi();
  return ui[key] ?? GV_UI.en[key] ?? "";
}

function gvIsBot() {
  if (navigator.webdriver) return true;
  const ua = navigator.userAgent || "";
  return /googlebot|bingbot|bingpreview|duckduckbot|baiduspider|yandex(?:bot|images)|slurp|facebookexternalhit|embedly|facebot|twitterbot|linkedinbot|pinterestbot|redditbot|applebot|petalbot|bytespider|semrushbot|ahrefsbot|mj12bot|dotbot|qwantify|ia_archiver|crawler|spider|\bbot\b/i.test(ua);
}

/* First supported language in navigator.languages.
   en stays. A shipped language redirects. A known language that is not
   shipped yet stays, so de does not fall through to es. Anything else
   is skipped until a known tag appears. */
function gvPickRedirect(languages) {
  const list = languages && languages.length ? languages : [];
  for (let i = 0; i < list.length; i += 1) {
    const tag = gvTag(list[i]);
    if (!tag) continue;
    const known = GV_LANGS.find((lang) => gvMatches(lang, tag));
    if (!known) continue;
    if (known.id === "en" || !known.available) return null;
    return known;
  }
  return null;
}

function gvIsEnglishHome() {
  const path = location.pathname;
  return path === "/" || path === "/index.html";
}

function gvMaybeRedirectHome() {
  if (!gvIsEnglishHome() || gvIsBot()) return;
  try {
    const params = new URLSearchParams(location.search);
    if (params.get("lang") === "en") return;
    if (localStorage.getItem(GV_LANG_KEY)) return;
  } catch {
    return;
  }
  const list = navigator.languages && navigator.languages.length
    ? navigator.languages
    : [navigator.language || ""];
  const route = gvPickRedirect(list);
  if (!route) return;
  location.replace(route.path + location.search + location.hash);
}

gvMaybeRedirectHome();

function gvCurrentLang() {
  const tag = gvTag(document.documentElement.lang || "en");
  return (
    GV_LANGS.find((lang) => lang.htmlLang.toLowerCase() === tag) ||
    GV_LANGS.find((lang) => gvMatches(lang, tag)) ||
    GV_LANGS[0]
  );
}

/* Theme. Dark is the default. A saved "light" choice sets
   data-theme="light" on <html>; the head script does that before paint,
   and styles.css swaps the tokens. */
function gvTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function gvSyncTheme() {
  const theme = gvTheme();
  const ui = gvUi();
  const label = theme === "light"
    ? (ui.themeDark || GV_UI.en.themeDark)
    : (ui.themeLight || GV_UI.en.themeLight);
  document.querySelectorAll(".theme-toggle").forEach((button) => {
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
  });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", getComputedStyle(document.body).backgroundColor);
}

function mountThemeToggle() {
  gvSyncTheme();
  document.querySelectorAll(".theme-toggle").forEach((button) => {
    button.addEventListener("click", () => {
      const next = gvTheme() === "light" ? "dark" : "light";
      if (next === "light") document.documentElement.dataset.theme = "light";
      else document.documentElement.removeAttribute("data-theme");
      try {
        localStorage.setItem(GV_THEME_KEY, next);
      } catch {
        /* the switch still works for this page */
      }
      gvSyncTheme();
    });
  });
}

function mountLangSwitch() {
  const root = document.querySelector(".lang");
  const menu = root?.querySelector(".lang-menu");
  const toggle = root?.querySelector(".lang-toggle");
  const current = root?.querySelector(".lang-current");
  if (!root || !menu || !toggle) return;

  const active = gvCurrentLang();
  const ui = gvUi();
  if (current) current.textContent = active.name;
  toggle.setAttribute("aria-label", `${ui.language}: ${active.name}`);

  menu.replaceChildren();
  GV_LANGS.filter((lang) => lang.available).forEach((lang) => {
    const item = document.createElement("li");
    item.setAttribute("role", "none");
    const link = document.createElement("a");
    link.href = lang.path;
    link.lang = lang.htmlLang;
    link.hreflang = lang.hreflang;
    link.dataset.lang = lang.id;
    link.textContent = lang.name;
    link.setAttribute("role", "menuitem");
    if (lang.id === active.id) link.setAttribute("aria-current", "page");
    item.append(link);
    menu.append(item);
  });

  function closeLang() {
    menu.hidden = true;
    root.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
  }

  function openLang() {
    menu.hidden = false;
    root.classList.add("is-open");
    toggle.setAttribute("aria-expanded", "true");
    const selected = menu.querySelector("[aria-current='page']") || menu.querySelector("a");
    selected?.focus();
  }

  toggle.addEventListener("click", (event) => {
    event.stopPropagation();
    if (menu.hidden) openLang();
    else closeLang();
  });

  menu.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-lang]");
    if (!link) return;
    try {
      localStorage.setItem(GV_LANG_KEY, link.dataset.lang);
    } catch {
      /* the link still navigates */
    }
  });

  menu.addEventListener("keydown", (event) => {
    const items = [...menu.querySelectorAll("a")];
    if (!items.length) return;
    const index = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? index + 1 : index - 1;
      items[(next + items.length) % items.length].focus();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeLang();
      toggle.focus();
    }
  });

  document.addEventListener("click", (event) => {
    if (!root.contains(event.target)) closeLang();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) closeLang();
  });
}

function boot() {
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector("#site-nav");

  toggle?.addEventListener("click", () => {
    const open = nav?.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
  });

  nav?.addEventListener("click", (event) => {
    if (!event.target.closest("a")) return;
    nav.classList.remove("is-open");
    toggle?.setAttribute("aria-expanded", "false");
  });

  mountLangSwitch();
  mountThemeToggle();

  const copy = document.querySelector("#copy-cmd");
  const command = document.querySelector("#install-cmd");
  const status = document.querySelector("#copy-status");

  copy?.addEventListener("click", async () => {
    const text = command?.textContent?.trim() ?? "";
    try {
      await navigator.clipboard.writeText(text);
      if (status) status.textContent = gvLabel("copied");
    } catch {
      if (status) status.textContent = gvLabel("copyFail");
    }
  });

  const reduceMotion = document.documentElement.classList.contains("reduce-motion");

  function mountClip(video) {
    if (video.dataset.poster && !video.getAttribute("poster")) video.poster = video.dataset.poster;
    if (video.dataset.ready === "1") return;
    video.dataset.ready = "1";
    if (video.querySelector("source[src]")) return;
    const webm = video.dataset.webm;
    const mp4 = video.dataset.mp4;
    if (webm) {
      const source = document.createElement("source");
      source.src = webm;
      source.type = "video/webm";
      video.appendChild(source);
    }
    if (mp4) {
      const source = document.createElement("source");
      source.src = mp4;
      source.type = "video/mp4";
      video.appendChild(source);
    }
    video.load();
  }

  function showPlaying(video, playing) {
    const screen = video.closest(".phone-screen");
    const button = screen?.querySelector(".play-toggle");
    if (!button) return;
    button.textContent = playing ? gvLabel("pause", button) : gvLabel("play", button);
    const aria = playing ? button.dataset.pauseLabel : button.dataset.playLabel;
    if (aria) button.setAttribute("aria-label", aria);
    button.setAttribute("aria-pressed", playing ? "true" : "false");
  }

  document.querySelectorAll("video.demo").forEach((video) => {
    const screen = video.closest(".phone-screen");
    const button = screen?.querySelector(".play-toggle");

    video.addEventListener("playing", () => {
      video.closest(".phone-screen")?.classList.add("is-playing");
    });

    button?.addEventListener("click", () => {
      if (video.dataset.ready === "1" && !video.paused) {
        video.pause();
        showPlaying(video, false);
        return;
      }
      mountClip(video);
      video.play().then(() => showPlaying(video, true)).catch(() => showPlaying(video, false));
    });

    if (reduceMotion) {
      video.autoplay = false;
      video.removeAttribute("autoplay");
      video.pause();
      return;
    }

    const watch = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          if (!video.paused) video.pause();
          return;
        }
        mountClip(video);
        video.play().catch(() => {});
      });
    }, { rootMargin: "160px 0px" });
    watch.observe(video);
  });

  const intro = document.querySelector("#intro-film");

  function bindIntro(video) {
    const frame = video.closest(".intro-frame");
    const sound = frame?.querySelector(".sound-toggle");
    const play = frame?.querySelector(".play-toggle");
    if (!frame || !sound) return;
    let seekToken = 0;

    function syncSound() {
      const on = !video.muted;
      sound.textContent = on ? gvLabel("mute", sound) : gvLabel("unmute", sound);
      sound.setAttribute("aria-pressed", on ? "true" : "false");
      sound.setAttribute("aria-label", on ? gvLabel("muteIntro", sound) : gvLabel("unmuteIntro", sound));
    }

    function syncPlay() {
      if (!play) return;
      const playing = !video.paused && !video.ended;
      play.textContent = playing ? gvLabel("pause", play) : gvLabel("play", play);
      play.setAttribute("aria-pressed", playing ? "true" : "false");
      play.setAttribute("aria-label", playing ? gvLabel("pauseIntro", play) : gvLabel("playIntro", play));
    }

    function startUnmuted(first) {
      video.muted = false;
      video.removeAttribute("muted");
      video.play().then(() => {
        if (first) video.dataset.heard = "1";
        syncSound();
        syncPlay();
      }).catch(() => {
        video.muted = true;
        video.setAttribute("muted", "");
        syncSound();
        syncPlay();
      });
    }

    function seekToStart(done) {
      const run = () => {
        if (video.currentTime < 0.05) {
          done();
          return;
        }
        video.addEventListener("seeked", done, { once: true });
        try {
          video.currentTime = 0;
        } catch {
          done();
        }
      };
      if (video.readyState >= 1) run();
      else video.addEventListener("loadedmetadata", run, { once: true });
    }

    sound.addEventListener("click", () => {
      if (!video.muted) {
        seekToken += 1;
        video.muted = true;
        video.setAttribute("muted", "");
        syncSound();
        return;
      }
      const first = video.dataset.heard !== "1";
      const token = ++seekToken;
      const begin = () => {
        if (token !== seekToken) return;
        startUnmuted(first);
      };
      if (!first) {
        begin();
        return;
      }
      seekToStart(begin);
    });

    play?.addEventListener("click", () => {
      if (!video.paused) {
        video.pause();
        syncPlay();
        return;
      }
      video.play().then(syncPlay).catch(syncPlay);
    });

    video.addEventListener("play", syncPlay);
    video.addEventListener("pause", syncPlay);

    if (reduceMotion) {
      video.autoplay = false;
      video.removeAttribute("autoplay");
      video.pause();
      syncPlay();
      return;
    }

    const watch = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          if (!video.paused) video.pause();
          return;
        }
        video.play().catch(() => {});
      });
    }, { rootMargin: "160px 0px" });
    watch.observe(video);
  }

  if (intro) bindIntro(intro);

  const phModal = document.querySelector("#ph-modal");
  const phCard = phModal?.querySelector(".ph-card");
  const phTitle = phModal?.querySelector("#ph-title");
  const phCount = phModal?.querySelector(".ph-count");
  const phCta = phModal?.querySelector(".ph-cta");
  const phClose = phModal?.querySelector(".ph-close");
  const phLater = phModal?.querySelector(".ph-later");
  const phDismissKey = "grokvoice-ph-dismissed";
  const phLaunchAt = Date.parse("2026-12-13T09:01:00+01:00");
  const phLaunchStart = "2026-12-13T09:01";
  const phLaunchEnd = "2026-12-14T09:01";
  const phFocusable = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
  let phOpen = false;
  let phTimer = 0;
  let phTick = 0;
  let phReturn = null;

  function viennaStamp(date) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Vienna",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const value = (type) => parts.find((part) => part.type === type)?.value ?? "";
    return `${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}`;
  }

  function phPhase(date) {
    const stamp = viennaStamp(date);
    if (stamp < phLaunchStart) return "upcoming";
    if (stamp < phLaunchEnd) return "live";
    return "hidden";
  }

  function phDismissed() {
    try {
      return localStorage.getItem(phDismissKey) === "1";
    } catch {
      return false;
    }
  }

  function phRemember() {
    try {
      localStorage.setItem(phDismissKey, "1");
    } catch {
      /* the modal still closes for this visit */
    }
  }

  function phPaint() {
    const ui = gvUi();
    const phase = phPhase(new Date());
    const live = phase === "live";
    if (phTitle) phTitle.textContent = live ? ui.phLiveTitle : ui.phUpcomingTitle;
    if (phCta) phCta.textContent = live ? ui.phLiveCta : ui.phUpcomingCta;
    if (phClose) phClose.setAttribute("aria-label", ui.close);
    if (phLater) phLater.textContent = ui.maybeLater;
    if (phCount) phCount.hidden = live;
    if (!live && phCount) {
      const left = Math.max(0, phLaunchAt - Date.now());
      const minutes = Math.floor(left / 60000);
      const days = Math.floor(minutes / 1440);
      const hours = Math.floor((minutes % 1440) / 60);
      const mins = minutes % 60;
      const next = {
        days: String(days),
        hours: String(hours).padStart(2, "0"),
        minutes: String(mins).padStart(2, "0"),
      };
      phCount.querySelectorAll("[data-ph]").forEach((node) => {
        const value = next[node.dataset.ph];
        if (value != null && node.textContent !== value) node.textContent = value;
        const unit = node.parentElement?.querySelector(".ph-unit");
        const label = ui[node.dataset.ph];
        if (unit && label && unit.textContent !== label) unit.textContent = label;
      });
    }
    return phase;
  }

  function phTabbables() {
    return [...phCard.querySelectorAll(phFocusable)];
  }

  function phOnKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      phCloseModal();
      return;
    }
    if (event.key !== "Tab" || !phCard) return;
    const nodes = phTabbables();
    if (!nodes.length) {
      event.preventDefault();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active === first || active === phCard || !phCard.contains(active)) {
        event.preventDefault();
        last.focus();
      }
      return;
    }
    if (active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function phLockPage(locked) {
    document.documentElement.classList.toggle("ph-lock", locked);
    document.body.classList.toggle("ph-lock", locked);
    document.querySelectorAll("header, main, footer").forEach((node) => {
      node.inert = locked;
    });
  }

  function phOpenModal() {
    if (!phModal || !phCard || phOpen || phDismissed()) return;
    if (phPaint() === "hidden") return;
    phOpen = true;
    window.clearTimeout(phTimer);
    window.removeEventListener("scroll", phOnScroll);
    phReturn = document.activeElement;
    phModal.hidden = false;
    phLockPage(true);
    if (!reduceMotion) phModal.classList.add("is-in");
    phCard.focus();
    document.addEventListener("keydown", phOnKey);
    phTick = window.setInterval(() => {
      if (phPaint() === "hidden") phCloseModal();
    }, 1000);
  }

  function phCloseModal() {
    if (!phModal || !phOpen) return;
    phRemember();
    phOpen = false;
    window.clearInterval(phTick);
    phModal.hidden = true;
    phModal.classList.remove("is-in");
    phLockPage(false);
    document.removeEventListener("keydown", phOnKey);
    if (phReturn instanceof HTMLElement) phReturn.focus();
  }

  function phScrollRatio() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max <= 0) return 0;
    return window.scrollY / max;
  }

  function phOnScroll() {
    if (phScrollRatio() >= 0.4) phOpenModal();
  }

  if (phModal && phCard) {
    phClose?.addEventListener("click", phCloseModal);
    phLater?.addEventListener("click", phCloseModal);
    phCta?.addEventListener("click", phCloseModal);
    phModal.addEventListener("click", (event) => {
      if (event.target === phModal) phCloseModal();
    });
    if (!phDismissed() && phPhase(new Date()) !== "hidden") {
      phTimer = window.setTimeout(phOpenModal, 2500);
      window.addEventListener("scroll", phOnScroll, { passive: true });
    }
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();
