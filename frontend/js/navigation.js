const views = Array.from(document.querySelectorAll("[data-app-view]"));
const navigationLinks = Array.from(document.querySelectorAll("[data-nav-view]"));

function selectedView() {
  if (window.location.hash === "#stundenplan") {
    return "timetable";
  }
  if (window.location.hash === "#noten-faecher") {
    return "subjects";
  }
  if (window.location.hash === "#bewerbungen") {
    return "applications";
  }
  if (window.location.hash === "#aufgaben-lernen") {
    return "tasks";
  }
  return "dashboard";
}

function renderNavigation() {
  const activeView = selectedView();
  const titles = {
    dashboard: "CampusOS · Dashboard",
    timetable: "CampusOS · Stundenplan",
    subjects: "CampusOS · Noten & Fächer",
    applications: "CampusOS · Bewerbungen",
    tasks: "CampusOS · Aufgaben & Lernen"
  };
  document.title = titles[activeView];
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
