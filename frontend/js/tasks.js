import {
  createTask,
  deleteTask,
  getSubjects,
  getTasks,
  updateTask,
  updateTaskStatus
} from "./api.js";

const taskTypes = [
  ["test", "Test"],
  ["exam", "Schularbeit"],
  ["homework", "Hausübung"],
  ["submission", "Abgabe"]
];
const taskStatuses = [
  ["open", "Offen"],
  ["in_progress", "In Bearbeitung"],
  ["completed", "Erledigt"]
];
const typeLabels = new Map(taskTypes);
const statusLabels = new Map(taskStatuses);
const elements = {
  refresh: document.querySelector("#refresh-tasks"),
  connectionStatus: document.querySelector("#tasks-connection-status"),
  count: document.querySelector("#tasks-count"),
  form: document.querySelector("#task-form"),
  formTitle: document.querySelector("#task-form-title"),
  message: document.querySelector("#task-message"),
  title: document.querySelector("#task-title"),
  type: document.querySelector("#task-type"),
  subject: document.querySelector("#task-subject"),
  dueDate: document.querySelector("#task-date"),
  studyContent: document.querySelector("#task-study-content"),
  status: document.querySelector("#task-status"),
  description: document.querySelector("#task-description"),
  materialsUrl: document.querySelector("#task-materials-url"),
  cancel: document.querySelector("#task-cancel"),
  submit: document.querySelector("#task-submit"),
  search: document.querySelector("#task-search"),
  filterSubject: document.querySelector("#task-filter-subject"),
  filterType: document.querySelector("#task-filter-type"),
  filterStatus: document.querySelector("#task-filter-status"),
  list: document.querySelector("#task-list"),
  empty: document.querySelector("#tasks-empty")
};

let tasks = [];
let subjects = [];
let tasksLoaded = false;
let subjectsLoaded = false;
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
  return new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "2-digit", year: "numeric" })
    .format(new Date(value + "T00:00:00"));
}

function todayDateKey() {
  return localDateValue();
}

function setMessage(message, state = "") {
  elements.message.textContent = message;
  elements.message.dataset.state = state;
}

function setConnectionStatus(message, state) {
  elements.connectionStatus.textContent = message;
  elements.connectionStatus.dataset.state = state;
}

function populateSelect(select, values, firstLabel = "") {
  const options = [];
  if (firstLabel) {
    const first = makeElement("option", "", firstLabel);
    first.value = "";
    options.push(first);
  }
  values.forEach(([value, label]) => {
    const option = makeElement("option", "", label);
    option.value = value;
    options.push(option);
  });
  select.replaceChildren(...options);
}

function populateFilters() {
  const currentSubject = elements.filterSubject.value;
  const currentType = elements.filterType.value;
  const currentStatus = elements.filterStatus.value;
  const subjectOptions = subjects.map((subject) => [String(subject.id), subject.name]);
  populateSelect(elements.filterSubject, subjectOptions, "Alle Fächer");
  if (subjectOptions.some(([value]) => value === currentSubject)) {
    elements.filterSubject.value = currentSubject;
  }
  populateSelect(elements.filterType, taskTypes, "Alle Typen");
  if (taskTypes.some(([value]) => value === currentType)) elements.filterType.value = currentType;
  populateSelect(elements.filterStatus, taskStatuses, "Alle Status");
  if (taskStatuses.some(([value]) => value === currentStatus)) elements.filterStatus.value = currentStatus;
}

function populateSubjects(selectedValue = "") {
  const placeholder = makeElement("option", "", subjects.length ? "Fach auswählen" : "Keine WebUntis-Fächer verfügbar");
  placeholder.value = "";
  const options = subjects.map((subject) => {
    const option = makeElement("option", "", subject.name);
    option.value = String(subject.id);
    return option;
  });
  elements.subject.replaceChildren(placeholder, ...options);
  elements.subject.disabled = subjects.length === 0;
  if (subjects.some((subject) => String(subject.id) === String(selectedValue))) {
    elements.subject.value = String(selectedValue);
  }
}

