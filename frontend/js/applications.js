import {
  createApplication,
  getApplications,
  updateApplication,
  updateApplicationStatus
} from "./api.js";

const statuses = [
  ["draft", "Entwurf"],
  ["prepared", "Bewerbung vorbereitet"],
  ["applied", "Beworben"],
  ["response", "Rückmeldung erhalten"],
  ["interview", "Vorstellungsgespräch"],
  ["accepted", "Zusage"],
  ["rejected", "Absage"],
  ["withdrawn", "Zurückgezogen"]
];
const statusLabels = new Map(statuses);
const elements = {
  form: document.querySelector("#application-form"),
  formTitle: document.querySelector("#application-form-title"),
  message: document.querySelector("#application-message"),
  company: document.querySelector("#application-company"),
  position: document.querySelector("#application-position"),
  applicationDate: document.querySelector("#application-date"),
  status: document.querySelector("#application-status"),
  contact: document.querySelector("#application-contact"),
  postingUrl: document.querySelector("#application-url"),
  nextAction: document.querySelector("#application-next-action"),
  nextActionDate: document.querySelector("#application-next-date"),
  notes: document.querySelector("#application-notes"),
  cancel: document.querySelector("#application-cancel"),
  submit: document.querySelector("#application-submit"),
  count: document.querySelector("#applications-count"),
  companyOptions: document.querySelector("#application-companies"),
  search: document.querySelector("#application-search"),
  filter: document.querySelector("#application-filter"),
  list: document.querySelector("#application-list"),
  empty: document.querySelector("#applications-empty")
};

let applications = [];
let loaded = false;
let loading = false;
let editingId = null;

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function localDateValue(value = new Date()) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value + "T00:00:00");
  return new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function setMessage(message, state = "") {
  elements.message.textContent = message;
  elements.message.dataset.state = state;
}

function fillStatusOptions() {
  const statusOptions = statuses.map(([value, label]) => {
    const option = makeElement("option", "", label);
    option.value = value;
    return option;
  });
  elements.status.replaceChildren(...statusOptions);

  const filterOptions = [makeElement("option", "", "Alle Status")];
  filterOptions[0].value = "";
  statuses.forEach(([value, label]) => {
    const option = makeElement("option", "", label);
    option.value = value;
    filterOptions.push(option);
  });
  elements.filter.replaceChildren(...filterOptions);
}

function addSafePostingLink(container, url) {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
    const link = makeElement("a", "application-card__link", "Ausschreibung öffnen ↗");
    link.href = parsed.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    container.appendChild(link);
  } catch {
    // Ungültige Links bleiben gespeichert, werden aber nicht als anklickbare URLs ausgegeben.
  }
}

function renderApplications() {
  const companyNames = Array.from(new Set(applications.map((application) => application.company)))
    .sort((first, second) => first.localeCompare(second, "de-AT"));
  elements.companyOptions.replaceChildren(...companyNames.map((company) => {
    const option = makeElement("option");
    option.value = company;
    return option;
  }));

  const query = elements.search.value.trim().toLocaleLowerCase("de-AT");
  const selectedStatus = elements.filter.value;
  const filtered = applications.filter((application) => {
    const matchesStatus = !selectedStatus || application.status === selectedStatus;
    const searchable = [application.company, application.position, application.contact, application.next_action]
      .join(" ")
      .toLocaleLowerCase("de-AT");
    return matchesStatus && searchable.includes(query);
  });

  elements.count.textContent = applications.length + (applications.length === 1 ? " Eintrag" : " Einträge");
  elements.list.replaceChildren();
  elements.list.hidden = filtered.length === 0;
  elements.empty.hidden = filtered.length > 0;
  const emptyTitle = elements.empty.querySelector("h3");
  const emptyMessage = elements.empty.querySelector("p");
  if (applications.length === 0) {
    emptyTitle.textContent = "Noch keine Bewerbungen gespeichert";
    emptyMessage.textContent = "Gespeicherte Bewerbungen erscheinen hier.";
  } else if (filtered.length === 0) {
    emptyTitle.textContent = "Keine passenden Bewerbungen gefunden";
    emptyMessage.textContent = "Passe die Suche oder den Statusfilter an.";
  }

  filtered.forEach((application) => {
    const card = makeElement("article", "application-card");
    card.dataset.status = application.status;
    const top = makeElement("div", "application-card__top");
    const edit = makeElement("button", "application-card__edit");
    edit.type = "button";
    edit.dataset.applicationId = String(application.id);
    edit.appendChild(makeElement("strong", "application-card__company", application.company));
    edit.appendChild(makeElement(
      "span",
      "application-card__summary",
      application.position + " · " + formatDate(application.application_date)
    ));
    edit.setAttribute("aria-label", "Bewerbung bei " + application.company + " bearbeiten");
    top.appendChild(edit);

    const status = makeElement("select", "application-card__status");
    status.dataset.applicationStatus = String(application.id);
    status.setAttribute("aria-label", "Status für " + application.company);
    status.dataset.status = application.status;
    statuses.forEach(([value, label]) => {
      const option = makeElement("option", "", label);
      option.value = value;
      status.appendChild(option);
    });
    status.value = application.status;
    top.appendChild(status);
    card.appendChild(top);

    const details = [];
    if (application.contact) details.push("Kontakt: " + application.contact);
    if (application.next_action) {
      details.push(application.next_action + (application.next_action_date ? " · " + formatDate(application.next_action_date) : ""));
    }
    if (details.length || application.posting_url) {
      const meta = makeElement("div", "application-card__meta");
      details.forEach((text) => meta.appendChild(makeElement("span", "", text)));
      addSafePostingLink(meta, application.posting_url);
      card.appendChild(meta);
    }
    if (application.notes) {
      card.appendChild(makeElement("p", "application-card__notes", application.notes));
    }
    elements.list.appendChild(card);
  });
}

