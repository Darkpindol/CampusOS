import { getTimetable } from "./api.js";

const weekdayNames = new Intl.DateTimeFormat("de-AT", { weekday: "short" });
const dateFormatter = new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "2-digit" });
const fullDateFormatter = new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "long", year: "numeric" });
const timeFormatter = new Intl.DateTimeFormat("de-AT", { hour: "2-digit", minute: "2-digit" });

const elements = {
  previous: document.querySelector("#previous-week"),
  next: document.querySelector("#next-week"),
  current: document.querySelector("#current-week"),
  refresh: document.querySelector("#refresh-week"),
  weekTitle: document.querySelector("#week-title"),
  weekRange: document.querySelector("#week-range"),
  status: document.querySelector("#connection-status"),
  calendarShell: document.querySelector("#calendar-shell"),
  calendarGrid: document.querySelector("#calendar-grid"),
  empty: document.querySelector("#empty-state"),
  error: document.querySelector("#error-state"),
  errorMessage: document.querySelector("#error-message")
};

let weekStart = mondayOf(new Date());
let activeController = null;
let requestNumber = 0;

function mondayOf(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  const offset = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - offset);
  return date;
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function setWeekLabels() {
  const friday = addDays(weekStart, 4);
  elements.weekTitle.textContent = "Stundenplan";
  elements.weekRange.textContent =
    fullDateFormatter.format(weekStart) + " – " + fullDateFormatter.format(friday);
}

function setStatus(message, state) {
  elements.status.textContent = message;
  elements.status.dataset.state = state;
}

function clearCalendar() {
  elements.calendarGrid.replaceChildren();
  elements.calendarShell.hidden = true;
  elements.empty.hidden = true;
  elements.error.hidden = true;
}

function makeElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function minutesSinceMidnight(date) {
  return date.getHours() * 60 + date.getMinutes();
}

