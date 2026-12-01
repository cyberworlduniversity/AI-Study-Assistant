"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Search = require("../search.js");

const records = [
  { subject: "Python Programming", topic: { id: "py-functions", title: "Python Functions", summary: "A concept describing reusable blocks of code.", keywords: ["python", "function", "def"] } },
  { subject: "Computer Science", topic: { id: "algorithms", title: "Algorithms", summary: "A concept describing stepwise methods for solving problems.", keywords: ["algorithm", "steps"] } },
  { subject: "தமிழ் கணினி அறிவியல்", topic: { id: "ta-vars", title: "தமிழ் மாறிகள்", summary: "ஒரு நிரலில் பெயரிடப்பட்ட மதிப்பு.", keywords: ["மாறிகள்"] } },
];

test("prioritizes exact topic and keyword matches", () => {
  const results = Search.search(records, "Explain Python functions");
  assert.ok(results.length >= 1);
  assert.equal(results[0].topic.id, "py-functions");
});

test("returns no irrelevant or empty-query records", () => {
  assert.deepEqual(Search.search(records, "").map((item) => item.topic.id), []);
  assert.deepEqual(Search.search(records, "organic chemistry").map((item) => item.topic.id), []);
});

test("tokenizes Tamil Unicode and matches a Tamil topic", () => {
  assert.ok(Search.tokenize("தமிழ் மாறிகள்").length >= 1);
  const results = Search.search(records, "தமிழ் மாறிகள்");
  assert.equal(results[0].topic.id, "ta-vars");
});

test("search results are stable for tied records and honor a limit", () => {
  const first = Search.search(records, "concept", { limit: 1 });
  const second = Search.search(records, "concept", { limit: 1 });
  assert.equal(first.length, 1);
  assert.deepEqual(first, second);
});