function resetForm() {
  elements.form.reset();
  elements.applicationDate.value = localDateValue();
  elements.status.value = "applied";
  elements.form.querySelector(".application-advanced").open = false;
  elements.formTitle.textContent = "Neue Bewerbung";
  elements.submit.textContent = "＋ Bewerbung speichern";
  elements.cancel.hidden = true;
  editingId = null;
}

function editApplication(id) {
  const application = applications.find((item) => String(item.id) === String(id));
  if (!application) return;
  editingId = application.id;
  elements.company.value = application.company;
  elements.position.value = application.position;
  elements.applicationDate.value = application.application_date;
  elements.status.value = application.status;
  elements.contact.value = application.contact || "";
  elements.postingUrl.value = application.posting_url || "";
  elements.nextAction.value = application.next_action || "";
  elements.nextActionDate.value = application.next_action_date || "";
  elements.notes.value = application.notes || "";
  elements.form.querySelector(".application-advanced").open = Boolean(
    application.contact || application.posting_url || application.next_action || application.next_action_date || application.notes
  );
  elements.formTitle.textContent = "Bewerbung bearbeiten";
  elements.submit.textContent = "Änderungen speichern";
  elements.cancel.hidden = false;
  setMessage("");
  elements.form.scrollIntoView({ behavior: "smooth", block: "start" });
  elements.company.focus({ preventScroll: true });
}

async function loadApplications(force = false) {
  if (loading || (loaded && !force)) return;
  loading = true;
  elements.submit.disabled = true;
  setMessage("Bewerbungen werden geladen …", "loading");
  try {
    applications = await getApplications();
    loaded = true;
    setMessage("");
    renderApplications();
    return true;
  } catch (error) {
    applications = [];
    loaded = false;
    elements.list.replaceChildren();
    elements.list.hidden = true;
    elements.empty.hidden = true;
    elements.count.textContent = "—";
    setMessage(error.message, "error");
    return false;
  } finally {
    loading = false;
    elements.submit.disabled = !loaded;
  }
}

function formPayload() {
  const data = new FormData(elements.form);
  return {
    company: String(data.get("company") || "").trim(),
    position: String(data.get("position") || "").trim(),
    application_date: String(data.get("application_date") || ""),
    status: String(data.get("status") || "applied"),
    contact: String(data.get("contact") || "").trim(),
    posting_url: String(data.get("posting_url") || "").trim(),
    next_action: String(data.get("next_action") || "").trim(),
    next_action_date: String(data.get("next_action_date") || "") || null,
    notes: String(data.get("notes") || "").trim()
  };
}

elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!elements.form.reportValidity()) return;
  elements.submit.disabled = true;
  elements.cancel.disabled = true;
  setMessage(editingId === null ? "Bewerbung wird gespeichert …" : "Änderungen werden gespeichert …", "loading");
  try {
    if (editingId === null) {
      await createApplication(formPayload());
      resetForm();
      const refreshed = await loadApplications(true);
      setMessage(
        refreshed ? "Bewerbung gespeichert." : "Bewerbung gespeichert, die Liste konnte nicht aktualisiert werden.",
        refreshed ? "success" : "error"
      );
    } else {
      await updateApplication(editingId, formPayload());
      resetForm();
      const refreshed = await loadApplications(true);
      setMessage(
        refreshed ? "Änderungen gespeichert." : "Änderungen gespeichert, die Liste konnte nicht aktualisiert werden.",
        refreshed ? "success" : "error"
      );
    }
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    elements.submit.disabled = !loaded;
    elements.cancel.disabled = false;
  }
});

elements.cancel.addEventListener("click", () => {
  resetForm();
  setMessage("");
});

elements.list.addEventListener("click", (event) => {
  const editButton = event.target.closest("[data-application-id]");
  if (editButton) editApplication(editButton.dataset.applicationId);
});

elements.list.addEventListener("change", async (event) => {
  const select = event.target.closest("[data-application-status]");
  if (!select) return;
  const application = applications.find((item) => String(item.id) === select.dataset.applicationStatus);
  if (!application) return;
  const previousStatus = application.status;
  const nextStatus = select.value;
  select.disabled = true;
  try {
    const updated = await updateApplicationStatus(application.id, nextStatus);
    Object.assign(application, updated);
    setMessage("Status auf „" + statusLabels.get(nextStatus) + "“ gesetzt.", "success");
    renderApplications();
  } catch (error) {
    select.value = previousStatus;
    select.dataset.status = previousStatus;
    setMessage(error.message, "error");
  } finally {
    select.disabled = false;
  }
});

elements.list.addEventListener("input", (event) => {
  const select = event.target.closest("[data-application-status]");
  if (select) select.dataset.status = select.value;
});

elements.search.addEventListener("input", renderApplications);
elements.filter.addEventListener("change", renderApplications);

window.addEventListener("campusos:view-change", (event) => {
  if (event.detail.view === "applications") loadApplications();
});

fillStatusOptions();
resetForm();
elements.submit.disabled = true;
if (window.location.hash === "#bewerbungen") loadApplications();
