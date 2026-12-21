import { useCallback, useEffect, useState } from "react";
import * as x from "xlsx";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/Layout";
import base from "../api";
import items from "./research.json";
import "./Research.css";

const api = base + "/api/research";
const phases = [
  "Business understanding & research foundation",
  "Market research & industry analysis",
  "Target audience analysis",
  "Competitor identification",
  "Competitor website analysis",
  "Social media competitor analysis",
  "Paid advertising analysis",
  "Product & pricing analysis",
  "Customer reviews & reputation",
  "Sales & lead generation analysis",
  "Competitor SWOT & benchmarking",
  "Market gap & opportunity identification",
  "Final analysis & strategic recommendations",
];
const starts = [1, 11, 21, 33, 43, 56, 69, 79, 89, 99, 108, 118, 128, 141];
const outputs = [
  "Complete market research report",
  "Competitor database",
  "Competitor comparison & benchmarking Excel",
  "Website & digital marketing audit",
  "Customer behaviour & review analysis",
  "SWOT & market gap analysis",
  "Business growth & strategic action plan",
];
const types = ["Direct", "Indirect", "Emerging", "Local"];
const scope = (n, b) => (n >= 37 && n <= 117 ? b : 0);
const key = (n, b) => scope(n, b) + "-" + n;
const pad = (n) => String(n).padStart(2, "0");
const date = (t) =>
  new Date(t).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
const title = (s) =>
  s
    .replace(/\b[A-Z][a-z]+/g, (w) => w.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());
