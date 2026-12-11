const toggle = document.querySelector(".nav-toggle");
const nav = document.querySelector("#site-nav");

toggle?.addEventListener("click", () => {
  const open = nav?.classList.toggle("is-open");
  toggle.setAttribute("aria-expanded", open ? "true" : "false");
});

nav?.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    nav.classList.remove("is-open");
    toggle?.setAttribute("aria-expanded", "false");
  });
});

const copy = document.querySelector("#copy-cmd");
const command = document.querySelector("#install-cmd");
const status = document.querySelector("#copy-status");

copy?.addEventListener("click", async () => {
  const text = command?.textContent?.trim() ?? "";
  try {
    await navigator.clipboard.writeText(text);
    if (status) status.textContent = "Copied.";
  } catch {
    if (status) status.textContent = "Select the command and copy it.";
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
  button.textContent = playing ? "Pause" : "Play";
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
    sound.textContent = on ? "Mute" : "Unmute";
    sound.setAttribute("aria-pressed", on ? "true" : "false");
    sound.setAttribute("aria-label", on ? "Mute the introduction" : "Unmute the introduction");
  }

  function syncPlay() {
    if (!play) return;
    const playing = !video.paused && !video.ended;
    play.textContent = playing ? "Pause" : "Play";
    play.setAttribute("aria-pressed", playing ? "true" : "false");
    play.setAttribute("aria-label", playing ? "Pause the introduction" : "Play the introduction");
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
  const phase = phPhase(new Date());
  const live = phase === "live";
  if (phTitle) {
    phTitle.textContent = live
      ? "We're live, upvote us"
      : "Grok Voice launches on Product\u00A0Hunt";
  }
  if (phCta) {
    phCta.textContent = live ? "Upvote on Product Hunt" : "Get notified on Product Hunt";
  }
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
