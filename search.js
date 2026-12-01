"use strict";

(function attachStudySearch(root) {
  const STOP_WORDS = new Set(["what", "is", "the", "a", "an", "in", "on", "of", "for", "to", "about", "please", "explain", "show", "give", "me", "tell", "with", "and", "or", "மற்றும்", "ஒரு"]);

  function tokenize(text) {
    return String(text || "").toLocaleLowerCase().normalize("NFKC")
      .split(/[^\p{L}\p{N}+#.]+/u)
      .filter((word) => word.length > 1 && !STOP_WORDS.has(word));
  }

  function score(record, terms) {
    const topic = record.topic || record;
    const subject = String(record.subject || topic.subject || "").toLocaleLowerCase();
    const title = String(topic.title || topic.topic || "").toLocaleLowerCase();
    const keywords = (topic.keywords || []).join(" ").toLocaleLowerCase();
    const fields = [topic.summary, topic.definition, topic.explanation, topic.points, topic.example, topic.flow, topic.subtopic]
      .map((value) => String(value || "").toLocaleLowerCase());
    let result = 0;
    for (const term of terms) {
      if (title.includes(term)) result += 12;
      if (keywords.includes(term)) result += 8;
      if (subject.includes(term)) result += 5;
      if (fields.some((value) => value.includes(term))) result += 2;
    }
    const phrase = terms.join(" ");
    if (phrase.length > 2 && title.includes(phrase)) result += 8;
    return result;
  }

  function search(records, query, options = {}) {
    const terms = tokenize(query);
    if (!terms.length || !Array.isArray(records)) return [];
    const limit = Number.isInteger(options.limit) && options.limit > 0 ? options.limit : records.length;
    return records.map((record, index) => ({ record, index, score: score(record, terms) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, limit)
      .map(({ record, score: recordScore }) => ({ ...record, score: recordScore }));
  }

  const api = Object.freeze({ tokenize, score, search });
  root.StudySearch = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
