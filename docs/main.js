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
