const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const mongoose = require("mongoose");
const router = require("../routes/research");
test("Research access, customer scope, status validation and stale revisions", async (t) => {
  const tenantId = "6af2c94a9d29730751ed2d01",
    customer = "111111111111111111111111";
  const app = express();
  let actor = { name: "Tester", role: "Employee", activeModules: [] };
  let tenant = tenantId;
  app.use(
    express.json(),
    (req, res, next) => {
      req.user = { userId: "test", tenantId: tenant };
      next();
    },
    router,
  );
  const server = app.listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  t.after(() => server.close());
  const endpoint = "http://127.0.0.1:" + server.address().port + "/";
  t.mock.method(mongoose.model("User"), "findOne", async () => actor);
  t.mock.method(
    mongoose.model("Customer"),
    "exists",
    async (f) => f._id === customer && f.tenantId === tenantId,
  );
  const Revision = mongoose.model("ResearchRevision");
  let last = null;
  t.mock.method(Revision, "findOne", (filter) => ({
    sort: async () => {
      assert.deepEqual(filter, { tenantId, customer });
      return last;
    },
  }));
  t.mock.method(Revision, "create", async (data) => (last = data));
  const study = {
    brands: [{ name: "Client", type: "Our client" }],
    reports: Array(7).fill("Not started"),
    answers: { "0-1": { status: "Done" } },
  };
  const post = async (id = customer) =>
    (
      await fetch(endpoint + id, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ study, revision: 0 }),
      })
    ).status;
  assert.equal(await post(), 403);
  actor.activeModules = ["projects"];
  tenant = "222222222222222222222222";
  assert.equal(await post(), 403);
  tenant = tenantId;
  assert.equal(await post("333333333333333333333333"), 404);
  assert.equal(await post(), 400);
  study.answers["0-1"] = {
    status: "N/A",
    reason: "Not applicable to this business",
  };
  assert.equal(await post(), 200);
  assert.equal(last.author, "Tester");
  assert.equal(await post(), 409);
});
