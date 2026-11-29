import { createGrade, deleteGrade, getGrades, getSubjects } from "./api.js";
import { subjectColorHue } from "./subject-color.js";

const elements = {
  refresh: document.querySelector("#refresh-subjects"),
  schoolyear: document.querySelector("#subjects-schoolyear"),
  subjectsStatus: document.querySelector("#subjects-status"),
  subjectsGrid: document.querySelector("#subjects-grid"),
  subjectsEmpty: document.querySelector("#subjects-empty"),
  gradeStoreStatus: document.querySelector("#grade-store-status"),
  gradeFields: document.querySelector("#grade-fields"),
  gradeForm: document.querySelector("#grade-form"),
  subjectSelect: document.querySelector("#grade-subject"),
  gradeDate: document.querySelector("#grade-date"),
  gradeMessage: document.querySelector("#grade-message"),
  gradeList: document.querySelector("#grade-list"),
  gradesEmpty: document.querySelector("#grades-empty")
};

let subjects = [];
let grades = [];
let gradeStoreAvailable = false;
let loaded = false;
let loading = false;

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

function localDateValue(value = new Date()) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function formatGrade(value) {
  return new Intl.NumberFormat("de-AT", { maximumFractionDigits: 2 }).format(Number(value));
}

function formatDate(value) {
  if (!value) {
    return "";
  }
  const date = new Date(value + "T00:00:00");
  return new Intl.DateTimeFormat("de-AT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

function gradesBySubject() {
  const grouped = new Map();
  grades.forEach(function (grade) {
    const key = String(grade.subject_id);
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }
    grouped.get(key).push(Number(grade.grade));
  });
  return grouped;
}

function renderSubjects() {
  const groupedGrades = gradesBySubject();
  elements.subjectsGrid.replaceChildren();
  elements.subjectsEmpty.hidden = subjects.length > 0;
  elements.subjectsGrid.hidden = subjects.length === 0;

  subjects.forEach(function (subject) {
    const card = makeElement("article", "subject-card");
    card.style.setProperty("--subject-hue", subjectColorHue(subject.name).toFixed(2));

    const heading = makeElement("div", "subject-card__heading");
    heading.appendChild(makeElement("span", "subject-card__name", subject.name));

    const subjectGrades = groupedGrades.get(String(subject.id)) || [];
    const average = subjectGrades.length
      ? subjectGrades.reduce((sum, value) => sum + value, 0) / subjectGrades.length
      : null;
    heading.appendChild(makeElement(
      "span",
      "subject-card__average",
      average === null ? "Ø —" : "Ø " + formatGrade(average)
    ));
    card.appendChild(heading);

    const longName = subject.long_name && subject.long_name !== subject.name
      ? subject.long_name
      : "";
    card.appendChild(makeElement("div", "subject-card__long-name", longName));
    const gradeCount = subjectGrades.length === 1 ? "1 Note" : subjectGrades.length + " Noten";
    card.appendChild(makeElement("p", "subject-card__meta", gradeCount));
    elements.subjectsGrid.appendChild(card);
  });

  const currentValue = elements.subjectSelect.value;
  const options = [makeElement("option", "", "Fach auswählen")];
  options[0].value = "";
  subjects.forEach(function (subject) {
    const option = makeElement("option", "", subject.name);
    option.value = String(subject.id);
    options.push(option);
  });
  elements.subjectSelect.replaceChildren(...options);
  if (subjects.some((subject) => String(subject.id) === currentValue)) {
    elements.subjectSelect.value = currentValue;
  }
}

function renderGrades() {
  const gradesAvailable = gradeStoreAvailable && grades.length > 0;
  elements.gradeList.replaceChildren();
  elements.gradeList.hidden = !gradesAvailable;
  elements.gradesEmpty.hidden = !gradeStoreAvailable || grades.length > 0;

  grades.forEach(function (grade) {
    const row = makeElement("article", "grade-row");
    const subject = subjects.find((item) => String(item.id) === String(grade.subject_id));
    row.style.setProperty("--subject-hue", subjectColorHue(subject?.name || grade.subject_name).toFixed(2));

    const details = makeElement("div", "grade-row__details");
    details.appendChild(makeElement("span", "grade-row__subject", grade.subject_name));
    if (grade.assessment) {
      details.appendChild(makeElement("span", "grade-row__assessment", grade.assessment));
    }
    details.appendChild(makeElement("time", "grade-row__date", formatDate(grade.graded_on)));
    row.appendChild(details);
    row.appendChild(makeElement("strong", "grade-row__value", formatGrade(grade.grade)));

    const remove = makeElement("button", "grade-row__delete", "×");
    remove.type = "button";
    remove.dataset.gradeId = String(grade.id);
    remove.setAttribute("aria-label", "Note aus " + grade.subject_name + " löschen");
    row.appendChild(remove);
    elements.gradeList.appendChild(row);
  });
}

function setGradeStoreStatus(message, state) {
  elements.gradeStoreStatus.textContent = message;
  elements.gradeStoreStatus.dataset.state = state;
}

async function loadSubjects(force = false) {
  if (loading || (loaded && !force)) {
    return;
  }

  loading = true;
  elements.subjectsStatus.textContent = "Fächer aus WebUntis werden geladen …";
  elements.subjectsStatus.dataset.state = "loading";
  elements.gradeMessage.textContent = "";

  try {
    const result = await getSubjects();
    subjects = result.subjects;
    elements.schoolyear.textContent = result.schoolyear
      ? "Schuljahr " + result.schoolyear
      : "Aktuelles Schuljahr";
    elements.subjectsStatus.textContent = subjects.length === 1
      ? "1 Fach aus WebUntis geladen."
      : subjects.length + " Fächer aus WebUntis geladen.";
    elements.subjectsStatus.dataset.state = "connected";

    gradeStoreAvailable = result.grade_store_available === true;
    grades = [];
    if (gradeStoreAvailable) {
      try {
        grades = await getGrades();
        setGradeStoreStatus("Noten werden lokal in SQLite gespeichert.", "ready");
      } catch (error) {
        gradeStoreAvailable = false;
        setGradeStoreStatus(error.message, "error");
      }
    } else {
      setGradeStoreStatus(result.grade_store_message || "SQLite ist noch nicht verfügbar.", "error");
    }

    elements.gradeFields.disabled = !gradeStoreAvailable || subjects.length === 0;
    if (!elements.gradeDate.value) {
      elements.gradeDate.value = localDateValue();
    }
    renderSubjects();
    renderGrades();
    loaded = true;
  } catch (error) {
    elements.subjectsStatus.textContent = error.message;
    elements.subjectsStatus.dataset.state = "error";
    subjects = [];
    grades = [];
    gradeStoreAvailable = false;
    elements.gradeFields.disabled = true;
    elements.subjectsGrid.replaceChildren();
    elements.subjectsGrid.hidden = true;
    elements.subjectsEmpty.hidden = true;
    elements.gradeList.replaceChildren();
    elements.gradeList.hidden = true;
    elements.gradesEmpty.hidden = true;
    setGradeStoreStatus("Fächer konnten nicht geladen werden; deshalb sind Noten derzeit nicht verfügbar.", "error");
  } finally {
    loading = false;
  }
}

async function reloadGrades() {
  if (!gradeStoreAvailable) {
    return;
  }
  try {
    grades = await getGrades();
    renderSubjects();
    renderGrades();
    elements.gradeMessage.textContent = "";
  } catch (error) {
    elements.gradeMessage.textContent = error.message;
  }
}

elements.refresh.addEventListener("click", function () {
  loaded = false;
  loadSubjects(true);
});

elements.gradeForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (!gradeStoreAvailable) {
    return;
  }

  const formData = new FormData(elements.gradeForm);
  const grade = {
    subject_id: Number(formData.get("subject_id")),
    grade: Number(formData.get("grade")),
    assessment: String(formData.get("assessment") || "").trim(),
    graded_on: String(formData.get("graded_on"))
  };

  try {
    await createGrade(grade);
    elements.gradeForm.reset();
    elements.gradeDate.value = localDateValue();
    elements.gradeMessage.textContent = "Note gespeichert.";
    await reloadGrades();
  } catch (error) {
    elements.gradeMessage.textContent = error.message;
  }
});

elements.gradeList.addEventListener("click", async function (event) {
  const removeButton = event.target.closest("[data-grade-id]");
  if (!removeButton || !window.confirm("Diese Note wirklich löschen?")) {
    return;
  }

  try {
    await deleteGrade(removeButton.dataset.gradeId);
    await reloadGrades();
  } catch (error) {
    elements.gradeMessage.textContent = error.message;
  }
});

window.addEventListener("campusos:view-change", function (event) {
  if (event.detail.view === "subjects") {
    loadSubjects();
  }
});

if (window.location.hash === "#noten-faecher") {
  loadSubjects();
}