function renderCalendar(lessons) {
  clearCalendar();

  if (lessons.length === 0) {
    elements.empty.hidden = false;
    return;
  }

  const validLessons = lessons
    .map(function (lesson) {
      return {
        lesson: lesson,
        start: new Date(lesson.start),
        end: new Date(lesson.end)
      };
    })
    .filter(function (entry) {
      return !Number.isNaN(entry.start.getTime())
        && !Number.isNaN(entry.end.getTime())
        && entry.end > entry.start;
    });

  if (validLessons.length === 0) {
    elements.errorMessage.textContent = "WebUntis hat keine Stunden mit gültigen Zeitangaben geliefert.";
    elements.error.hidden = false;
    return;
  }

  const visibleDates = [];
  for (let day = 0; day < 5; day += 1) {
    visibleDates.push(addDays(weekStart, day));
  }

  let firstMinute = Math.min.apply(null, validLessons.map(function (entry) {
    return minutesSinceMidnight(entry.start);
  }));
  let lastMinute = Math.max.apply(null, validLessons.map(function (entry) {
    return minutesSinceMidnight(entry.end);
  }));

  firstMinute = Math.floor(firstMinute / 60) * 60;
  lastMinute = Math.ceil(lastMinute / 60) * 60;
  if (lastMinute <= firstMinute) {
    lastMinute = firstMinute + 60;
  }

  const pixelsPerMinute = 1;
  const trackHeight = Math.max(420, (lastMinute - firstMinute) * pixelsPerMinute);
  const grid = elements.calendarGrid;

  grid.appendChild(makeElement("div", "calendar-corner"));
  visibleDates.forEach(function (date) {
    const header = makeElement("div", "calendar-day-header");
    header.appendChild(makeElement("span", "calendar-day-name", weekdayNames.format(date)));
    header.appendChild(makeElement("span", "calendar-day-date", dateFormatter.format(date)));
    grid.appendChild(header);
  });

  const timeAxis = makeElement("div", "calendar-time-axis");
  timeAxis.style.height = trackHeight + "px";
  for (let minute = firstMinute; minute <= lastMinute; minute += 60) {
    const labelDate = new Date(weekStart);
    labelDate.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
    const label = makeElement("span", "time-label", timeFormatter.format(labelDate));
    label.style.top = ((minute - firstMinute) * pixelsPerMinute) + "px";
    timeAxis.appendChild(label);
  }
  grid.appendChild(timeAxis);

  const tracks = new Map();
  visibleDates.forEach(function (date) {
    const track = makeElement("div", "calendar-day-track");
    track.style.height = trackHeight + "px";
    tracks.set(dateKey(date), track);
    grid.appendChild(track);
  });

  validLessons.forEach(function (entry) {
    const track = tracks.get(dateKey(entry.start));
    if (!track) {
      return;
    }

    const lesson = entry.lesson;
    const startOffset = minutesSinceMidnight(entry.start) - firstMinute;
    const duration = minutesSinceMidnight(entry.end) - minutesSinceMidnight(entry.start);
    const card = makeElement("article", "lesson-card");
    const subject = typeof lesson.subject === "string" && lesson.subject.trim()
      ? lesson.subject.trim()
      : "Unterricht";
    const startText = timeFormatter.format(entry.start);
    const endText = timeFormatter.format(entry.end);

    card.dataset.status = lesson.status || "scheduled";
    card.style.top = Math.max(0, startOffset) + "px";
    card.style.height = Math.max(38, duration - 3) + "px";
    card.setAttribute("aria-label", subject + ", " + startText + " bis " + endText);
    card.appendChild(makeElement("span", "lesson-title", subject));

    const details = [];
    if (typeof lesson.room === "string" && lesson.room.trim()) {
      details.push(lesson.room.trim());
    }
    if (typeof lesson.teacher === "string" && lesson.teacher.trim()) {
      details.push(lesson.teacher.trim());
    }
    details.push(startText + "–" + endText);
    card.appendChild(makeElement("span", "lesson-meta", details.join(" · ")));

    if (lesson.status === "cancelled") {
      card.appendChild(makeElement("span", "lesson-status", "Entfällt"));
    } else if (lesson.status === "changed") {
      card.appendChild(makeElement("span", "lesson-status", "Geändert"));
    }

    track.appendChild(card);
  });

  elements.calendarShell.hidden = false;
}

async function loadWeek() {
  const thisRequest = ++requestNumber;
  if (activeController) {
    activeController.abort();
  }

  activeController = new AbortController();
  const start = new Date(weekStart);
  const end = addDays(weekStart, 4);

  setWeekLabels();
  clearCalendar();
  setStatus("Stundenplan wird geladen …", "loading");

  try {
    const result = await getTimetable(start, end, activeController.signal);
    if (thisRequest !== requestNumber) {
      return;
    }

    renderCalendar(result.lessons);
    if (elements.error.hidden) {
      const updatedAt = new Intl.DateTimeFormat("de-AT", {
        hour: "2-digit",
        minute: "2-digit"
      }).format(new Date());
      setStatus("Live-Daten aus WebUntis · aktualisiert um " + updatedAt, "connected");
    } else {
      setStatus("WebUntis-Daten konnten nicht dargestellt werden.", "error");
    }
  } catch (error) {
    if (error.name === "AbortError" || thisRequest !== requestNumber) {
      return;
    }
    clearCalendar();
    elements.errorMessage.textContent = error.message;
    elements.error.hidden = false;
    setStatus("Keine Verbindung zu WebUntis", "error");
  }
}

elements.previous.addEventListener("click", function () {
  weekStart = addDays(weekStart, -7);
  loadWeek();
});
elements.next.addEventListener("click", function () {
  weekStart = addDays(weekStart, 7);
  loadWeek();
});
elements.current.addEventListener("click", function () {
  weekStart = mondayOf(new Date());
  loadWeek();
});
elements.refresh.addEventListener("click", loadWeek);

loadWeek();