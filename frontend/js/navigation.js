const views = Array.from(document.querySelectorAll("[data-app-view]"));
const navigationLinks = Array.from(document.querySelectorAll("[data-nav-view]"));

function selectedView() {
  return window.location.hash === "#noten-faecher" ? "subjects" : "timetable";
}

function renderNavigation() {
  const activeView = selectedView();
  document.title = activeView === "subjects"
    ? "CampusOS · Noten & Fächer"
    : "CampusOS · Stundenplan";
  views.forEach(function (view) {
    view.hidden = view.dataset.appView !== activeView;
  });
  navigationLinks.forEach(function (link) {
    const active = link.dataset.navView === activeView;
    link.classList.toggle("nav-item--active", active);
    if (active) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
  window.dispatchEvent(new CustomEvent("campusos:view-change", { detail: { view: activeView } }));
}

window.addEventListener("hashchange", renderNavigation);
renderNavigation();
