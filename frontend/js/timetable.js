import { getTimetable } from "./api.js";
import { subjectColorHue } from "./subject-color.js";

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
let nowMarkerState = null;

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
  nowMarkerState = null;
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

function updateNowMarker() {
  if (!nowMarkerState) {
    return;
  }

  const now = new Date();
  const todayKey = dateKey(now);
  elements.calendarGrid.querySelectorAll(".calendar-day-header, .calendar-day-track").forEach(function (dayCell) {
    const isHeader = dayCell.classList.contains("calendar-day-header");
    const isToday = dayCell.dataset.date === todayKey;
    dayCell.classList.toggle(isHeader ? "calendar-day-header--today" : "calendar-day-track--today", isToday);
    if (isHeader) {
      if (isToday) {
        dayCell.setAttribute("aria-current", "date");
      } else {
        dayCell.removeAttribute("aria-current");
      }
    }
  });

  const oldLine = nowMarkerState.todayTrack?.querySelector(".calendar-now-line");
  if (oldLine) {
    oldLine.remove();
  }
  const oldLabel = nowMarkerState.timeAxis.querySelector(".calendar-now-label");
  if (oldLabel) {
    oldLabel.remove();
  }

  const todayTrack = nowMarkerState.tracks.get(todayKey);
  const nowMinute = minutesSinceMidnight(now);
  if (!todayTrack || nowMinute < nowMarkerState.firstMinute || nowMinute > nowMarkerState.lastMinute) {
    nowMarkerState.todayTrack = null;
    return;
  }

  const top = (nowMinute - nowMarkerState.firstMinute) * nowMarkerState.pixelsPerMinute;
  const line = makeElement("span", "calendar-now-line");
  line.setAttribute("aria-label", "Jetzt, " + timeFormatter.format(now));
  line.style.top = top + "px";
  todayTrack.appendChild(line);

  const label = makeElement("span", "calendar-now-label", "Jetzt");
  label.title = timeFormatter.format(now);
  label.style.top = top + "px";
  nowMarkerState.timeAxis.appendChild(label);
  nowMarkerState.todayTrack = todayTrack;
}

function normalizedLessonValue(value) {
  return typeof value === "string" ? value.trim().toLocaleLowerCase("de-AT") : "";
}

function canMergeDoubleLesson(previous, next, breakMinutes) {
  const previousLesson = previous.lesson;
  const nextLesson = next.lesson;
  const fields = ["subject", "room", "teacher", "status", "note"];

  if (breakMinutes < 0 || breakMinutes > 15) {
    return false;
  }

  if (dateKey(previous.start) !== dateKey(next.start)) {
    return false;
  }

  if (!normalizedLessonValue(previousLesson.subject)) {
    return false;
  }

  return fields.every(function (field) {
    return normalizedLessonValue(previousLesson[field]) === normalizedLessonValue(nextLesson[field]);
  });
}

