import test from "node:test";
import assert from "node:assert/strict";
import { MAX_DRAFT_LENGTH, parseClientMessage } from "../server/live-protocol.mjs";

test("accepts a normal live draft", () => {
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "draft", content: "مرحبا" })), {
    type: "draft",
    content: "مرحبا",
  });
});

test("accepts clearing a draft without retaining text", () => {
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "clear", content: "" })), {
    type: "clear",
    content: "",
  });
});

test("accepts completing a message", () => {
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "complete", content: "تم" })), {
    type: "complete",
    content: "تم",
  });
});

test("rejects malformed, unknown, and structurally invalid messages", () => {
  assert.equal(parseClientMessage("{"), null);
  assert.equal(parseClientMessage(JSON.stringify({ type: "admin", content: "x" })), null);
  assert.equal(parseClientMessage(JSON.stringify({ type: "draft" })), null);
  assert.equal(parseClientMessage(JSON.stringify(["draft", "x"])), null);
});

test("enforces the 10,000-character draft limit", () => {
  assert.equal(parseClientMessage(JSON.stringify({ type: "draft", content: "x".repeat(MAX_DRAFT_LENGTH) })).content.length, MAX_DRAFT_LENGTH);
  assert.equal(parseClientMessage(JSON.stringify({ type: "draft", content: "x".repeat(MAX_DRAFT_LENGTH + 1) })), null);
});

test("rejects clear messages that carry text", () => {
  assert.equal(parseClientMessage(JSON.stringify({ type: "clear", content: "old text" })), null);
});