function Attachment({ url, value, change, label }) {
  const [busy, set] = useState(false);
  async function upload(file) {
    if (!file) return;
    if (file.size > 10485760) return alert("Maximum file size is 10 MB");
    set(true);
    try {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const result = await axios.post(url + "/files", { data });
      change({ name: file.name, id: result.data });
    } catch {
      alert("Could not attach file");
    } finally {
      set(false);
    }
  }
  async function download() {
    try {
      const result = await axios.get(url + "/files/" + value.id, {
        responseType: "blob",
      });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(result.data);
      link.download = value.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    } catch {
      alert("Could not download attachment");
    }
  }
  return (
    <span className="attachment">
      {value && (
        <button type="button" title={value.name} onClick={download}>
          {value.name}
        </button>
      )}
      <label className="pill">
        {busy ? "Uploading…" : label}
        <input
          hidden
          type="file"
          disabled={busy}
          onChange={(e) => upload(e.target.files[0])}
        />
      </label>
      {busy && (
        <input
          aria-label="Upload pending"
          required
          readOnly={false}
          style={{ width: 1, opacity: 0 }}
        />
      )}
    </span>
  );
}
function Field({ field: [label, type, choices], value, change, url, product }) {
  if (type.startsWith("Rows")) {
    const cols = type.slice(5).trim().split(" · ");
    const rows = value || [cols.map(() => "")];
    return (
      <div className="rows" style={{ "--cols": cols.length }}>
        {!product && <small>{label}</small>}
        <div
          className="gridrow"
          style={{
            gridTemplateColumns: product
              ? ".92fr 1fr .72fr 2.8em"
              : "repeat(" + cols.length + ",minmax(0,1fr)) 2.8em",
          }}
        >
          {(product
            ? ["Product / service", "What it includes", "Price"]
            : cols
          ).map((c, i) => (
            <small key={i}>{c || label}</small>
          ))}
          <span />
          {rows.map((row, r) => {
            const update = (i, v) =>
              change(
                rows.map((a, j) =>
                  r === j ? a.map((x, k) => (k === i ? v : x)) : a,
                ),
              );
            return [
              ...row.map((v, i) => {
                const input = (
                  <input
                    key={i}
                    aria-label={cols[i] || label}
                    value={v}
                    onChange={(e) => update(i, e.target.value)}
                  />
                );
                if (product && i === 3) return null;
                if (product && i === 2)
                  return (
                    <div key={i} className="price">
                      {input}/
                      <input
                        aria-label="Unit"
                        value={row[3]}
                        onChange={(e) => update(3, e.target.value)}
                      />
                    </div>
                  );
                return cols[i] === "Screenshot" ? (
                  <Attachment
                    key={i}
                    url={url}
                    value={v}
                    change={(x) => update(i, x)}
                    label="+ File"
                  />
                ) : (
                  input
                );
              }),
              <button
                type="button"
                key="remove"
                aria-label="Remove row"
                onClick={() => change(rows.filter((_, j) => j !== r))}
              >
                ×
              </button>,
            ];
          })}
        </div>
        <button
          type="button"
          onClick={() => change([...rows, cols.map(() => "")])}
        >
          + Add {product ? "product or service" : "row"}
        </button>
      </div>
    );
  }
  const props = { value: value ?? "", onChange: (e) => change(e.target.value) };
  const options =
    type === "Yes/No"
      ? ["Yes", "No"]
      : type.startsWith("Rating")
        ? [1, 2, 3, 4, 5]
        : choices?.split(" · ");
  return (
    <div>
      <small>{label}</small>
      {type === "File" ? (
        <Attachment {...{ url, value, change }} label="+ Attach file" />
      ) : (
        <label aria-label={label}>
          {type === "Multi-select" ? (
            options.map((o) => (
              <label key={o}>
                <input
                  type="checkbox"
                  checked={value?.includes(o) || false}
                  onChange={(e) =>
                    change(
                      e.target.checked
                        ? [...(value || []), o]
                        : value.filter((x) => x !== o),
                    )
                  }
                />{" "}
                {o}{" "}
              </label>
            ))
          ) : options ? (
            <select {...props}>
              <option />
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          ) : type === "Long text" ? (
            <textarea {...props} />
          ) : (
            <input
              {...props}
              step={type === "Year" ? 1 : "any"}
              type={
                { Date: "date", URL: "url", Text: "text" }[type] || "number"
              }
            />
          )}
        </label>
      )}
    </div>
  );
}
export default function Research() {
  const [clients, setClients] = useState(),
    [id, select] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    axios
      .get(api)
      .then(({ data }) => {
        setClients(data);
        select(data[0]?._id || "");
      })
      .catch(() => fail("Could not load research clients."));
  }, []);
  return (
    <div className="research">
      <Layout workspace salesWide compactTools>
        <div className="study">
          {id ? (
            <Study key={id} {...{ clients, id, select }} />
          ) : (
            error ||
            (clients
              ? "Add a customer in the CRM to start research."
              : "Loading clients…")
          )}
        </div>
      </Layout>
    </div>
  );
}
function Study({ clients, id, select }) {
  const { user } = useAuth();
  const [panel, setPanel] = useState("");
  const url = api + "/" + id;
  const [today] = useState(() => new Date());
  const [record, setRecord] = useState(),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [phase, setPhase] = useState(0),
    [brand, setBrand] = useState(0),
    [open, expand] = useState(0),
    [draft, edit] = useState({}),
    [modal, show] = useState("");
  const client = clients.find((c) => c._id === id);
  const name = client.companyName || client.customerName;
  const load = useCallback(
    async (rev) => {
      if (rev !== undefined) setBusy(true);
      try {
        const { data } = await axios.get(url, { params: { revision: rev } });
        setRecord({
          ...data,
          study: data.study || {
            brands: [{ name, type: "Our client" }],
            answers: {},
            reports: outputs.map(() => "Not started"),
          },
        });
        setBrand(0);
        expand(0);
        show("");
        fail("");
      } catch {
        fail("Unable to load research.");
      } finally {
        setBusy(false);
      }
    },
    [name, url],
  );
  useEffect(() => {
    const task = setTimeout(load, 0);
    return () => clearTimeout(task);
  }, [load]);
  if (!record) return error || "Loading research…";
  const { study, revision, history } = record;
  const { brands, answers, reports } = study;
  const past = revision < (history[0]?.revision || 0);
  const latest = history.find((h) => h.revision === revision);
  const answer = (n, b = brand) => answers[key(n, b)] || {};
  const finished = (a) => ["Done", "N/A"].includes(a.status);
  const all = items.map((_, i) => brands.map((_, b) => answer(i + 1, b)));
  const complete = all.filter((group) => group.every(finished));
  const na = complete.filter((group) =>
    group.every((a) => a.status === "N/A"),
  ).length;
  const percent = complete.length / 1.4;
  const range = (p) =>
    items.slice(starts[p] - 1, starts[p + 1] - 1).map((_, i) => starts[p] + i);
  const count = (p) =>
    range(p).filter((n) => finished(answer(n))).length + "/" + range(p).length;
  const profile = answer(1).fields || {};
  const subtitle = [profile[3], profile[4]?.split(",").pop()]
    .filter(Boolean)
    .join(", ");
  const nextReview = new Date(latest?.createdAt || today);
  nextReview.setMonth(nextReview.getMonth() + 1, 1);
  async function save(updated) {
    if (busy || past) return false;
    setBusy(true);
    try {
      const { data } = await axios.post(url, { revision, study: updated });
      setRecord({
        study: updated,
        revision: data.revision,
        history: [data, ...history],
      });
      fail("");
      show("");
      return true;
    } catch (e) {
      fail(
        e.response?.status === 409
          ? "Another researcher updated this study. Reload before saving."
          : "Save failed. Please retry.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }
  function canLeave() {
    return (
      !busy &&
      (!open ||
        JSON.stringify(draft) === JSON.stringify(answer(open)) ||
        window.confirm("Discard unsaved changes to this checkpoint?"))
    );
  }
  function go(n, b = brand) {
    expand(n);
    edit({ ...answer(n, b) });
    if (n) {
      setPhase(starts.findIndex((s) => s > n) - 1);
      requestAnimationFrame(() =>
        document
          .getElementById("item" + n)
          ?.scrollIntoView({ block: "nearest" }),
      );
    }
  }
  const patch = (fields) => edit((d) => ({ ...d, ...fields }));
  const change = (i, v) =>
    edit((d) => ({ ...d, fields: { ...d.fields, [i]: v } }));
  async function submit(e) {
    e.preventDefault();
    if (draft.status === "Done" && !draft.confidence)
      return alert("Choose Verified, Estimated or Unavailable.");
    const status = draft.status || "In progress";
    if (status === "N/A" && !draft.reason?.trim())
      return alert("Enter an N/A reason.");
    const updated = {
      ...study,
      answers: {
        ...answers,
        [key(open, brand)]: {
          ...draft,
          status,
          author: draft.author || user.name,
        },
      },
    };
    if (open >= 33 && open <= 36 && status !== "N/A") {
      updated.brands = [...brands];
      for (const [label] of draft.fields?.[0] || [])
        if (
          label.trim() &&
          !updated.brands.some(
            (b) => b.name.toLowerCase() === label.trim().toLowerCase(),
          )
        )
          updated.brands.push({ name: label.trim(), type: types[open - 33] });
    }
    if (await save(updated))
      go(
        e.nativeEvent.submitter?.value === "stay" || open === 140
          ? 0
          : open + 1,
      );
  }
  function field(i) {
    return (
      <Field
        key={i}
        field={items[open - 1][1][i]}
        product={open === 3 && i === 0}
        value={draft.fields?.[i]}
        change={(v) => change(i, v)}
        url={url}
      />
    );
  }
  const options = (list, prop) => (
    <span className="switch">
      {list.map((v) => (
        <button
          type="button"
          key={v}
          className={draft[prop] === v ? "active" : ""}
          onClick={() => patch({ [prop]: draft[prop] === v ? "" : v })}
        >
          {v}
        </button>
      ))}
    </span>
  );
  async function exportStudy(format) {
    const rows = [
      [
        "Phase",
        "Checkpoint",
        "Business",
        "Status",
        "Field",
        "Value",
        "Source",
        "Date",
        "Confidence",
        "Researcher",
      ],
    ];
    phases.forEach((p, i) =>
      range(i).forEach((n) => {
        brands.forEach(({ name }, b) => {
          if (b !== scope(n, b)) return;
          const a = answer(n, b);
          const add = (label, value) =>
            rows.push([
              p,
              n + ". " + items[n - 1][0],
              name,
              a.status || "Not started",
              label,
              value || "",
              a.source || "",
              a.date || "",
              a.confidence || "",
              a.author || "",
            ]);
          add(
            a.status === "N/A" ? "N/A reason" : "Finding",
            a.reason && a.status === "N/A" ? a.reason : a.notes,
          );
          if (a.file) add("Evidence", a.file.name);
          items[n - 1][1].forEach(([label, type], j) => {
            const v = a.fields?.[j];
            if (!v) return;
            if (type.startsWith("Rows"))
              v.forEach((row) =>
                add(
                  label,
                  row
                    .map(
                      (x, k) =>
                        (type.slice(5).trim().split(" · ")[k] || "") +
                        " " +
                        (x?.name || x),
                    )
                    .join(" | "),
                ),
              );
            else add(label, v.name || (Array.isArray(v) ? v.join(", ") : v));
          });
        });
      }),
    );
    if (format === "xlsx") {
      const book = x.utils.book_new();
      const comparison = [
        ["Checkpoint", "Metric", ...brands.map((b) => b.name)],
      ];
      for (let n = 43; n <= 117; n++) {
        const [label, fields] = items[n - 1];
        fields.forEach(([metric, type], i) => {
          if (type.startsWith("Rows") || type === "File") return;
          comparison.push([
            n + ". " + label,
            metric,
            ...brands.map((_, b) => {
              const value = answer(n, b).fields?.[i];
              if (Array.isArray(value)) return value.join(", ");
              if (value && /^(Rating|Number|%|Amount)/.test(type))
                return Number(value);
              return value ?? "";
            }),
          ]);
        });
      }
      for (const [label, data] of [
        ["Research", rows],
        ["Benchmarking", comparison],
        [
          "Competitors",
          [["Business", "Type"], ...brands.map((b) => [b.name, b.type])],
        ],
        ["Deliverables", outputs.map((o, i) => [o, reports[i]])],
      ]) {
        const sheet = x.utils.aoa_to_sheet(data);
        sheet["!cols"] = data[0].map((_, i) => ({ wch: i === 5 ? 60 : 30 }));
        x.utils.book_append_sheet(book, sheet, label);
      }
      x.writeFile(book, name + ".xlsx");
    } else {
      setBusy(true);
      try {
        const { downloadReport } = await import("../utils/researchReport");
        await downloadReport(format, name, brands, Math.round(percent), rows.slice(1));
        show("");
      } catch (err) {
        console.error(err);
        window.alert("Could not download the report. Please try again.");
      } finally {
        setBusy(false);
      }
    }
  }
  return (
    <>
      <div className="heading">
        <div>
          <code>Client research · Competitor analysis</code>
          <h1 className={name.length > 32 ? "long-name" : undefined}>
            {name}
            {subtitle && <span> · {subtitle}</span>}
          </h1>
          <button
            className="history"
            onClick={() => canLeave() && show("History")}
          >
            {latest
              ? "Started " +
                date(history.at(-1).createdAt) +
                " · last updated " +
                date(latest.createdAt) +
                ", " +
                new Date(latest.createdAt).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                }) +
                " by " +
                latest.author
              : "New study"}{" "}
            · next monthly review {date(nextReview)}
          </button>
        </div>
        <select
          aria-label="Client"
          title={name}
          value={id}
          disabled={busy}
          onChange={(e) => canLeave() && select(e.target.value)}
        >
          {clients.map((c) => (
            <option value={c._id} key={c._id}>
              {c.companyName || c.customerName}
            </option>
          ))}
        </select>
        <button onClick={() => exportStudy("xlsx")}>Export Excel</button>
        <button className="active" disabled={busy} onClick={() => show("Export report")}>
          Export report
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {past && (
        <button onClick={() => load()}>
          Viewing saved revision {revision} · Return to current study
        </button>
      )}
      <div className="overview">
        <div className="progress active">
          <div>
            Research progress <code>140 checkpoints</code>
          </div>
          <div>
            <b>{Math.round(percent)}%</b> {complete.length - na} done · {na} N/A
            · {140 - complete.length} to go
          </div>
          <meter min="0" max="140" value={complete.length} />
          <div className="track">
            <i style={{ width: (complete.length - na) / 1.4 + "%" }} />
            <i style={{ width: na / 1.4 + "%" }} />
          </div>
        </div>
        <div>
          <div>
            Competitors in this study{" "}
            <small>Phases 4 – 11 are filled per competitor</small>
          </div>
          <div className="brands">
            {brands.map((b, i) => (
              <button
                key={i}
                className={brand === i ? "active" : ""}
                onClick={() => {
                  if (!canLeave()) return;
                  setBrand(i);
                  go(0, i);
                }}
              >
                <strong title={b.name}>{b.name}</strong> <span>{b.type}</span>
              </button>
            ))}
            <button
              disabled={past}
              onClick={() => canLeave() && show("Add competitor")}
            >
              + Add competitor
            </button>
          </div>
        </div>
      </div>
      <div className="columns">
        <aside data-panel={panel}>
          <nav aria-label="Study sections">
            {["Phases", "Deliverables"].map((label) => (
              <button
                key={label}
                aria-expanded={panel === label}
                aria-controls={"research-" + label}
                onClick={() => setPanel(panel === label ? "" : label)}
              >
                {label === "Phases"
                  ? "Phase " + pad(phase + 1) + " of 13"
                  : label}
              </button>
            ))}
          </nav>
          <div id="research-Phases">
            {phases.map((p, i) => (
              <button
                key={p}
                className={phase === i ? "active" : ""}
                onClick={() => {
                  if (!canLeave()) return;
                  setPanel("");
                  setPhase(i);
                  go(0);
                }}
              >
                <code>{pad(i + 1)}</code>
                <span>
                  {p}
                  <div className="track">
                    <i
                      style={{
                        width:
                          (100 * parseInt(count(i))) / range(i).length + "%",
                      }}
                    />
                  </div>
                </span>
                <code>{count(i)}</code>
              </button>
            ))}
          </div>
          <section id="research-Deliverables">
            Final deliverables
            {outputs.map((o, i) => (
              <button key={o} disabled={past} onClick={() => show(i + 1)}>
                <code>{i + 1}</code>
                {o}
                <small
                  className={
                    reports[i] === "Draft"
                      ? "orange"
                      : reports[i] === "Not started"
                        ? ""
                        : "active"
                  }
                >
                  {reports[i]}
                </small>
              </button>
            ))}
          </section>
        </aside>
        <article>
          <header>
            <code>Phase {phase + 1} of 13</code>
            <div>
              <h2>{phases[phase]}</h2>
              <small>{count(phase)} done</small>
            </div>
          </header>
          {range(phase).map((n) => {
            const a = open === n ? draft : answer(n),
              fields = items[n - 1][1];
            const entries = Object.values(a.fields || {}).filter(
              Boolean,
            ).length;
            return (
              <section
                id={"item" + n}
                key={n}
                className={open === n ? "expanded" : ""}
              >
                <div className="summary">
                  <button onClick={() => canLeave() && go(open === n ? 0 : n)}>
                    <b className={a.status === "Done" ? "orange" : ""}>{n}</b>
                    <div>
                      {title(items[n - 1][0])}
                      <small>
                        {a.status === "N/A"
                          ? a.reason
                          : a.notes ||
                            (entries
                              ? entries + " entries added"
                              : "No findings yet")}
                      </small>
                    </div>
                  </button>
                  <fieldset disabled={past || busy}>
                    {open === n ? (
                      options(["Done", "N/A"], "status")
                    ) : (
                      <span className="switch">
                        {["Done", "N/A"].map((s) => (
                          <button
                            key={s}
                            className={a.status === s ? "active" : ""}
                            onClick={() => {
                              if (!canLeave()) return;
                              go(n);
                              patch({ status: s });
                            }}
                          >
                            {s}
                          </button>
                        ))}
                      </span>
                    )}
                  </fieldset>
                </div>
                {open === n && (
                  <form onSubmit={submit}>
                    <fieldset disabled={busy || past}>
                      {a.status === "N/A" ? (
                        <label>
                          <small>N/A reason</small>
                          <textarea
                            required
                            value={a.reason || ""}
                            onChange={(e) => patch({ reason: e.target.value })}
                          />
                        </label>
                      ) : (
                        <>
                          {n === 3 ? (
                            <>
                              {field(0)}
                              <details className="extra">
                                <summary>Additional product details</summary>
                                {fields.slice(1).map((_, i) => field(i + 1))}
                              </details>
                            </>
                          ) : (
                            fields.map((_, i) => field(i))
                          )}
                          <label>
                            <small>Notes</small>
                            <textarea
                              value={a.notes || ""}
                              onChange={(e) => patch({ notes: e.target.value })}
                            />
                          </label>
                          <div className="source">
                            <label>
                              <small>Source URL *</small>
                              <input
                                type="url"
                                required={a.status === "Done" || !!a.notes}
                                value={a.source || ""}
                                onChange={(e) =>
                                  patch({ source: e.target.value })
                                }
                              />
                            </label>
                            <label>
                              <small>Research date</small>
                              <input
                                type="date"
                                required={a.status === "Done"}
                                value={a.date || ""}
                                onChange={(e) =>
                                  patch({ date: e.target.value })
                                }
                              />
                            </label>
                          </div>
                        </>
                      )}
                      <div className="actions">
                        {a.status !== "N/A" && (
                          <>
                            {options(
                              ["Verified", "Estimated", "Unavailable"],
                              "confidence",
                            )}
                            <Attachment
                              value={a.file}
                              change={(file) => patch({ file })}
                              url={url}
                              label="+ Attach evidence"
                            />
                          </>
                        )}
                        {!past && (
                          <button className="active">Save & next</button>
                        )}
                      </div>
                      <details className="meta">
                        <summary>Research details</summary>
                        <label>
                          <small>Researched by</small>
                          <input
                            value={a.author ?? user.name}
                            onChange={(e) => patch({ author: e.target.value })}
                          />
                        </label>
                        {!past && (
                          <>
                            <select
                              value={a.status || "In progress"}
                              onChange={(e) =>
                                patch({ status: e.target.value })
                              }
                            >
                              {[
                                "Not started",
                                "In progress",
                                "Done",
                                "N/A",
                              ].map((s) => (
                                <option key={s}>{s}</option>
                              ))}
                            </select>
                            <button value="stay">Save & close</button>
                          </>
                        )}
                      </details>
                    </fieldset>
                  </form>
                )}
              </section>
            );
          })}
        </article>
      </div>
      {modal !== "" && (
        <div className="shade">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.target);
              if (modal === "Export report") return exportStudy(data.get("format"));
              if (typeof modal === "number")
                save({
                  ...study,
                  reports: reports.map((r, i) =>
                    i === modal - 1 ? data.get("status") : r,
                  ),
                });
              else {
                const label = data.get("brand").trim();
                if (
                  !label ||
                  brands.some(
                    (b) => b.name.toLowerCase() === label.toLowerCase(),
                  )
                )
                  return alert("Enter a unique business name");
                save({
                  ...study,
                  brands: [...brands, { name: label, type: data.get("type") }],
                }).then((ok) => {
                  if (ok) {
                    setBrand(brands.length);
                    go(0);
                  }
                });
              }
            }}
          >
            <button
              type="button"
              style={{ float: "right" }}
              disabled={busy}
              onClick={() => show("")}
            >
              ×
            </button>
            <h2>{typeof modal === "number" ? outputs[modal - 1] : modal}</h2>
            {modal === "Export report" ? (
              <>
                <p>{name} · {Math.round(percent)}% complete</p>
                <p>Includes saved findings for all businesses in this study. Unsaved edits are excluded.</p>
                <select aria-label="Report format" name="format" disabled={busy}>
                  <option value="pdf">PDF (.pdf)</option>
                  <option value="pptx">PowerPoint (.pptx)</option>
                </select>
                <button className="active" disabled={busy}>
                  {busy ? "Preparing report…" : "Confirm & download"}
                </button>
                <button type="button" disabled={busy} onClick={() => show("")}>Cancel</button>
              </>
            ) : modal === "History" ? (
              history.map((h) => (
                <button
                  key={h.revision}
                  type="button"
                  onClick={() => load(h.revision)}
                >
                  #{h.revision} · {new Date(h.createdAt).toLocaleString()} ·{" "}
                  {h.author}
                </button>
              ))
            ) : (
              <>
                {typeof modal === "number" ? (
                  <select name="status" defaultValue={reports[modal - 1]}>
                    {["Not started", "In progress", "Draft", "Completed"].map(
                      (s) => (
                        <option key={s}>{s}</option>
                      ),
                    )}
                  </select>
                ) : (
                  <>
                    <input name="brand" required placeholder="Business name" />
                    <select name="type">
                      {types.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </>
                )}
                <button className="active" disabled={busy}>
                  Save
                </button>
              </>
            )}
          </form>
        </div>
      )}
    </>
  );
}