function addMaterialsLink(container, url) {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
    const link = makeElement("a", "task-card__materials", "Lernmaterial öffnen ↗");
    link.href = parsed.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    container.appendChild(link);
  } catch {
    // Ungültige Links werden nicht als klickbare URLs dargestellt.
  }
}

function renderTasks() {
  const query = elements.search.value.trim().toLocaleLowerCase("de-AT");
  const subjectFilter = elements.filterSubject.value;
  const typeFilter = elements.filterType.value;
  const statusFilter = elements.filterStatus.value;
  const sortedTasks = [...tasks].sort((first, second) =>
    first.due_date.localeCompare(second.due_date) || first.id - second.id
  );
  const visibleTasks = sortedTasks.filter((task) => {
    const matchesSubject = !subjectFilter || String(task.subject_id || "") === subjectFilter;
    const matchesType = !typeFilter || task.task_type === typeFilter;
    const matchesStatus = !statusFilter || task.status === statusFilter;
    const searchable = [task.title, task.study_content, task.subject_name]
      .join(" ")
      .toLocaleLowerCase("de-AT");
    return matchesSubject && matchesType && matchesStatus && searchable.includes(query);
  });

  elements.count.textContent = tasks.length + (tasks.length === 1 ? " Eintrag" : " Einträge");
  elements.list.replaceChildren();
  elements.list.hidden = visibleTasks.length === 0;
  elements.empty.hidden = visibleTasks.length > 0 || !tasksLoaded;
  const emptyTitle = elements.empty.querySelector("h3");
  const emptyMessage = elements.empty.querySelector("p");
  if (tasks.length === 0) {
    emptyTitle.textContent = "Noch keine Aufgaben gespeichert";
    emptyMessage.textContent = "Deine Prüfungen, Hausübungen und Lernziele erscheinen hier.";
  } else if (visibleTasks.length === 0) {
    emptyTitle.textContent = "Keine passenden Aufgaben gefunden";
    emptyMessage.textContent = "Passe die Suche oder deine Filter an.";
  }

  visibleTasks.forEach((task) => {
    const card = makeElement("article", "task-card");
    card.dataset.status = task.status;
    if (task.status === "completed") card.classList.add("task-card--completed");
    if (task.due_date < todayDateKey() && task.status !== "completed") card.classList.add("task-card--overdue");

    const top = makeElement("div", "task-card__top");
    const main = makeElement("button", "task-card__edit");
    main.type = "button";
    main.dataset.taskId = String(task.id);
    const title = makeElement("strong", "task-card__title", task.title);
    main.appendChild(title);
    const subjectName = task.subject_name || "Fach nicht mehr verfügbar";
    const meta = makeElement(
      "span",
      "task-card__meta",
      subjectName + " · " + typeLabels.get(task.task_type) + " · " + formatDate(task.due_date)
    );
    main.appendChild(meta);
    main.setAttribute("aria-label", task.title + " für " + subjectName + " bearbeiten");
    top.appendChild(main);

    const status = makeElement("select", "task-card__status");
    status.dataset.taskStatus = String(task.id);
    status.dataset.status = task.status;
    status.setAttribute("aria-label", "Status für " + task.title);
    taskStatuses.forEach(([value, label]) => {
      const option = makeElement("option", "", label);
      option.value = value;
      status.appendChild(option);
    });
    status.value = task.status;

    const actions = makeElement("div", "task-card__actions");
    actions.appendChild(status);
    const remove = makeElement("button", "task-card__delete", "×");
    remove.type = "button";
    remove.dataset.deleteTaskId = String(task.id);
    remove.setAttribute("aria-label", "Aufgabe „" + task.title + "“ löschen");
    actions.appendChild(remove);
    top.appendChild(actions);
    card.appendChild(top);

    const content = makeElement("div", "task-card__content");
    if (task.study_content) content.appendChild(makeElement("p", "task-card__study", task.study_content));
    if (task.description) content.appendChild(makeElement("p", "task-card__description", task.description));
    addMaterialsLink(content, task.materials_url);
    if (content.childElementCount) card.appendChild(content);
    elements.list.appendChild(card);
  });
}

