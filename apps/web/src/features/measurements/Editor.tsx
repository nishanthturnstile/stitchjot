import { formatDay } from "../orders/model";
import { useForm, useStore } from "@tanstack/react-form";
import { useState, useRef, useEffect } from "react";
import { Input } from "@/ui/input";
import { Button } from "@/ui/button";
import { fields, options, unsupported, type Field } from "./dictionary";
import {
	display,
	observationKey,
	resolve,
	statuses,
	ticks,
	units,
	type Observation,
	type Fact,
	type Unit,
	type Sitting,
	type Write,
	type Result,
} from "./model";
import { Tape } from "./Tape";
import { checks } from "./checks";

export type Context = Extract<Result, { status: "history" }>;
export function Summary({ fact: f, unit }: { fact: Fact; unit: Unit }) {
	const show = (v: number) => display(v, unit, f.tick === "1/8 in" ? 8 : 16);
	return (
		<div className="body-result">
			<strong>
				{f.label} · {f.status === "Measured" ? "Measured · " : ""}
				{f.state}
			</strong>
			{f.reads.map((r, i) => (
				<p key={i}>
					<span>Reading {i + 1} </span>
					{r.raw}
					{/(in|cm|mm|″|")\s*$/i.test(r.raw) ? "" : " " + r.unit} →{" "}
					{show(f.values[i]!)}
					{unit !== "in" &&
						" · " + display(f.values[i]!, "in", f.tick === "1/8 in" ? 8 : 16)}
				</p>
			))}
			{f.result !== null && (
				<p className="body-resolution">
					{f.disagrees ? "First pair disagreed · confirmed median" : "Mean"}{" "}
					{show(f.result)}
					<small>
						{f.disagrees
							? "A pair agrees. Use the middle of all three readings."
							: "Both readings agree within the limit. Use their average."}
					</small>
				</p>
			)}
			<p className="text-muted-foreground">
				{[
					f.level,
					f.reads.length ? f.support : "",
					f.reads.length ? f.tick : "",
					f.changed && f.changed + " changed",
					f.note,
				]
					.filter(Boolean)
					.join(" · ")}
			</p>
		</div>
	);
}
export function Warnings({ style, facts }: { style: string; facts: Fact[] }) {
	return checks(fields(style), facts).map((w) => (
		<p key={w} className="body-warning">
			Check again · {w}
		</p>
	));
}
function blank(key: string, tick: Observation["tick"]): Observation {
	return {
		key,
		status: "Measured",
		level: "",
		support: "Usual support",
		tick,
		reads: [],
		confirmed: false,
		changed: "",
		note: "",
	};
}
function resume(f: Fact): Observation {
	const { key, status, level, support, tick, reads, confirmed, changed, note } =
		f;
	return { key, status, level, support, tick, reads, confirmed, changed, note };
}
export function Editor({
	sample,
	guided,
	context: c,
	wearer,
	item,
	prior,
	target,
	save,
	cancel,
}: {
	guided?: { style: string; entries: Record<string, string>; support: string };
	sample?: {
		paths: Field[];
		guide: (field: Field) => React.ReactNode;
		tag: string;
		retake?: boolean;
		support: (field: Field) => string;
		item: number;
		custody: string;
		fit: string;
		receipt: number | undefined;
	};
	context: Pick<Context, "job" | "custom" | "today" | "name" | "unit">;
	wearer: string;
	item: string | null;
	prior: Pick<
		Sitting,
		"id" | "version" | "day" | "garment" | "style" | "observations"
	> | null;
	target: Fact | null;
	save: (w: Write) => void;
	cancel: () => void;
}) {
	const choices = options(c.job);
	const [style, setStyle] = useState(
		prior?.style ??
			guided?.style ??
			(item && (choices.length === 1 || c.job === "Straight pant")
				? choices[0]!
				: ""),
	);
	const [day, date] = useState(prior?.day ?? c.today);
	const [custom, name] = useState("");
	const garment =
		prior?.garment ??
		(item ? c.custom || c.job : style === unsupported ? custom : style);
	const list =
		sample?.paths ??
		fields(style).filter(
			(f) => !guided || Object.hasOwn(guided.entries, f.key),
		);
	const singleGuidedPath = guided && list.length === 1 ? list[0] : undefined;
	const [changes, keep] = useState<Observation[]>([]);
	const [continuing, setContinuing] = useState<Fact>();
	const [unit, setUnit] = useState<Unit>(target?.reads[0]?.unit ?? c.unit);
	const [error, warn] = useState("");
	const [raw, type] = useState("");
	const input = useRef<HTMLInputElement>(null);
	const form = useForm({
		defaultValues: {
			active: target
				? {
						...blank(target.key, target.tick),
						level: sample?.retake ? "" : target.level,
						support: target.support,
					}
				: {
						...blank(
							singleGuidedPath?.key ?? "",
							unit === "in" ? "1/8 in" : "1 mm",
						),
						...(guided &&
							singleGuidedPath && {
								level: guided.entries[singleGuidedPath.key] ?? "",
								support: guided.support || "Usual support",
							}),
					},
		},
	});
	const current = useStore(form.store, (s) => s.values.active);
	const field = list.find((f) => f.key === current.key);
	const update = (patch: Partial<Observation>) => {
		form.setFieldValue("active", { ...current, ...patch });
		warn("");
	};
	const facts = changes.map((o) =>
		resolve(list.find((f) => f.key === o.key)!, o),
	);
	const handled = new Set(changes.map(observationKey));
	const saved = prior?.observations ?? [];
	const recorded = [...saved, ...changes];
	const remaining = list.filter(
		(f) => f.level || !recorded.some((o) => o.key === f.key),
	);
	const continuations = saved.filter(
		(f) =>
			!handled.has(observationKey(f)) &&
			(f.status === "Missing"
				? !!f.level || !list.find((path) => path.key === f.key)?.level
				: f.status === "Measured" &&
					f.result === null &&
					!f.changed &&
					f.reads.length < 3),
	);
	const count = current.reads.length;
	const repeat =
		count === 1 && current.status === "Measured" && !current.changed;
	const active =
		field && count && !current.changed ? resolve(field, current) : null;
	const numeric =
		current.status === "Measured" || current.status === "Reported";
	const needsThird = !!active?.disagrees && count === 2;
	const entry =
		numeric &&
		!current.changed &&
		(!count || repeat || (needsThird && current.confirmed));
	const contextBar = useRef<HTMLElement>(null);
	useEffect(() => {
		const bar = contextBar.current;
		const book = bar?.closest("dialog");
		if (!bar || !book || !field) return;
		const observer = new ResizeObserver(() => {
			const height = bar.offsetHeight;
			const pin = height < book.clientHeight * 0.23;
			bar.classList.toggle("pinned", pin);
			book.style.setProperty("--context-height", pin ? height + "px" : "0px");
		});
		observer.observe(bar);
		observer.observe(book);
		return () => {
			observer.disconnect();
			bar.classList.remove("pinned");
			book.style.removeProperty("--context-height");
		};
	}, [field]);
	const picker = useRef<HTMLSelectElement>(null);
	const feedback = useRef<HTMLParagraphElement>(null);
	const outcome = useRef<HTMLDivElement>(null);
	const level = useRef<HTMLInputElement>(null);
	const focus = () =>
		requestAnimationFrame(() => {
			const el = input.current ?? outcome.current ?? picker.current;
			el?.focus({ preventScroll: true });
			el?.scrollIntoView({ block: "nearest" });
		});
	function addFraction(value: string) {
		if (!value) return;
		if (raw.trim() && !/^\d+$/.test(raw.trim())) {
			warn("Enter a whole number before adding a fraction.");
			requestAnimationFrame(() => feedback.current?.focus());
			return;
		}
		type((raw.trim() + " " + value).trim());
		if (!count && value.endsWith("/16")) update({ tick: "1/16 in" });
		warn("");
		focus();
	}
	function choose(key: string, old?: Fact) {
		const trigger = document.activeElement;
		setContinuing(old);
		if (old?.reads.length) setUnit(old.reads.at(-1)!.unit);
		const pathKey = old?.key ?? key;
		const samplePath = sample?.paths.find((field) => field.key === pathKey);
		const next =
			old?.status === "Measured"
				? resume(old)
				: {
						...blank(pathKey, old?.tick ?? current.tick),
						level: old?.level ?? guided?.entries[pathKey] ?? "",
						support:
							sample && samplePath
								? sample.support(samplePath)
								: guided?.support || "Usual support",
					};
		form.setFieldValue("active", next);
		type("");
		warn("");
		requestAnimationFrame(() => {
			if (
				document.activeElement !== trigger &&
				document.activeElement !== document.body
			)
				return;
			const el = key
				? (level.current ?? input.current ?? outcome.current)
				: picker.current;
			el?.focus({ preventScroll: true });
			el?.closest("dialog")?.scrollTo(0, 0);
			if (el && el.getBoundingClientRect().bottom > window.innerHeight - 40)
				el.scrollIntoView({ block: "center" });
		});
	}
	function record(mode: "read" | "keep" | "save") {
		try {
			let next = changes;
			if (field) {
				if (raw.length > 40)
					throw Error("Check the entry. Use up to 40 characters.");
				const o = raw.trim()
					? { ...current, reads: [...current.reads, { raw, unit }] }
					: current;
				if (sample?.retake && target && mode === "save") {
					if (observationKey(o) === observationKey(target))
						throw Error(
							"Enter a different marked level. Use Correct reading for the same mark.",
						);
					if (recorded.some((f) => observationKey(f) === observationKey(o)))
						throw Error(
							"A reading already uses this mark. Correct that reading or name a different mark.",
						);
					if (!o.note.trim()) throw Error("Record why the mark moved.");
				}
				resolve(field, o);
				if (
					!target &&
					!continuing &&
					recorded.some((f) => observationKey(f) === observationKey(o))
				)
					throw Error(
						"This path is already recorded at that level. Choose its saved entry or use a different mark.",
					);
				if (mode === "read") {
					if (!raw.trim()) throw Error("Enter a reading first.");
					update(o);
					type("");
					focus();
					return;
				}
				if (
					continuing?.status === "Measured" &&
					continuing.reads.length === o.reads.length &&
					!o.changed
				)
					throw Error("Take the next reading or return to history.");
				next = [...changes, o];
				if (mode === "keep") {
					keep(next);
					choose("");
					return;
				}
			}
			if (!day || day > c.today || !style || !garment.trim())
				throw Error("Choose the garment and a sitting date through today.");
			if (prior && !next.length) throw Error("Add a reading before saving.");
			save({
				op: "save",
				id: prior?.id ?? crypto.randomUUID(),
				version: prior?.version ?? 0,
				day,
				style,
				garment,
				wearer,
				item,
				changes: next,
				target: target ? observationKey(target) : null,
				action: target ? "correct" : prior ? "continue" : "new",
				command: crypto.randomUUID(),
			});
		} catch (e) {
			warn(e instanceof Error ? e.message : "Check this reading.");
			requestAnimationFrame(() => {
				const el =
					field?.level && !current.level.trim() && level.current
						? level.current
						: feedback.current;
				el?.focus();
				el?.scrollIntoView({ block: "center" });
			});
		}
	}
	const reviewed = [
		...saved.filter(
			(old) =>
				!handled.has(observationKey(old)) &&
				(!active || observationKey(old) !== observationKey(active)),
		),
		...facts,
		...(active ? [active] : []),
	];
	const setup = field && (numeric || field.level) && !count && (
		<details className="body-setup" open={field.level || undefined}>
			<summary>
				Tape {current.tick} · {current.support || "Check support"}
				{field.level ? " · Mark level" : ""}
			</summary>
			<label>
				{sample ? "Support and fastening" : "Support and posture"}
				<Input
					maxLength={160}
					value={current.support}
					onChange={(e) => update({ support: e.target.value })}
				/>
			</label>
			<label>
				Marked level or position {field.level ? "(required)" : "(optional)"}
				<Input
					maxLength={160}
					ref={field.level ? level : undefined}
					value={current.level}
					readOnly={
						!!(
							(target && !sample?.retake) ||
							continuing ||
							guided?.entries[current.key]
						)
					}
					onChange={(e) => update({ level: e.target.value })}
				/>
			</label>
			<label>
				Tape tick
				<select
					value={current.tick}
					onChange={(e) =>
						update({ tick: e.target.value as Observation["tick"] })
					}
				>
					{ticks.map((t) => (
						<option key={t}>{t}</option>
					))}
				</select>
			</label>
		</details>
	);
	const action = target
		? sample?.retake
			? "Save retake"
			: "Save correction"
		: sample
			? "Save readings"
			: "Save sitting";
	return (
		<div className="space-y-4">
			{!field && (
				<h3 tabIndex={-1} className="body-heading">
					{sample
						? "Record finished readings"
						: prior
							? "Continue sitting"
							: "New sitting"}
				</h3>
			)}
			{!prior && !current.key && !changes.length && (
				<div className="grid gap-3 sm:grid-cols-2">
					<label>
						Sitting date
						<Input
							type="date"
							max={c.today}
							value={day}
							onChange={(e) => date(e.target.value)}
						/>
					</label>
					<label>
						Intended garment
						<select
							disabled={!!guided}
							value={style}
							onChange={(e) => setStyle(e.target.value)}
						>
							<option value="">Choose garment</option>
							{choices.map((s) => (
								<option key={s}>{s}</option>
							))}
						</select>
					</label>
					{!item && style === unsupported && (
						<label>
							Garment name
							<Input
								value={custom}
								maxLength={100}
								onChange={(e) => name(e.target.value)}
							/>
						</label>
					)}
				</div>
			)}
			<header ref={contextBar} className="body-context">
				<div>
					{c.name}
					{sample && " · Item " + sample.item}
					{garment && " · " + garment}
					{style && garment !== style && style !== unsupported && " · " + style}
				</div>
				<span>
					{sample ? (
						<>
							SAMPLE · {sample.tag} · Receipt {sample.receipt} ·{" "}
							{sample.custody}
							<br />
							{formatDay(day)} · Fits now? {sample.fit} · {unit}
						</>
					) : (
						<>
							{formatDay(day)} · Body · {unit}
						</>
					)}
				</span>
				{field && (
					<h3 tabIndex={-1}>
						{target ? (sample?.retake ? "Retake " : "Correct ") : ""}
						{field.label}
						{current.level && " · " + current.level}
					</h3>
				)}
			</header>
			{style === unsupported && (
				<p>
					No matching BODY guide. Save an incomplete record for this garment.
				</p>
			)}
			{style && list.length > 0 && !field && (
				<label>
					{sample ? "Sample reading" : "Body reading"}
					<select
						ref={picker}
						disabled={!day || day > c.today}
						value=""
						onChange={(e) => {
							const value = e.target.value;
							const savedEntry = continuations.find(
								(f) =>
									(f.level ? "resume:" + observationKey(f) : f.key) === value,
							);
							choose(value, savedEntry);
						}}
					>
						<option value="">Choose a tape path</option>
						{continuations.map((f) => (
							<option
								key={"resume:" + observationKey(f)}
								value={f.level ? "resume:" + observationKey(f) : f.key}
							>
								Continue {f.label}
								{f.level && " · " + f.level}
							</option>
						))}
						{remaining.map((f) => (
							<option key={f.key} value={f.key}>
								{f.label}
								{recorded.some((o) => o.key === f.key) && " · New marked level"}
							</option>
						))}
					</select>
				</label>
			)}
			{field && (
				<div className="body-work">
					{sample ? sample.guide(field) : <Tape field={field} />}
					<div className="min-w-0 space-y-3">
						{target && !repeat && (
							<section className="body-original">
								<strong>Original · revision {prior?.version}</strong>
								<Summary fact={target} unit={unit} />
								<p>The original will remain in history.</p>
							</section>
						)}
						{!count && !sample?.retake && (
							<label>
								Source
								<select
									value={current.status}
									disabled={!!raw}
									onChange={(e) =>
										update({ status: e.target.value as Observation["status"] })
									}
								>
									{statuses.map((s) => (
										<option key={s}>{s}</option>
									))}
								</select>
							</label>
						)}
						{field.level && setup}
						{repeat && (
							<p className="body-warning">
								Provisional. Remove and reposition the tape. Repeat
								independently at the same marks.
							</p>
						)}
						{active && !repeat && (
							<>
								<div ref={outcome} tabIndex={-1} aria-live="polite">
									<Summary fact={active} unit={unit} />
								</div>
							</>
						)}
						{needsThird && (
							<>
								<p>
									More than {field.limit} mm apart. Check both readings before a
									third.
								</p>
								<label className="body-confirm">
									<input
										type="checkbox"
										checked={current.confirmed}
										disabled={!!raw}
										onChange={(e) => {
											update({ confirmed: e.target.checked });
											if (e.target.checked) focus();
										}}
									/>
									I checked the unit, level and method
								</label>
							</>
						)}
						{entry && (
							<>
								<div
									className="body-input"
									role="group"
									aria-label="Tape reading"
								>
									<label className="min-w-0 flex-1">
										{target ? "New " : ""}Reading {count + 1}
										<Input
											ref={input}
											autoComplete="off"
											value={raw}
											aria-invalid={!!error}
											aria-describedby={error ? "body-problem" : undefined}
											placeholder={unit === "in" ? "34 1/2" : "Decimal"}
											onKeyDown={(e) => {
												if (e.key === "Enter") {
													e.preventDefault();
													record("read");
												}
											}}
											onChange={(e) => {
												type(e.target.value);
												warn("");
											}}
										/>
									</label>
									<label>
										Unit
										<select
											value={unit}
											onChange={(e) => {
												setUnit(e.target.value as Unit);
												if (!count)
													update({
														tick: e.target.value === "in" ? "1/8 in" : "1 mm",
													});
											}}
										>
											{units.map((u) => (
												<option key={u}>{u}</option>
											))}
										</select>
									</label>
								</div>
								{unit === "in" && <Fractions addFraction={addFraction} />}
								<Button onClick={() => record("read")}>
									{!count && current.status === "Measured"
										? "Independent repeat"
										: "Check reading"}
								</Button>
							</>
						)}
						{!field.level && setup}
						{(current.changed || active?.state.includes("retake")) && (
							<p>
								Save the disputed set, then choose Re-mark and retake to
								preserve both attempts.
							</p>
						)}
						{count > 0 && current.status === "Measured" && (
							<label>
								Did anything change?
								<select
									disabled={!!raw}
									value={current.changed}
									onChange={(e) =>
										update({
											changed: e.target.value as Observation["changed"],
										})
									}
								>
									<option value="">Same marks and method</option>
									{["Level", "Method", "Support"].map((s) => (
										<option key={s}>{s}</option>
									))}
								</select>
							</label>
						)}
						<label>
							{current.changed
								? "Describe the change"
								: sample?.retake
									? "Why did the mark move?"
									: "Notes (optional)"}
							<Input
								maxLength={160}
								value={current.note}
								onChange={(e) => update({ note: e.target.value })}
							/>
						</label>
						<div className="body-actions">
							{!target && !singleGuidedPath && (
								<Button variant="outline" onClick={() => record("keep")}>
									Keep and choose another
								</Button>
							)}
							{(!count || continuing?.reads.length === count) &&
								!target &&
								!singleGuidedPath &&
								!raw && (
									<Button variant="ghost" onClick={() => choose("")}>
										Back to readings
									</Button>
								)}{" "}
						</div>
					</div>
				</div>
			)}
			{!repeat &&
				facts.map((f) => (
					<Summary key={observationKey(f)} fact={f} unit={unit} />
				))}
			{!sample && !repeat && <Warnings style={style} facts={reviewed} />}
			{error && (
				<p tabIndex={-1} id="body-problem" ref={feedback} role="alert">
					{error}
				</p>
			)}
			{target && !repeat && (
				<p className="body-review">
					Replace {target.label} with{" "}
					<strong>
						{current.status}{" "}
						{[
							...current.reads.map((r) => r.raw + " " + r.unit),
							raw && raw + " " + unit,
						]
							.filter(Boolean)
							.join(", ")}
					</strong>
				</p>
			)}
			{repeat && <p>Save now to keep the first reading as provisional.</p>}
			<div className="body-actions body-save">
				<Button onClick={() => record("save")}>{action}</Button>
				<Button variant="outline" onClick={cancel}>
					Discard edits
				</Button>
			</div>
		</div>
	);
}

export function Fractions({
	addFraction,
}: {
	addFraction: (value: string) => void;
}) {
	return (
		<div className="body-fractions">
			<label>
				Inch fraction
				<select
					value=""
					onChange={(e) => {
						addFraction(e.target.value);
					}}
				>
					<option value="">Add a fraction</option>
					{Array.from({ length: 15 }, (_, i) => {
						let n = i + 1,
							d = 16;
						while (n % 2 === 0) {
							n /= 2;
							d /= 2;
						}
						return (
							<option key={i} value={n + "/" + d}>
								{n}/{d} ·{" "}
								{
									[
										"",
										"one",
										"two",
										"three",
										"four",
										"five",
										"six",
										"seven",
										"eight",
										"nine",
										"ten",
										"eleven",
										"twelve",
										"thirteen",
										"fourteen",
										"fifteen",
									][n]
								}{" "}
								{d === 2
									? "half"
									: (d === 4 ? "quarter" : d === 8 ? "eighth" : "sixteenth") +
										(n > 1 ? "s" : "")}
							</option>
						);
					})}
				</select>
			</label>
			<Button
				variant="outline"
				aria-label="Add one eighth"
				onClick={() => addFraction("1/8")}
			>
				⅛
			</Button>
			<Button
				variant="outline"
				aria-label="Add one sixteenth"
				onClick={() => addFraction("1/16")}
			>
				¹⁄₁₆
			</Button>
		</div>
	);
}
