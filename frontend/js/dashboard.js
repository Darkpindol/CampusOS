import { getGrades, getSubjects, getTimetable, getUpcomingTasks } from "./api.js";
import { subjectColorHue } from "./subject-color.js";

const elements = {
  date: document.querySelector("#dashboard-date"),
  refresh: document.querySelector("#dashboard-refresh"),
  status: document.querySelector("#dashboard-status"),
  nextContent: document.querySelector("#dashboard-next-content"),
  todayLessons: document.querySelector("#dashboard-today-lessons"),
  subjectCount: document.querySelector("#dashboard-subject-count"),
  gradeCount: document.querySelector("#dashboard-grade-count"),
  gradeAverage: document.querySelector("#dashboard-grade-average"),
  academicStatus: document.querySelector("#dashboard-academic-status"),
  notices: document.querySelector("#dashboard-notices"),
  taskPreview: document.querySelector("#dashboard-task-preview")
};

const timeFormatter = new Intl.DateTimeFormat("de-AT", { hour: "2-digit", minute: "2-digit" });
const dateFormatter = new Intl.DateTimeFormat("de-AT", { weekday: "long", day: "2-digit", month: "long" });
let activeController = null;
let requestNumber = 0;
let nextLesson = null;
let lastLoadedAt = 0;
let lastLoadStartedAt = 0;
let lastLoadedDate = "";
let timetableEntries = [];
let taskPreviewRequest = 0;

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function dateKey(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

function parseLesson(lesson) {
  const start = new Date(lesson.start);
  const end = new Date(lesson.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return null;
  }
  return { lesson, start, end };
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function subjectName(lesson) {
  return typeof lesson.subject === "string" && lesson.subject.trim()
    ? lesson.subject.trim()
    : "Unterricht";
}

function lessonMeta(lesson) {
  return [lesson.room, lesson.teacher]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim());
}

function setStatus(message, state) {
  elements.status.textContent = message;
  elements.status.dataset.state = state;
}

function renderNextLesson(entries, now = new Date()) {
  const available = entries
    .filter((entry) => entry.lesson.status !== "cancelled" && entry.end > now)
    .sort((first, second) => first.start - second.start);
  const current = available.find((entry) => entry.start <= now && entry.end > now);
  nextLesson = current || available[0] || null;
  elements.nextContent.replaceChildren();

  if (!nextLesson) {
    elements.nextContent.appendChild(makeElement(
      "p",
      "dashboard-next-empty",
      "In den nächsten 7 Tagen sind keine Unterrichtsstunden eingetragen."
    ));
    return;
  }

  const lesson = nextLesson.lesson;
  const card = makeElement("div", "dashboard-next-lesson");
  card.style.setProperty("--subject-hue", subjectColorHue(subjectName(lesson)).toFixed(2));
  card.appendChild(makeElement("strong", "dashboard-next-subject", subjectName(lesson)));

  const details = lessonMeta(lesson);
  details.push(timeFormatter.format(nextLesson.start) + "–" + timeFormatter.format(nextLesson.end));
  if (dateKey(nextLesson.start) !== dateKey(now)) {
    details.unshift(dateFormatter.format(nextLesson.start));
  }
  card.appendChild(makeElement("p", "dashboard-next-meta", details.join(" · ")));

  const countdown = makeElement("span", "dashboard-countdown");
  countdown.id = "dashboard-countdown";
  card.appendChild(countdown);
  elements.nextContent.appendChild(card);
  updateCountdown(now);
}

function updateCountdown(now = new Date()) {
  if (nextLesson && nextLesson.end <= now && timetableEntries.length) {
    renderNextLesson(timetableEntries, now);
    return;
  }
  const countdown = document.querySelector("#dashboard-countdown");
  if (!countdown || !nextLesson) {
    return;
  }

  const minutesUntilStart = Math.ceil((nextLesson.start.getTime() - now.getTime()) / 60000);
  if (minutesUntilStart <= 0 && nextLesson.end > now) {
    const minutesRemaining = Math.max(1, Math.ceil((nextLesson.end.getTime() - now.getTime()) / 60000));
    countdown.textContent = "Läuft gerade · endet in " + minutesRemaining + " Min.";
    countdown.dataset.state = "current";
    return;
  }

  let countdownText;
  if (dateKey(nextLesson.start) !== dateKey(now)) {
    countdownText = "Beginnt " + dateFormatter.format(nextLesson.start) + " · " + timeFormatter.format(nextLesson.start);
  } else if (minutesUntilStart < 60) {
    countdownText = "Beginnt in " + Math.max(0, minutesUntilStart) + " Min.";
  } else {
    const hours = Math.floor(minutesUntilStart / 60);
    const minutes = minutesUntilStart % 60;
    countdownText = "Beginnt in " + hours + " Std." + (minutes ? " " + minutes + " Min." : "");
  }
  countdown.textContent = countdownText;
  countdown.dataset.state = "upcoming";
}

function renderToday(entries, today) {
  const todayEntries = entries
    .filter((entry) => dateKey(entry.start) === dateKey(today))
    .sort((first, second) => first.start - second.start);
  elements.todayLessons.replaceChildren();

  if (!todayEntries.length) {
    elements.todayLessons.appendChild(makeElement("p", "dashboard-next-empty", "Heute sind keine Unterrichtsstunden eingetragen."));
    return;
  }

  todayEntries.forEach(function (entry) {
    const lesson = entry.lesson;
    const row = makeElement("article", "dashboard-lesson-row");
    row.style.setProperty("--subject-hue", subjectColorHue(subjectName(lesson)).toFixed(2));
    row.appendChild(makeElement(
      "time",
      "dashboard-lesson-time",
      timeFormatter.format(entry.start) + "–" + timeFormatter.format(entry.end)
    ));
    const details = makeElement("div", "dashboard-lesson-details");
    details.appendChild(makeElement("strong", "dashboard-lesson-subject", subjectName(lesson)));
    const meta = lessonMeta(lesson);
    details.appendChild(makeElement("span", "dashboard-lesson-room", meta.join(" · ") || "Keine Raum- oder Lehrerangabe"));
    row.appendChild(details);

    if (lesson.status === "cancelled" || lesson.status === "changed") {
      const label = lesson.status === "cancelled" ? "Entfällt" : "Geändert";
      const status = makeElement("span", "dashboard-lesson-status", label);
      status.dataset.status = lesson.status;
      row.appendChild(status);
    }
    elements.todayLessons.appendChild(row);
  });
}

function renderNotices(entries) {
  const notices = entries
    .filter((entry) => entry.lesson.status === "cancelled" || entry.lesson.status === "changed")
    .sort((first, second) => first.start - second.start);
  elements.notices.replaceChildren();

  if (!notices.length) {
    elements.notices.appendChild(makeElement("p", "dashboard-notice-empty", "Für die nächsten 7 Tage sind keine Stundenplanänderungen eingetragen."));
    return;
  }

  notices.forEach(function (entry) {
    const lesson = entry.lesson;
    const item = makeElement("article", "dashboard-notice");
    item.style.setProperty("--subject-hue", subjectColorHue(subjectName(lesson)).toFixed(2));
    const main = makeElement("div", "dashboard-notice__main");
    main.appendChild(makeElement("strong", "dashboard-notice__subject", subjectName(lesson)));
    main.appendChild(makeElement(
      "span",
      "dashboard-notice__meta",
      dateFormatter.format(entry.start) + " · " + timeFormatter.format(entry.start) + "–" + timeFormatter.format(entry.end)
    ));
    item.appendChild(main);
    const status = makeElement("span", "dashboard-notice__status", lesson.status === "cancelled" ? "Entfällt" : "Geändert");
    status.dataset.status = lesson.status;
    item.appendChild(status);
    elements.notices.appendChild(item);
  });
}

function taskDueLabel(value, today) {
  const due = new Date(value + "T00:00:00");
  const dueDay = new Date(due);
  dueDay.setHours(0, 0, 0, 0);
  const todayDay = new Date(today);
  todayDay.setHours(0, 0, 0, 0);
  const days = Math.round((dueDay - todayDay) / 86400000);
  if (days < 0) {
    const overdue = Math.abs(days);
    return overdue === 1 ? "Seit gestern überfällig" : "Seit " + overdue + " Tagen überfällig";
  }
  if (days === 0) return "Heute";
  if (days === 1) return "Morgen";
  return "In " + days + " Tagen";
}

function renderTaskPreview(tasks) {
  const today = new Date();
  const typeLabels = { test: "Test", exam: "Schularbeit", homework: "Hausübung", submission: "Abgabe" };
  elements.taskPreview.replaceChildren();
  if (!tasks.length) {
    const empty = makeElement("div", "dashboard-task-empty");
    empty.appendChild(makeElement("p", "", "Keine offenen Aufgaben eingetragen."));
    const link = makeElement("a", "dashboard-task-add", "Aufgabe eintragen →");
    link.href = "#aufgaben-lernen";
    empty.appendChild(link);
    elements.taskPreview.appendChild(empty);
    return;
  }

  tasks.slice(0, 3).forEach((task) => {
    const row = makeElement("a", "dashboard-task-row");
    row.href = "#aufgaben-lernen";
    const main = makeElement("span", "dashboard-task-row__main");
    main.appendChild(makeElement("strong", "dashboard-task-row__title", task.title));
    const subject = task.subject_name || "Fach nicht verfügbar";
    main.appendChild(makeElement(
      "span",
      "dashboard-task-row__meta",
      taskDueLabel(task.due_date, today) + " · " + (typeLabels[task.task_type] || "Aufgabe") + " in " + subject
    ));
    row.appendChild(main);
    row.appendChild(makeElement("span", "dashboard-task-row__arrow", "→"));
    elements.taskPreview.appendChild(row);
  });
}

async function loadTaskPreview(expectedDashboardRequest = requestNumber, signal) {
  const thisPreviewRequest = ++taskPreviewRequest;
  try {
    const tasks = await getUpcomingTasks(3, signal);
    if (expectedDashboardRequest === requestNumber && thisPreviewRequest === taskPreviewRequest) {
      renderTaskPreview(tasks);
    }
  } catch (error) {
    if (error.name === "AbortError" || expectedDashboardRequest !== requestNumber || thisPreviewRequest !== taskPreviewRequest) return;
    elements.taskPreview.replaceChildren(makeElement("p", "dashboard-task-error", "Anstehende Aufgaben konnten gerade nicht geladen werden."));
    const link = makeElement("a", "dashboard-task-add", "Aufgaben öffnen →");
    link.href = "#aufgaben-lernen";
    elements.taskPreview.appendChild(link);
  }
}

function renderAcademicSummary(subjectResult, grades) {
  const subjects = subjectResult.subjects;
  elements.subjectCount.textContent = String(subjects.length);
  elements.gradeCount.textContent = String(grades.length);
  const average = grades.length
    ? grades.reduce((sum, grade) => sum + Number(grade.grade), 0) / grades.length
    : null;
  elements.gradeAverage.textContent = average === null
    ? "—"
    : new Intl.NumberFormat("de-AT", { maximumFractionDigits: 2 }).format(average);
  elements.academicStatus.textContent = grades.length
    ? "Noten aus deinem lokalen SQLite-Speicher."
    : "Noch keine Noten eingetragen.";
  elements.academicStatus.dataset.state = "ready";
}

function renderAcademicUnavailable(message) {
  elements.subjectCount.textContent = "—";
  elements.gradeCount.textContent = "—";
  elements.gradeAverage.textContent = "—";
  elements.academicStatus.textContent = message;
  elements.academicStatus.dataset.state = "error";
}

async function loadDashboard() {
  if (activeController) {
    activeController.abort();
  }
  activeController = new AbortController();
  const controller = activeController;
  const thisRequest = ++requestNumber;
  lastLoadStartedAt = Date.now();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = addDays(today, 6);

  timetableEntries = [];
  nextLesson = null;
  elements.nextContent.replaceChildren(makeElement("p", "dashboard-loading", "Stundenplan wird geladen …"));
  elements.todayLessons.replaceChildren(makeElement("p", "dashboard-loading", "Unterricht wird geladen …"));
  elements.notices.replaceChildren(makeElement("p", "dashboard-loading", "Hinweise werden geladen …"));
  elements.taskPreview.replaceChildren(makeElement("p", "dashboard-loading", "Aufgaben werden geladen …"));
  elements.date.dateTime = dateKey(today);
  elements.date.textContent = dateFormatter.format(today);
  elements.refresh.disabled = true;
  setStatus("Stundenplan wird geladen …", "loading");
  const errors = [];
  let timetableFinished = false;
  let timetableAvailable = false;
  let academicsFinished = false;

  function updateLoadStatus() {
    if (thisRequest !== requestNumber) {
      return;
    }
    if (!timetableFinished) {
      setStatus("Stundenplan wird aus WebUntis geladen …", "loading");
      return;
    }
    if (!academicsFinished) {
      setStatus(
        timetableAvailable
          ? "Stundenplan live aus WebUntis · Fächer und Noten werden geladen …"
          : "Stundenplan nicht verfügbar · Fächer und Noten werden geladen …",
        timetableAvailable ? "loading" : "error"
      );
      return;
    }
    lastLoadedAt = Date.now();
    lastLoadedDate = dateKey(new Date());
    const additionalErrors = errors.filter((item) => item !== "Stundenplan");
    let message = "Live-Daten aus WebUntis · aktualisiert um " + timeFormatter.format(new Date());
    if (timetableAvailable && additionalErrors.length) {
      message = "Stundenplan live aus WebUntis · " + additionalErrors.join(" und ") + " nicht verfügbar.";
    } else if (!timetableAvailable) {
      message = additionalErrors.length
        ? "Stundenplan nicht verfügbar · " + additionalErrors.join(" und ") + " nicht verfügbar."
        : "Stundenplan nicht verfügbar.";
    }
    setStatus(message, errors.length && !timetableAvailable ? "error" : "connected");
  }

  const timetableRequest = getTimetable(today, end, controller.signal)
    .then(function (result) {
      if (thisRequest !== requestNumber) {
        return;
      }
      const entries = result.lessons.map(parseLesson).filter(Boolean);
      timetableEntries = entries;
      timetableAvailable = true;
      renderNextLesson(entries);
      renderToday(entries, today);
      renderNotices(entries);
    })
    .catch(function (error) {
      if (error.name === "AbortError" || thisRequest !== requestNumber) {
        return;
      }
      errors.push("Stundenplan");
      elements.nextContent.replaceChildren(makeElement("p", "dashboard-next-empty", error.message));
      elements.todayLessons.replaceChildren(makeElement("p", "dashboard-next-empty", "Der heutige Stundenplan ist gerade nicht verfügbar."));
      elements.notices.replaceChildren(makeElement("p", "dashboard-notice-empty", "Änderungen konnten nicht geladen werden."));
    })
    .finally(function () {
      if (thisRequest !== requestNumber) {
        return;
      }
      timetableFinished = true;
      elements.refresh.disabled = false;
      updateLoadStatus();
    });

  const academicRequest = getSubjects(controller.signal)
    .then(async function (subjectPayload) {
      if (thisRequest !== requestNumber) {
        return;
      }
      if (subjectPayload.grade_store_available === true) {
        const grades = await getGrades(controller.signal);
        if (thisRequest === requestNumber) {
          renderAcademicSummary(subjectPayload, grades);
        }
      } else {
        errors.push("Notenspeicher");
        elements.subjectCount.textContent = String(subjectPayload.subjects.length);
        elements.gradeCount.textContent = "—";
        elements.gradeAverage.textContent = "—";
        elements.academicStatus.textContent = subjectPayload.grade_store_message || "Der lokale Notenspeicher ist nicht verfügbar.";
        elements.academicStatus.dataset.state = "error";
      }
    })
    .catch(function (error) {
      if (error.name === "AbortError" || thisRequest !== requestNumber) {
        return;
      }
      errors.push(error.message.includes("SQLite") ? "Noten" : "Fächer und Noten");
      renderAcademicUnavailable(
        error.message.includes("SQLite")
          ? "Noten konnten gerade nicht aus SQLite geladen werden."
          : "Fächer und Noten sind gerade nicht verfügbar."
      );
    })
    .finally(function () {
      if (thisRequest !== requestNumber) {
        return;
      }
      academicsFinished = true;
      updateLoadStatus();
    });

  const taskRequest = loadTaskPreview(thisRequest, controller.signal);

  await Promise.all([timetableRequest, academicRequest, taskRequest]);
  if (thisRequest === requestNumber) {
    elements.refresh.disabled = false;
  }
}

elements.refresh.addEventListener("click", loadDashboard);
window.addEventListener("campusos:tasks-updated", function () {
  loadTaskPreview();
});
window.addEventListener("campusos:view-change", function (event) {
  if (event.detail.view === "dashboard") {
    updateCountdown();
    if (Date.now() - lastLoadedAt > 120000 && Date.now() - lastLoadStartedAt > 120000) {
      loadDashboard();
    }
  }
});

window.setInterval(function () {
  if (lastLoadedDate && lastLoadedDate !== dateKey(new Date()) && (!window.location.hash || window.location.hash === "#dashboard")) {
    loadDashboard();
    return;
  }
  updateCountdown();
}, 30000);
if (!window.location.hash || window.location.hash === "#dashboard") {
  loadDashboard();
}