function mergeDoubleLessons(lessons) {
  const lessonGroups = new Map();

  lessons.forEach(function (entry) {
    const lesson = entry.lesson;
    const groupKey = JSON.stringify([
      dateKey(entry.start),
      normalizedLessonValue(lesson.subject),
      normalizedLessonValue(lesson.room),
      normalizedLessonValue(lesson.teacher),
      normalizedLessonValue(lesson.status),
      normalizedLessonValue(lesson.note)
    ]);

    if (!lessonGroups.has(groupKey)) {
      lessonGroups.set(groupKey, []);
    }
    lessonGroups.get(groupKey).push(entry);
  });

  const merged = [];
  lessonGroups.forEach(function (group) {
    const sortedGroup = group.slice().sort(function (first, second) {
      return first.start - second.start;
    });
    const mergedGroup = [];

    sortedGroup.forEach(function (entry) {
      const previous = mergedGroup[mergedGroup.length - 1];
      if (previous) {
        const breakMinutes = (entry.start.getTime() - previous.end.getTime()) / 60000;
        if (canMergeDoubleLesson(previous, entry, breakMinutes)) {
          previous.end = entry.end;
          previous.periodCount += entry.periodCount || 1;
          return;
        }
      }

      mergedGroup.push({
        lesson: entry.lesson,
        start: entry.start,
        end: entry.end,
        periodCount: 1
      });
    });

    merged.push.apply(merged, mergedGroup);
  });

  return merged.sort(function (first, second) {
    return first.start - second.start;
  });
}
function renderCalendar(lessons, schoolTimeMarkers) {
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

  const displayLessons = mergeDoubleLessons(validLessons);
  const visibleDates = [];
  for (let day = 0; day < 5; day += 1) {
    visibleDates.push(addDays(weekStart, day));
  }

  const schoolTimeMinutes = Array.isArray(schoolTimeMarkers)
    ? schoolTimeMarkers.filter(function (minute) {
        return Number.isInteger(minute) && minute >= 0 && minute <= 1440;
      })
    : [];
  const lessonStartMinutes = validLessons.map(function (entry) {
    return minutesSinceMidnight(entry.start);
  });
  const lessonEndMinutes = validLessons.map(function (entry) {
    return minutesSinceMidnight(entry.end);
  });
  const allStartMarkers = lessonStartMinutes.concat(schoolTimeMinutes);
  const allEndMarkers = lessonEndMinutes.concat(schoolTimeMinutes);
  let firstMinute = Math.min.apply(null, allStartMarkers);
  let lastMinute = Math.max.apply(null, allEndMarkers);
  if (lastMinute <= firstMinute) {
    lastMinute = firstMinute + 60;
  }

  const pixelsPerMinute = 1;
  const trackHeight = Math.max(420, (lastMinute - firstMinute) * pixelsPerMinute);
  const grid = elements.calendarGrid;

  grid.appendChild(makeElement("div", "calendar-corner"));
  visibleDates.forEach(function (date) {
    const header = makeElement("div", "calendar-day-header");
    header.dataset.date = dateKey(date);
    header.appendChild(makeElement("span", "calendar-day-name", weekdayNames.format(date)));
    header.appendChild(makeElement("span", "calendar-day-date", dateFormatter.format(date)));
    grid.appendChild(header);
  });

  const timeMarkerMinutes = new Set(schoolTimeMinutes);
  validLessons.forEach(function (entry) {
    timeMarkerMinutes.add(minutesSinceMidnight(entry.start));
    timeMarkerMinutes.add(minutesSinceMidnight(entry.end));
  });

  const orderedTimeMarkers = Array.from(timeMarkerMinutes).sort(function (first, second) {
    return first - second;
  });
  const timeAxis = makeElement("div", "calendar-time-axis");
  timeAxis.style.height = trackHeight + "px";
  orderedTimeMarkers.forEach(function (minute, index) {
    const labelDate = new Date(weekStart);
    labelDate.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
    const label = makeElement("span", "time-label", timeFormatter.format(labelDate));
    const previousMinute = orderedTimeMarkers[index - 1];
    const nextMinute = orderedTimeMarkers[index + 1];


    if (nextMinute !== undefined && nextMinute - minute < 10) {
      label.classList.add("time-label--dense-before");
    } else if (previousMinute !== undefined && minute - previousMinute < 10) {
      label.classList.add("time-label--dense-after");
    }

    label.style.top = ((minute - firstMinute) * pixelsPerMinute) + "px";
    timeAxis.appendChild(label);
  });
  grid.appendChild(timeAxis);

  const tracks = new Map();
  visibleDates.forEach(function (date) {
    const track = makeElement("div", "calendar-day-track");
    track.dataset.date = dateKey(date);
    track.style.height = trackHeight + "px";
    orderedTimeMarkers.forEach(function (minute) {
      const marker = makeElement("span", "calendar-time-mark");
      marker.setAttribute("aria-hidden", "true");
      marker.style.top = ((minute - firstMinute) * pixelsPerMinute) + "px";
      track.appendChild(marker);
    });
    tracks.set(dateKey(date), track);
    grid.appendChild(track);
  });

  displayLessons.forEach(function (entry) {
    const track = tracks.get(dateKey(entry.start));
    if (!track) {
      return;
    }

    const lesson = entry.lesson;
    const startOffset = minutesSinceMidnight(entry.start) - firstMinute;
    const duration = minutesSinceMidnight(entry.end) - minutesSinceMidnight(entry.start);
    const cardClasses = ["lesson-card"];
    if (entry.periodCount > 1) {
      cardClasses.push("lesson-card--double");
    }
    if (duration < 50) {
      cardClasses.push("lesson-card--short");
    }
    const card = makeElement("article", cardClasses.join(" "));
    const subject = typeof lesson.subject === "string" && lesson.subject.trim()
      ? lesson.subject.trim()
      : "Unterricht";
    card.style.setProperty("--subject-hue", subjectColorHue(subject).toFixed(2));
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
    if (entry.periodCount > 1) {
      const periodLabel = entry.periodCount === 2
        ? "Doppelstunde"
        : entry.periodCount + " Unterrichtsstunden";
      card.appendChild(makeElement("span", "lesson-period-count", periodLabel));
    }

    if (lesson.status === "cancelled") {
      card.appendChild(makeElement("span", "lesson-status", "Entfällt"));
    } else if (lesson.status === "changed") {
      card.appendChild(makeElement("span", "lesson-status", "Geändert"));
    }

    track.appendChild(card);
  });

  nowMarkerState = {
    firstMinute,
    lastMinute,
    pixelsPerMinute,
    timeAxis,
    tracks,
    todayTrack: null
  };
  elements.calendarShell.hidden = false;
  updateNowMarker();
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

    renderCalendar(result.lessons, result.time_markers);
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
window.setInterval(updateNowMarker, 60000);

loadWeek();
