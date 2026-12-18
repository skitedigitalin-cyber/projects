const router = require("express").Router();
const mongoose = require("mongoose");
const User = require("../models/User");
const Customer = require("../models/Customer");

// Immutable revisions keep earlier reviews accessible and prevent silent overwrites.
const scope = { tenantId: mongoose.ObjectId, customer: mongoose.ObjectId };
const schema = new mongoose.Schema(
  { ...scope, revision: Number, study: Object, author: String },
  { timestamps: true },
);
schema.index({ tenantId: 1, customer: 1, revision: -1 }, { unique: true });
const Revision = mongoose.model("ResearchRevision", schema);
const Evidence = mongoose.model(
  "ResearchEvidence",
  new mongoose.Schema({ ...scope, data: Buffer }),
);
router.use(async (req, res, next) => {
  try {
    const { tenantId, userId } = req.user;
    if (tenantId !== "6af2c94a9d29730751ed2d01") return res.sendStatus(403);
    const actor = await User.findOne({ _id: userId, tenantId });
    if (
      !actor ||
      actor.isActive === false ||
      (!["Admin", "CEO"].includes(actor.role) &&
        !actor.activeModules?.includes("projects"))
    )
      return res.sendStatus(403);
    res.locals.author = actor.name;
    next();
  } catch (e) {
    next(e);
  }
});
router.get("/", async (req, res, next) => {
  try {
    res.json(
      await Customer.find({ tenantId: req.user.tenantId })
        .select("companyName customerName")
        .sort({ companyName: 1 }),
    );
  } catch (e) {
    next(e);
  }
});
router.use("/:customer", async (req, res, next) => {
  try {
    const { customer } = req.params,
      { tenantId } = req.user;
    if (
      !mongoose.isObjectIdOrHexString(customer) ||
      !(await Customer.exists({ _id: customer, tenantId }))
    )
      return res.sendStatus(404);
    res.locals.scope = { customer, tenantId };
    next();
  } catch (e) {
    next(e);
  }
});
router.get("/:customer", async (req, res, next) => {
  try {
    const filter = res.locals.scope;
    const history = await Revision.find(filter, "revision createdAt author")
      .sort({ revision: -1 })
      .lean();
    const revision = Number(req.query.revision) || history[0]?.revision;
    const record = revision
      ? await Revision.findOne({ ...filter, revision })
      : null;
    res.json({
      history,
      study: record?.study,
      revision: record?.revision || 0,
    });
  } catch (e) {
    next(e);
  }
});
function validStudy(study) {
  if (
    !Array.isArray(study?.brands) ||
    !study.brands.length ||
    !study.brands.every(
      (b) =>
        typeof b?.name === "string" &&
        b.name.trim() &&
        typeof b.type === "string",
    )
  )
    return false;
  if (
    !Array.isArray(study.reports) ||
    study.reports.length !== 7 ||
    !study.reports.every((s) =>
      ["Not started", "In progress", "Draft", "Completed"].includes(s),
    )
  )
    return false;
  if (
    !study.answers ||
    typeof study.answers !== "object" ||
    Array.isArray(study.answers)
  )
    return false;
  return Object.entries(study.answers).every(([key, a]) => {
    if (!/^\d+-\d+$/.test(key)) return false;
    const [brand, n] = key.split("-").map(Number);
    if (
      !study.brands[brand] ||
      n < 1 ||
      n > 140 ||
      (brand && (n < 37 || n > 117))
    )
      return false;
    if (!["Not started", "In progress", "Done", "N/A"].includes(a?.status))
      return false;
    if (a.status === "N/A")
      return typeof a.reason === "string" && a.reason.trim().length > 0;
    if (
      a.status === "Done" &&
      (!["Verified", "Estimated", "Unavailable"].includes(a.confidence) ||
        !Number.isFinite(Date.parse(a.date)))
    )
      return false;
    if (a.notes || a.status === "Done") {
      try {
        return ["http:", "https:"].includes(new URL(a.source).protocol);
      } catch {
        return false;
      }
    }
    return true;
  });
}
router.post("/:customer", async (req, res, next) => {
  try {
    const { revision, study } = req.body;
    if (!Number.isSafeInteger(revision) || revision < 0 || !validStudy(study))
      return res.sendStatus(400);
    const last = await Revision.findOne(res.locals.scope, "revision").sort({
      revision: -1,
    });
    if ((last?.revision || 0) !== revision) return res.sendStatus(409);
    const saved = await Revision.create({
      ...res.locals.scope,
      revision: revision + 1,
      study,
      author: res.locals.author,
    });
    res.json({
      revision: saved.revision,
      author: saved.author,
      createdAt: saved.createdAt,
    });
  } catch (e) {
    if (e.code === 11000) return res.sendStatus(409);
    next(e);
  }
});
router.post("/:customer/files", async (req, res, next) => {
  try {
    const data = Buffer.from(String(req.body.data || ""), "base64");
    if (!data.length || data.length > 10 * 1024 * 1024)
      return res.sendStatus(413);
    const file = await Evidence.create({ ...res.locals.scope, data });
    res.json(file._id);
  } catch (e) {
    next(e);
  }
});
router.get("/:customer/files/:id", async (req, res, next) => {
  try {
    const file = await Evidence.findOne({
      ...res.locals.scope,
      _id: req.params.id,
    });
    if (!file) return res.sendStatus(404);
    res.attachment().type("application/octet-stream").send(file.data);
  } catch (e) {
    next(e);
  }
});
module.exports = router;
