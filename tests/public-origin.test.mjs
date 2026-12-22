import test from "node:test";
import assert from "node:assert/strict";
import { getPublicAppOrigin } from "../src/lib/public-origin.mjs";

test("prefers the explicitly configured public app origin", () => {
  assert.equal(
    getPublicAppOrigin(new Headers({ host: "0.0.0.0:10000" }), {
      APP_BASE_URL: "https://abodi-chat.onrender.com/",
      RENDER_EXTERNAL_URL: "https://other.onrender.com",
    }),
    "https://abodi-chat.onrender.com",
  );
});

test("uses Render's external URL when no app URL is configured", () => {
  assert.equal(
    getPublicAppOrigin(new Headers(), { RENDER_EXTERNAL_URL: "https://abodi-chat.onrender.com" }),
    "https://abodi-chat.onrender.com",
  );
});

test("uses the forwarded public host but rejects an internal bind address", () => {
  assert.equal(
    getPublicAppOrigin(new Headers({
      "x-forwarded-host": "abodi-chat.onrender.com",
      "x-forwarded-proto": "https",
      host: "0.0.0.0:10000",
    }), {}),
    "https://abodi-chat.onrender.com",
  );
  assert.equal(
    getPublicAppOrigin(new Headers({ host: "0.0.0.0:10000" }), {}),
    "https://abodi-chat.onrender.com",
  );
});

test("does not accept an internal or malformed configured origin", () => {
  assert.equal(
    getPublicAppOrigin(new Headers(), { APP_BASE_URL: "http://0.0.0.0:10000" }),
    "https://abodi-chat.onrender.com",
  );
});
