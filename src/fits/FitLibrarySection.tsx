import { useState, type FormEvent } from "react";
import { ChevronDown, Download } from "lucide-react";
import {
  describeSetup,
  FIT_LABELS,
  FIT_RESULTS,
  formatClearance,
  getMeasurementProblems,
  JOINT_TYPES,
  JOINTS,
  type FitMeasurement,
  type FitResult,
  type JointType,
  type PrintSetup,
} from "./library";
import { COUPON_BASE_URL, COUPON_FAMILIES, COUPON_JOINTS, COUPON_SET_FILE_NAME, getCouponMark, getMarkOptions } from "./marks";
import { addDraft, removeDraft, setPrintSetup, useFitLibrary } from "./store";
// Also styles NamedFitControl, which must stay loadable in Node.
import "./fits.css";

const NEW_ISSUE_URL = "https://github.com/jasonLaster/3d-prints/issues/new";
const OTHER = "other";

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const parseNumber = (text: string) => (text.trim() === "" ? null : Number(text.trim().replace(",", ".")));
const toJson = (entry: FitMeasurement) => JSON.stringify(entry, null, 2);

function getIssueUrl(entry: FitMeasurement) {
  const url = new URL(NEW_ISSUE_URL);
  url.searchParams.set("title", `Fit result: ${JOINTS[entry.joint].label}, ${formatClearance(entry.clearanceMm)}, ${FIT_LABELS[entry.result].toLowerCase()}`);
  url.searchParams.set("body", `Add this to \`src/fits/measurements.json\`:\n\n\`\`\`json\n${toJson(entry)}\n\`\`\`\n`);
  return url.toString();
}

function SetupFields({ setup, onChange }: { setup: PrintSetup; onChange: (setup: PrintSetup) => void }) {
  const [nozzle, setNozzle] = useState(setup.nozzleMm === null ? "" : String(setup.nozzleMm));
  const text = (value: string) => (value.trim() ? value : null);
  return (
    <div className="fit-fields">
      <label>
        Printer
        <input onChange={(event) => onChange({ ...setup, printer: text(event.target.value) })} placeholder="Unknown" value={setup.printer ?? ""} />
      </label>
      <label>
        Nozzle (mm)
        <input
          inputMode="decimal"
          onChange={(event) => {
            setNozzle(event.target.value);
            const value = parseNumber(event.target.value);
            onChange({ ...setup, nozzleMm: value !== null && value > 0 ? value : null });
          }}
          placeholder="Unknown"
          value={nozzle}
        />
      </label>
      <label>
        Material
        <input onChange={(event) => onChange({ ...setup, material: text(event.target.value) })} placeholder="Unknown" value={setup.material ?? ""} />
      </label>
    </div>
  );
}

function LogForm({ setup }: { setup: PrintSetup }) {
  const [joint, setJoint] = useState<JointType>("sliding-dovetail");
  const [mark, setMark] = useState("");
  const [clearance, setClearance] = useState("");
  const [engaged, setEngaged] = useState("");
  const [result, setResult] = useState<FitResult | "">("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const options = getMarkOptions(joint);
  const selected = options.find((option) => option.mark === mark);
  const typed = mark === OTHER || options.length === 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected && !typed) return setMessage({ error: true, text: "Choose the mark on the coupon." });
    if (!result) return setMessage({ error: true, text: "Choose how it fit." });
    const entry = {
      id: `${date}-${joint}-${crypto.randomUUID().slice(0, 8)}`,
      date,
      joint,
      clearanceMm: selected ? selected.clearanceMm : parseNumber(clearance),
      engagedLengthMm: parseNumber(engaged),
      result,
      printer: setup.printer?.trim() ?? null,
      nozzleMm: setup.nozzleMm,
      material: setup.material?.trim() ?? null,
      note: [selected ? `Mark: ${selected.mark}.` : "", note.trim()].filter(Boolean).join(" "),
    };
    const problems = getMeasurementProblems(entry);
    if (problems.length > 0) return setMessage({ error: true, text: `Not saved: ${problems.join("; ")}.` });
    addDraft(entry as FitMeasurement);
    setMark("");
    setClearance("");
    setResult("");
    setNote("");
    setMessage({ error: false, text: "Saved on this device. Send it to the shared record below." });
  };

  return (
    <form aria-label="Log a coupon result" className="fit-fields" noValidate onSubmit={submit}>
      <label className="fit-wide">
        Joint
        <select
          onChange={(event) => {
            setJoint(event.target.value as JointType);
            setMark("");
            setEngaged("");
          }}
          value={joint}
        >
          {JOINT_TYPES.map((type) => <option key={type} value={type}>{JOINTS[type].label}</option>)}
        </select>
      </label>
      {options.length > 0 ? (
        <label className="fit-wide">
          Mark on the coupon
          <select
            onChange={(event) => {
              const option = options.find((entry) => entry.mark === event.target.value);
              setMark(event.target.value);
              setEngaged(option ? String(option.engagedLengthMm) : "");
            }}
            value={mark}
          >
            <option value="">Choose…</option>
            {options.map((option) => (
              <option key={option.mark} value={option.mark}>{option.mark} · {formatClearance(option.clearanceMm)} {JOINTS[joint].meaning}</option>
            ))}
            <option value={OTHER}>No mark, enter the clearance</option>
          </select>
        </label>
      ) : null}
      {typed ? (
        <label>
          Clearance (mm, {JOINTS[joint].meaning})
          <input inputMode="decimal" onChange={(event) => setClearance(event.target.value)} value={clearance} />
        </label>
      ) : null}
      <label>
        Engaged length (mm)
        <input inputMode="decimal" onChange={(event) => setEngaged(event.target.value)} value={engaged} />
      </label>
      <label>
        Result
        <select onChange={(event) => setResult(event.target.value as FitResult)} value={result}>
          <option value="">Choose…</option>
          {FIT_RESULTS.map((name) => <option key={name} value={name}>{FIT_LABELS[name]}</option>)}
        </select>
      </label>
      <label>
        Date
        <input onChange={(event) => setDate(event.target.value)} type="date" value={date} />
      </label>
      <label className="fit-wide">
        Note
        <input onChange={(event) => setNote(event.target.value)} value={note} />
      </label>
      <p className="fit-wide">{JOINTS[joint].label}: {JOINTS[joint].meaningDetail}. Will be saved with {describeSetup(setup)}.</p>
      <button className="fit-wide" type="submit">Save result</button>
      {message ? <p className="fit-wide" role={message.error ? "alert" : "status"}>{message.text}</p> : null}
    </form>
  );
}

