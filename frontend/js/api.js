function toDateParameter(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

export async function getTimetable(start, end, signal) {
  const query = new URLSearchParams({
    start: toDateParameter(start),
    end: toDateParameter(end)
  });

  let response;
  try {
    response = await fetch("/api/timetable?" + query.toString(), {
      headers: { Accept: "application/json" },
      signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw error;
    }
    throw new Error("Das Backend ist momentan nicht erreichbar.");
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload.detail === "string"
      ? payload.detail
      : "Der Stundenplan konnte nicht geladen werden.";
    throw new Error(message);
  }

  if (!payload || !Array.isArray(payload.lessons)) {
    throw new Error("Die Antwort des Backends enthält keinen gültigen Stundenplan.");
  }

  return payload;
}

async function requestJson(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers
      }
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw error;
    }
    throw new Error("Das Backend ist momentan nicht erreichbar.");
  }

  const payload = response.status === 204
    ? null
    : await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload && typeof payload.detail === "string"
      ? payload.detail
      : "Die Anfrage konnte nicht verarbeitet werden.";
    throw new Error(message);
  }

  return payload;
}

export async function getSubjects(signal) {
  const payload = await requestJson("/api/subjects", { signal });
  if (!payload || !Array.isArray(payload.subjects)) {
    throw new Error("Die Antwort des Backends enthält keine gültige Fächerliste.");
  }
  return payload;
}

export async function getGrades(signal) {
  const payload = await requestJson("/api/grades", { signal });
  if (!payload || !Array.isArray(payload.grades)) {
    throw new Error("Die Antwort des Backends enthält keine gültige Notenliste.");
  }
  return payload.grades;
}

export function createGrade(grade) {
  return requestJson("/api/grades", {
    method: "POST",
    body: JSON.stringify(grade)
  });
}

export function deleteGrade(id) {
  return requestJson("/api/grades/" + encodeURIComponent(id), { method: "DELETE" });
}