function resetForm() {
  elements.form.reset();
  elements.dueDate.value = localDateValue();
  elements.type.value = "homework";
  elements.status.value = "open";
  elements.form.querySelector(".task-advanced").open = false;
  elements.formTitle.textContent = "Neue Aufgabe eintragen";
  elements.submit.textContent = "＋ Aufgabe speichern";
  elements.cancel.hidden = true;
  editingId = null;
}

function editTask(id) {
  const task = tasks.find((item) => String(item.id) === String(id));
  if (!task) return;
  editingId = task.id;
  elements.title.value = task.title;
  elements.type.value = task.task_type;
  populateSubjects(task.subject_id);
  elements.dueDate.value = task.due_date;
  elements.studyContent.value = task.study_content || "";
  elements.status.value = task.status;
  elements.description.value = task.description || "";
  elements.materialsUrl.value = task.materials_url || "";
  elements.form.querySelector(".task-advanced").open = Boolean(task.description || task.materials_url);
  elements.formTitle.textContent = "Aufgabe bearbeiten";
  elements.submit.textContent = "Änderungen speichern";
  elements.cancel.hidden = false;
  setMessage("");
  elements.form.scrollIntoView({ behavior: "smooth", block: "start" });
  elements.title.focus({ preventScroll: true });
}

async function loadTasks(force = false) {
  if (loading || (tasksLoaded && subjectsLoaded && !force)) return;
  loading = true;
  elements.submit.disabled = true;
  elements.refresh.disabled = true;
  setConnectionStatus("Aufgaben aus SQLite und Fächer aus WebUntis werden geladen …", "loading");
  try {
    const results = await Promise.allSettled([getTasks(), getSubjects()]);
    const taskResult = results[0];
    const subjectResult = results[1];
    tasksLoaded = taskResult.status === "fulfilled";
    subjectsLoaded = subjectResult.status === "fulfilled";

    if (tasksLoaded) {
      tasks = taskResult.value;
      renderTasks();
    } else {
      tasks = [];
      elements.list.replaceChildren();
      elements.list.hidden = true;
      elements.empty.hidden = true;
      elements.count.textContent = "—";
    }
    subjects = subjectsLoaded ? subjectResult.value.subjects : [];
    populateSubjects(elements.subject.value);
    populateFilters();
    if (tasksLoaded) renderTasks();

    if (!tasksLoaded && !subjectsLoaded) {
      setConnectionStatus("Aufgaben und WebUntis-Fächer konnten nicht geladen werden.", "error");
      setMessage(taskResult.reason?.message || subjectResult.reason?.message || "Verbindung nicht verfügbar.", "error");
    } else if (!tasksLoaded) {
      setConnectionStatus("Die Aufgaben konnten nicht aus SQLite geladen werden.", "error");
      setMessage(taskResult.reason?.message || "SQLite ist nicht verfügbar.", "error");
    } else if (!subjectsLoaded) {
      setConnectionStatus("Aufgaben aus SQLite geladen · WebUntis-Fächer sind nicht verfügbar.", "error");
      setMessage(subjectResult.reason?.message || "Die Fächer konnten nicht geladen werden.", "error");
    } else {
      setConnectionStatus("Aufgaben lokal in SQLite · Fächer live aus WebUntis", "connected");
      setMessage("");
    }
    return tasksLoaded;
  } finally {
    loading = false;
    elements.refresh.disabled = false;
    elements.submit.disabled = !tasksLoaded || !subjectsLoaded || subjects.length === 0;
  }
}

function formPayload() {
  const data = new FormData(elements.form);
  return {
    title: String(data.get("title") || "").trim(),
    task_type: String(data.get("task_type") || "homework"),
    subject_id: Number(data.get("subject_id")),
    due_date: String(data.get("due_date") || ""),
    study_content: String(data.get("study_content") || "").trim(),
    status: String(data.get("status") || "open"),
    description: String(data.get("description") || "").trim(),
    materials_url: String(data.get("materials_url") || "").trim()
  };
}

