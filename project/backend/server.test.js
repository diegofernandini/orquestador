import { describe, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app } from "./server.js";

describe("API", () => {
  test("GET /api/blackboard returns JSON with content string", async () => {
    const res = await request(app).get("/api/blackboard");
    assert.equal(res.status, 200);
    assert.ok(typeof res.body.content === "string");
  });

  test("POST /api/chat without userInput returns 400", async () => {
    const res = await request(app).post("/api/chat").send({});
    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  test("GET /api/models returns JSON with models array", async () => {
    const res = await request(app).get("/api/models");
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.models));
  });
});
