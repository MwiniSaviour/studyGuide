const navToggle = document.querySelector(".nav-toggle");
const siteNav = document.getElementById("site-nav");

function closeNav() {
  if (!navToggle || !siteNav) return;
  navToggle.setAttribute("aria-expanded", "false");
  siteNav.classList.remove("is-open");
}

if (navToggle && siteNav) {
  navToggle.addEventListener("click", () => {
    const isOpen = navToggle.getAttribute("aria-expanded") === "true";
    navToggle.setAttribute("aria-expanded", String(!isOpen));
    siteNav.classList.toggle("is-open", !isOpen);
  });

  siteNav.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", closeNav);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeNav();
  });
}

const revealItems = Array.from(document.querySelectorAll(".reveal"));
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (!reduceMotion && "IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        revealObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
  );

  revealItems.forEach((item, index) => {
    item.style.transitionDelay = `${Math.min(index % 4, 3) * 70}ms`;
    revealObserver.observe(item);
  });
} else {
  revealItems.forEach((item) => item.classList.add("is-visible"));
}

const stageSections = Array.from(document.querySelectorAll("[data-stage]"));
const railStage = document.querySelector("[data-rail-stage]");

if ("IntersectionObserver" in window) {
  const stageObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;

      document.body.dataset.stage = visible.target.dataset.stage;
      if (railStage) {
        railStage.textContent = visible.target.dataset.stageLabel || "";
      }
    },
    {
      rootMargin: "-25% 0px -55% 0px",
      threshold: [0, 0.01, 0.1, 0.25, 0.5],
    }
  );

  stageSections.forEach((section) => stageObserver.observe(section));
}

const carouselTrack = document.querySelector("[data-carousel-track]");

if (carouselTrack) {
  const slides = Array.from(carouselTrack.children);
  const slideLabels = slides.map((slide) => slide.getAttribute("aria-label"));
  const slideStatus = document.querySelector("[data-slide-status]");
  const dots = Array.from(document.querySelectorAll("[data-slide-to]"));
  const previous = document.querySelector("[data-slide-prev]");
  const next = document.querySelector("[data-slide-next]");
  const carouselRegion = carouselTrack.closest(".showcase");
  let activeSlide = 0;
  let slideTimer = null;

  const showSlide = (index) => {
    activeSlide = (index + slides.length) % slides.length;
    carouselTrack.style.transform = `translateX(-${activeSlide * 100}%)`;
    slides.forEach((slide, slideIndex) => {
      const isActive = slideIndex === activeSlide;
      slide.classList.toggle("is-active", isActive);
      slide.setAttribute("aria-hidden", String(!isActive));
      slide.toggleAttribute("inert", !isActive);
    });
    dots.forEach((dot, dotIndex) => {
      dot.classList.toggle("is-active", dotIndex === activeSlide);
      dot.setAttribute("aria-pressed", String(dotIndex === activeSlide));
    });
    if (slideStatus) {
      slideStatus.textContent = slideLabels[activeSlide] || `Slide ${activeSlide + 1} of ${slides.length}`;
    }
  };

  const startSlideshow = () => {
    if (reduceMotion || slideTimer) return;
    slideTimer = window.setInterval(() => showSlide(activeSlide + 1), 5200);
  };

  const stopSlideshow = () => {
    if (!slideTimer) return;
    window.clearInterval(slideTimer);
    slideTimer = null;
  };

  previous?.addEventListener("click", () => {
    showSlide(activeSlide - 1);
    stopSlideshow();
    startSlideshow();
  });

  next?.addEventListener("click", () => {
    showSlide(activeSlide + 1);
    stopSlideshow();
    startSlideshow();
  });

  dots.forEach((dot, index) => {
    dot.addEventListener("click", () => {
      showSlide(index);
      stopSlideshow();
      startSlideshow();
    });
  });

  carouselRegion?.addEventListener("mouseenter", stopSlideshow);
  carouselRegion?.addEventListener("mouseleave", startSlideshow);
  carouselRegion?.addEventListener("focusin", stopSlideshow);
  carouselRegion?.addEventListener("focusout", startSlideshow);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopSlideshow();
    else startSlideshow();
  });

  showSlide(0);
  startSlideshow();
}