elements.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!elements.form.reportValidity() || !tasksLoaded || !subjectsLoaded) return;
  elements.submit.disabled = true;
  elements.cancel.disabled = true;
  setMessage(editingId === null ? "Aufgabe wird gespeichert …" : "Änderungen werden gespeichert …", "loading");
  try {
    if (editingId === null) {
      await createTask(formPayload());
      resetForm();
      const refreshed = await loadTasks(true);
      setMessage(
        refreshed ? "Aufgabe gespeichert." : "Aufgabe gespeichert, die Liste konnte nicht aktualisiert werden.",
        refreshed ? "success" : "error"
      );
    } else {
      await updateTask(editingId, formPayload());
      resetForm();
      const refreshed = await loadTasks(true);
      setMessage(
        refreshed ? "Änderungen gespeichert." : "Änderungen gespeichert, die Liste konnte nicht aktualisiert werden.",
        refreshed ? "success" : "error"
      );
    }
    window.dispatchEvent(new CustomEvent("campusos:tasks-updated"));
  } catch (error) {
    setMessage(error.message, "error");
  } finally {
    elements.submit.disabled = !tasksLoaded || !subjectsLoaded || subjects.length === 0;
    elements.cancel.disabled = false;
  }
});

elements.cancel.addEventListener("click", () => {
  resetForm();
  setMessage("");
});

elements.refresh.addEventListener("click", () => loadTasks(true));
elements.list.addEventListener("click", async (event) => {
  const deleteButton = event.target.closest("[data-delete-task-id]");
  if (deleteButton) {
    const task = tasks.find((item) => String(item.id) === deleteButton.dataset.deleteTaskId);
    if (!task || !window.confirm("Aufgabe „" + task.title + "“ endgültig löschen?")) return;
    deleteButton.disabled = true;
    try {
      await deleteTask(task.id);
      tasks = tasks.filter((item) => String(item.id) !== String(task.id));
      if (String(editingId) === String(task.id)) resetForm();
      renderTasks();
      setMessage("Aufgabe gelöscht.", "success");
      window.dispatchEvent(new CustomEvent("campusos:tasks-updated"));
    } catch (error) {
      setMessage(error.message, "error");
      deleteButton.disabled = false;
    }
    return;
  }
  const editButton = event.target.closest("[data-task-id]");
  if (editButton) editTask(editButton.dataset.taskId);
});

elements.list.addEventListener("change", async (event) => {
  const select = event.target.closest("[data-task-status]");
  if (!select) return;
  const task = tasks.find((item) => String(item.id) === select.dataset.taskStatus);
  if (!task) return;
  const previousStatus = task.status;
  const nextStatus = select.value;
  select.disabled = true;
  try {
    const updated = await updateTaskStatus(task.id, nextStatus);
    Object.assign(task, updated);
    renderTasks();
    setMessage("Status auf „" + statusLabels.get(nextStatus) + "“ gesetzt.", "success");
    window.dispatchEvent(new CustomEvent("campusos:tasks-updated"));
  } catch (error) {
    select.value = previousStatus;
    select.dataset.status = previousStatus;
    setMessage(error.message, "error");
  } finally {
    select.disabled = false;
  }
});

elements.list.addEventListener("input", (event) => {
  const select = event.target.closest("[data-task-status]");
  if (select) select.dataset.status = select.value;
});

elements.search.addEventListener("input", renderTasks);
elements.filterSubject.addEventListener("change", renderTasks);
elements.filterType.addEventListener("change", renderTasks);
elements.filterStatus.addEventListener("change", renderTasks);
window.addEventListener("campusos:view-change", (event) => {
  if (event.detail.view === "tasks") loadTasks();
});

populateSelect(elements.type, taskTypes);
populateSelect(elements.status, taskStatuses);
populateFilters();
populateSubjects();
resetForm();
if (window.location.hash === "#aufgaben-lernen") loadTasks();