function DraftActions({ entry }: { entry: FitMeasurement }) {
  const [copied, setCopied] = useState("");
  return (
    <div className="fit-actions">
      <a href={getIssueUrl(entry)} rel="noreferrer" target="_blank">Send as GitHub issue</a>
      <button
        onClick={() => {
          Promise.resolve()
            .then(() => navigator.clipboard.writeText(toJson(entry)))
            .then(() => setCopied("Copied"), () => setCopied("Copy failed"));
        }}
        type="button"
      >
        {copied || "Copy JSON"}
      </button>
      <button onClick={() => removeDraft(entry.id)} type="button">Delete</button>
    </div>
  );
}

export function FitLibrarySection() {
  const [open, setOpen] = useState(false);
  const { drafts, measurements, saved, setup } = useFitLibrary();
  return (
    <section className="panel-section fit-library">
      <h2>
        <button aria-controls="fit-library-content" aria-expanded={open} onClick={() => setOpen(!open)} type="button">
          <span>Fits &amp; coupons</span>
          <ChevronDown aria-hidden="true" />
        </button>
      </h2>
      {open ? (
        <div id="fit-library-content">
          <h3>My setup</h3>
          <p>Used for new results, and to skip prints made on a different setup. Leave blank if unknown.</p>
          <SetupFields onChange={setPrintSetup} setup={setup} />

          <h3>Standard coupons</h3>
          <p>One set for every project. Each mark is a letter plus hundredths of a millimeter.</p>
          <a className="fit-download" download={COUPON_SET_FILE_NAME} href={`${COUPON_BASE_URL}${COUPON_SET_FILE_NAME}`}>
            <Download aria-hidden="true" size={16} /> Download the full set
          </a>
          <ul>
            {COUPON_JOINTS.map((joint) => {
              const family = COUPON_FAMILIES[joint];
              const marks = family.clearancesMm.map((clearance) => getCouponMark(joint, clearance));
              return (
                <li key={joint}>
                  <a download={family.fileName} href={`${COUPON_BASE_URL}${family.fileName}`}>{JOINTS[joint].label}</a>
                  <p>{marks.join(" ")} · mm {JOINTS[joint].meaning}. {family.howToTest}</p>
                </li>
              );
            })}
          </ul>

          <h3>Log a result</h3>
          <LogForm setup={setup} />

          <h3>Measured fits ({measurements.length})</h3>
          {saved ? null : <p role="alert">This browser blocked saving. Copy new results before you leave the page.</p>}
          <ul aria-label="Measured fits">
            {[...measurements].reverse().map((entry) => (
              <li key={entry.id}>
                <strong>{JOINTS[entry.joint].label} · {formatClearance(entry.clearanceMm)} {JOINTS[entry.joint].meaning} · {FIT_LABELS[entry.result]}</strong>
                <p>{entry.date} · {entry.engagedLengthMm} mm engaged · {describeSetup(entry)}</p>
                {entry.note ? <p>{entry.note}</p> : null}
                {drafts.includes(entry) ? (
                  <>
                    <p className="fit-draft">Only on this device</p>
                    <DraftActions entry={entry} />
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
