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