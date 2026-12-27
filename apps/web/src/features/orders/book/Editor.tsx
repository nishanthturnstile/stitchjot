import { bookingAfterWork, closed } from "../progress/model";
import { focusWhenVisible } from "@/ui/viewport";
import { priceGuard } from "../quote/pricing";
import { Quantity, GarmentSet } from "./Quantity";
import { hasNotes } from "../Notes";
import { Pieces } from "../Pieces";
import {
	useEffect,
	useRef,
	useState,
	useImperativeHandle,
	type Ref,
} from "react";
import { useForm, useStore } from "@tanstack/react-form";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
	ArrowLeft,
	Plus,
	Copy,
	List,
	Trash2,
	UserRoundSearch,
	ChevronDown,
	NotebookPen,
	Check,
	Camera,
} from "lucide-react";
import { Button } from "@/ui/button";
import { Alert, AlertTitle } from "@/ui/alert";
import { Input } from "@/ui/input";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/ui/field";
import { Directory } from "../../clients/find/Directory";
import { clientAction } from "../../clients/api";
import { failureReference } from "../../clients/model";
import { lost } from "../../access/session/Workspace";
import { Monogram } from "../../clients/Monogram";
import { Collapsible } from "@base-ui/react/collapsible";
import { Forecast, useForecast } from "../../overview/Forecast";
import { planningRequest } from "../../overview/model";
import { orderDeadline } from "../api";
import { Review, Compare } from "./Review";
import {
	fresh,
	count,
	title,
	copyPiece,
	editable,
	type Piece,
	change,
	customJob,
	details,
	garments,
	labels,
	localDay,
	formatDay,
	weeksFrom,
	services,
	type Order,
	type Details,
	type Write,
} from "../model";

const line = (i: Piece) => ({ ...i, quantity: String(i.quantity) });
const copyHint =
	"Copied the design and dates. Check the wearer. Fit, instructions, notes and photos stay on the original.";
const addHint = "New item. Check the wearer and choose the work.";
type Validation = { op: "draft" | "book" | "update"; command: string };
const fieldNames: Record<string, string> = {
	...labels,
	quantity: "Quantity",
	setNo: "Set",
};
export function Editor({
	backStep,
	original,
	startIndex,
	addition,
	startReview,
	latest,
	workspace,
	zone,
	wearer,
	cancel,
	dirty,
	save,
	locked,
	refreshOrder,
}: {
	backStep: Ref<() => boolean>;
	original: Order | undefined;
	startIndex: number;
	addition: "add" | "copy" | undefined;
	startReview: boolean;
	latest: Order | undefined;
	workspace: string;
	zone: string;
	wearer: string | undefined;
	cancel: () => void;
	dirty: () => void;
	save: (q: Write, index: number) => void;
	locked: boolean;
	refreshOrder?: (() => Promise<boolean>) | undefined;
}) {
	const [initial] = useState(() =>
		original
			? editable(original)
			: { contact: "", booking: localDay(zone), items: [fresh()] },
	);
	// Append only to the form. Keep the saved snapshot intact for conflict comparison.
	const [entry] = useState(() => {
		const source = initial.items[startIndex]!;
		return addition
			? [
					...initial.items,
					addition === "copy" ? copyPiece(source) : fresh(source.wearer),
				]
			: initial.items;
	});
	const [index, selectItem] = useState(
		addition ? entry.length - 1 : startIndex,
	);
	const form = useForm({
		defaultValues: { ...initial, items: entry.map(line) },
	});
	const input = useStore(form.store, (s) => s.values);
	const { contact, booking } = input;
	const items = input.items.map((i) => ({
		...i,
		quantity: /^[0-9]+$/.test(i.quantity) ? Number(i.quantity) : 0,
	}));
	const values = { ...items[index]!, contact, booking };
	const originalItem = original?.items[index];
	const isClosed = !!originalItem && closed(originalItem);
	const lockContact = original?.items.some((i) => closed(i) || !!i.repairOf || i.hasRepeat || i.hasFitting);
	const [person, select] = useState(() => {
		const remaining = original?.items.find((item) => item.wearer && !item.erased);
		return remaining?.wearer || original?.contact || wearer || "";
	});
	const [picking, pick] = useState(false);
	const [review, setReview] = useState(startReview);
	const [expanded, expand] = useState(() => hasNotes(entry[index]!));
	const [switching, switchList] = useState(false);
	const [hint, notify] = useState(
		addition === "copy" ? copyHint : addition ? addHint : "",
	);
	const adding = !!original?.booked && items.some((i) => !i.item);
	function patch(fields: Partial<(typeof input.items)[number]>) {
		form.setFieldValue("items", (prev) =>
			prev.map((i, n) => (n === index ? { ...i, ...fields } : i)),
		);
		dirty();
	}
	function focusItem(n: number, i = items[n]!, field = "wearer") {
		switchList(false);
		selectItem(n);
		expand(
			hasNotes(i) ||
				[
					"design",
					"fit",
					"notes",
					"occasion",
					"cloth",
					"instructions",
				].includes(field),
		);
		requestAnimationFrame(() => {
			const el =
				document.getElementById("job-" + field) ??
				document.getElementById("job-contact");
			if (!el) return;
			el.focus();
			const marker = document.querySelector<HTMLElement>(".edit-identity");
			const bottom =
				document.querySelector(".job-actions")?.getBoundingClientRect().top ??
				window.innerHeight;
			if (
				marker &&
				el.getBoundingClientRect().bottom - marker.getBoundingClientRect().top <
					Math.min(window.innerHeight, bottom) - 32
			) {
				marker.scrollIntoView({ block: "start" });
			}
		});
	}
	function add(copy: boolean, setNo: number | null = null) {
		const i = copy ? copyPiece(values) : { ...fresh(values.wearer), setNo };
		form.setFieldValue("items", [...input.items, line(i)]);
		dirty();
		notify(
			copy
				? copyHint
				: setNo
					? "New piece in Set " + setNo + ". Choose the work and dates."
					: addHint,
		);
		focusItem(items.length, i, copy ? "wearer" : "job");
	}
	const today = localDay(zone);
	const priorDelivery = items
		.slice(0, index)
		.reverse()
		.find((i) => i.delivery)?.delivery;
	const fixed = !!originalItem?.hasRepeat || (!!original?.booked && !!values.item);
	const multi = items.length > 1;
	const returning = useRef(false);
	// After a failed submission, derive the errors from the current collection.
	// Adding a garment can repair another row's set, and a shared date can
	// affect every row. A previously reported index may have been removed.
	const [validation, report] = useState<Validation>();
	const current = latest ?? original;
	const changedDates = current?.booked
		? items.filter((piece) =>
			!piece.item || current.items.find((saved) => saved.item === piece.item)?.delivery !== piece.delivery)
		: [];
	const proposed = current?.booked
		? changedDates.length ? changedDates : isClosed ? [] : [values]
		: items;
	const forecastInput = planningRequest.safeParse({
		op: "forecast",
		order: current?.id ?? null,
		version: current?.version ?? 0,
		pieces: proposed.map(({ item, delivery, quantity }) => ({ item, delivery, quantity })),
	});
	const forecastRequest = (review || current?.booked && !adding) &&
		proposed.some((piece) => piece.delivery) &&
		forecastInput.success && forecastInput.data.op === "forecast"
		? forecastInput.data
		: null;
	const forecast = useForecast(workspace, forecastRequest);
	const checkingForecast = !!forecastRequest && (forecast.isPending || forecast.isFetching) &&
		(review || changedDates.length > 0);
	const forecastPanel = forecastRequest && <Forecast request={forecastRequest} query={forecast} refreshOrder={refreshOrder} />;
	const lockDate =
		current?.items.some(closed) && !bookingAfterWork(current, current.booking);
	const firstWorkDay = current?.firstWorkDay;
	const bookingError =
		current?.booked && firstWorkDay &&
		booking !== current.booking &&
		bookingAfterWork(current, booking)
			? "Use " + formatDay(firstWorkDay) +
				" or earlier. Work was already recorded on that date."
			: "";
	const guard = current?.items.some(
		(i, n) =>
			(i.articles.length || i.supplies.length) &&
			(current.contact !== contact || items[n]?.wearer !== i.wearer),
	)
		? "Customer property or supplies are recorded. Keep the original contact and wearer. Add a new item for another wearer."
		: current
			? priceGuard(current, items, contact)
			: "";
	function parse(intent: Validation) {
		return change.safeParse({
			...intent,
			id: current?.id ?? null,
			version: current?.version ?? 0,
			contact,
			booking,
			items,
		});
	}
	const issues: Record<string, string> = {};
	if (validation) {
		for (const error of parse(validation).error?.issues ?? []) {
			const key = String(error.path.at(-1));
			if (!person && key === "wearer") continue;
			const path =
				error.path[0] === "items" ? String(error.path[1]) + "." + key : key;
			issues[path] ??=
				key === "quantity" ? "Enter a positive whole number." : error.message;
		}
		if (bookingError) issues.booking = bookingError;
	}
	const errors: Record<string, string> = {};
	for (const [key, msg] of Object.entries(issues)) {
		const [n, k] = key.split(".");
		if (!k) errors[key] = msg;
		else if (Number(n) === index) errors[k] = msg;
	}
	const summary = useRef<HTMLDivElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const client = useQuery({
		queryKey: [workspace, "clients", "person", person],
		enabled: !!person,
		networkMode: "always",
		gcTime: 0,
		retry: false,
		queryFn: async ({ signal }) => {
			const r = await clientAction({
				data: { op: "open", id: person },
				signal: orderDeadline(signal),
			});
			if (r.status === "denied") lost();
			if (r.status !== "opened")
				throw Error(r.status === "unavailable" ? r.requestId : "");
			return r.record;
		},
	});
	const family = client.data?.family;
	const members = client.data?.members;
	const wearerName = (i: Piece) =>
		members?.find((m) => m.id === i.wearer)?.name ??
		original?.items.find((o) => o.wearer === i.wearer)?.name ??
		"";
	const name = wearerName(values);
	const prefill = useRef(!original && !!wearer);
	useEffect(() => {
		if (prefill.current && client.data) {
			prefill.current = false;
			form.setFieldValue("contact", client.data.family.id, {
				dontUpdateMeta: true,
			});
			form.setFieldValue("items[0].wearer", client.data.person.id, {
				dontUpdateMeta: true,
			});
		}
	}, [client.data, form]);
	// A conflict may refresh untouched fields. Never apply a stale collection
	// to a different family, set, quantity, wearer or booking transition.
	const base = useRef(initial);
	const [compared, setCompared] = useState(0);
	useEffect(() => {
		if (!latest) return;
		setReview(false);
		requestAnimationFrame(() =>
			document.querySelector<HTMLElement>(".job-form [role=alert]")?.focus(),
		);
		if (latest.booked !== original?.booked) return;
		const remote = editable(latest);
		const previous = base.current;
		if (
			remote.contact !== previous.contact ||
			remote.items.length !== previous.items.length ||
			remote.items.some((v, n) => {
				const prior = previous.items[n]!;
				return (
					v.item !== prior.item ||
					v.quantity !== prior.quantity ||
					v.wearer !== prior.wearer ||
					v.setNo !== prior.setNo
				);
			})
		)
			return;
		const current = form.state.values;
		if (
			current.contact !== previous.contact ||
			current.items.some(
				(v, n) => v.item && v.wearer !== previous.items[n]?.wearer,
			)
		)
			return;
		if (current.booking === previous.booking)
			form.setFieldValue("booking", remote.booking);
		form.setFieldValue(
			"items",
			current.items.map((v, n) => {
				if (!v.item) return v;
				const before = line(previous.items[n]!);
				const saved = line(remote.items[n]!);
				const combined = { ...v };
				// A custom name and the choice that makes it visible describe one job.
				const changedWork = v.job !== before.job || v.custom !== before.custom;
				for (const k of Object.keys(before) as (keyof typeof before)[]) {
					if (changedWork && (k === "job" || k === "custom")) continue;
					if (before[k] === v[k]) Object.assign(combined, { [k]: saved[k] });
				}
				return combined;
			}),
		);
		base.current = remote;
		setCompared(latest.version);
	}, [latest, original, form]);
	useEffect(() => {
		const returnToContact = returning.current;
		returning.current = false;
		return focusWhenVisible(() => {
			window.scrollTo(0, 0);
			if (picking)
				document
					.querySelector<HTMLInputElement>(".client-task [role=combobox]")
					?.focus();
			else if (returnToContact) document.getElementById("job-contact")?.focus();
			else heading.current?.focus({ preventScroll: true });
		});
	}, [picking, review]);
	function validate(op: Validation["op"], confirm = false) {
		if (guard) {
			document.getElementById("price-guard")?.focus();
			return;
		}
		const intent = { op, command: crypto.randomUUID() };
		const parsed = parse(intent);
		if (!parsed.success || bookingError) {
			if (bookingError) setReview(false);
			report(intent);
			requestAnimationFrame(() => summary.current?.focus());
			return;
		}
		report(undefined);
		if ((op === "book" || adding) && !confirm) {
			switchList(false);
			setReview(true);
		} else save(parsed.data, index);
	}
	function assign(familyId: string, wearerId: string) {
		if (
			contact &&
			contact !== familyId &&
			items.some((i, n) => n !== index && i.wearer) &&
			!confirm(
				"Changing contact clears the other wearer assignments. Check each piece before booking.",
			)
		)
			return false;
		prefill.current = false;
		select(familyId);
		form.setFieldValue("contact", familyId);
		form.setFieldValue("items", (prev) =>
			prev.map((i, n) => ({
				...i,
				wearer: n === index ? wearerId : familyId === contact ? i.wearer : "",
			})),
		);
		dirty();
		return true;
	}
	function control(k: Exclude<keyof Details, "contact">) {
		const props = {
			id: "job-" + k,
			disabled:
				k === "booking"
					? lockDate
					: k === "wearer"
						? !!originalItem?.repairOf || !!originalItem?.progress || !!originalItem?.hasRepeat || !!originalItem?.hasFitting
						: k === "job"
							? !!originalItem?.progress || !!originalItem?.hasFitting
							: undefined,
			value: values[k],
			"aria-invalid": !!errors[k],
			"aria-describedby": errors[k] ? "error-" + k : undefined,
			onChange: (
				e: React.ChangeEvent<
					HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
				>,
			) => {
				const v = e.target.value;
				if (k === "wearer" || k === "job") notify("");
				if (k === "job") {
					const job = details.shape.job.parse(v);
					patch({ job, custom: customJob(job) ? values.custom : "" });
				} else if (k === "booking") {
					form.setFieldValue("booking", v);
					dirty();
				} else patch({ [k]: v });
			},
		};
		return (
			<Field data-invalid={!!errors[k]}>
				<FieldLabel htmlFor={props.id}>
					{labels[k]}
					{k === "trial" ? " (optional)" : ""}
				</FieldLabel>
				{k === "job" ? (
					<select {...props}>
						<option value="">Choose work</option>
						{!originalItem?.repairOf && (
							<optgroup label="Garments">
								{garments.map((g) => (
									<option key={g}>{g}</option>
								))}
							</optgroup>
						)}
						<optgroup label="Services">
							{services.map((g) => (
								<option key={g}>{g}</option>
							))}
						</optgroup>
					</select>
				) : k === "wearer" ? (
					<select {...props} disabled={props.disabled || !members}>
						<option value="">Choose wearer</option>
						{members?.map((m) => (
							<option key={m.id} value={m.id}>
								{m.name}
								{m.id === family?.id ? " (contact)" : ""}
							</option>
						))}
					</select>
				) : ["design", "fit", "instructions", "notes"].includes(k) ? (
					<textarea {...props} rows={2} maxLength={1000} />
				) : (
					<Input
						{...props}
						type={
							["booking", "trial", "delivery"].includes(k) ? "date" : "text"
						}
						maxLength={k === "custom" ? 100 : k === "occasion" ? 120 : 160}
						placeholder={
							k === "cloth" ? "Who will supply the cloth?" : undefined
						}
					/>
				)}
				{errors[k] && <FieldError id={"error-" + k}>{errors[k]}</FieldError>}
			</Field>
		);
	}
	const waiting = !!person && (!family || !!client.error || client.isFetching);
	function clearContact() {
		if (!assign("", "")) return;
		requestAnimationFrame(() =>
			document.getElementById("job-contact")?.focus(),
		);
	}
	function closePicker() {
		returning.current = true;
		pick(false);
	}
	useImperativeHandle(backStep, () => () => {
		if (picking) closePicker();
		else if (switching && !review) {
			switchList(false);
			document.querySelector<HTMLElement>(".edit-identity button")?.focus();
		} else if (review && !startReview) setReview(false);
		else return false;
		return true;
	});
	if (picking)
		return (
			<div className="order-list job-picker">
				<Button variant="ghost" onClick={closePicker}>
					<ArrowLeft aria-hidden />
					Back to order
				</Button>
				<h1 tabIndex={-1} ref={heading}>
					Choose a wearer
				</h1>
				<p className="client-hint">
					Choose who will wear this item. Their family contact applies to the
					whole order.
				</p>
				<Directory
					workspace={workspace}
					archived={false}
					select={(id, row) => {
						if (assign(row.contact ?? id, id)) closePicker();
					}}
				/>
				<p>
					Not listed? Save a draft before leaving to add someone in{" "}
					<Link
						to="/clients"
						className="inline-flex items-center min-h-target underline"
						preload={false}
					>
						Clients
					</Link>
					.
				</p>
			</div>
		);
	const canApply = !latest || compared === latest.version;
	return (
		<>
			<Button
				variant="ghost"
				disabled={locked}
				onClick={() => (review && !startReview ? setReview(false) : cancel())}
			>
				<ArrowLeft aria-hidden />
				{review && !startReview
					? "Back to edit"
					: original
						? "Back to order"
						: "Orders"}
			</Button>
			<div className="client-paper job-form">
				<h1 tabIndex={-1} ref={heading}>
					{review
						? adding
							? "Review additions"
							: "Review booking"
						: !original
							? "New order"
							: original.booked
								? "Edit details"
								: "Edit draft"}
				</h1>
				{guard ? (
					<p id="price-guard" role="alert" tabIndex={-1}>
						{guard}
					</p>
				) : (
					<p className="client-hint">
						{current?.prices.length
							? "Saving details keeps existing prices. Quote extra work separately."
							: "To quote before booking, choose a wearer and work, then save a draft."}
					</p>
				)}
				{latest && (
					<Compare latest={latest} canApply={canApply} cancel={cancel} />
				)}
				{client.isError && (
					<p role="alert">
						Couldn’t check the contact.{failureReference(client.error)}{" "}
						<Button variant="outline" onClick={() => void client.refetch()}>
							Retry
						</Button>
					</p>
				)}
				{family?.archived && (
					<p role="alert">
						Restore this contact in Clients or choose an active contact.
					</p>
				)}
				{review ? (
					<>
						{forecastPanel}
						<Review
							edit={(n) => {
								setReview(false);
								notify("");
								focusItem(n);
							}}
							{...{ items, booking, contact, wearerName, adding, current }}
							family={family?.name ?? original?.family ?? ""}
							phone={family?.phone ?? original?.phone ?? ""}
						/>
						<div className="client-actions client-footer job-actions">
							<Button
								variant="outline"
								disabled={locked}
								onClick={() => setReview(false)}
							>
								Keep editing
							</Button>
							<Button
								disabled={
									locked ||
									checkingForecast ||
									waiting ||
									items.some((i) => !wearerName(i)) ||
									family?.archived ||
									!canApply
								}
								onClick={() => validate(adding ? "update" : "book", true)}
							>
								{adding ? "Confirm additions" : "Book order"}
							</Button>
						</div>
					</>
				) : (
					<form
						className="client-editor"
						noValidate
						onSubmit={(e) => e.preventDefault()}
					>
						{!original?.booked && (
							<p className="client-hint">A draft doesn’t promise a date.</p>
						)}
						{Object.keys(issues).length > 0 && (
							<Alert variant="destructive" ref={summary} tabIndex={-1}>
								<AlertTitle>Check these details</AlertTitle>
								{Object.entries(issues).map(([key, msg]) => {
									const [n, k] = key.split(".");
									const field = k ?? key;
									return (
										<a
											className="flex min-h-target items-center underline"
											key={key}
											href={"#job-" + field}
											onClick={(e) => {
												e.preventDefault();
												if (k) {
													notify("");
													focusItem(Number(n), items[Number(n)]!, field);
												} else document.getElementById("job-" + field)?.focus();
											}}
										>
											{k && items.length > 1
												? "Item " + (Number(n) + 1) + " · "
												: ""}
											{fieldNames[field]}: {msg}
										</a>
									);
								})}
							</Alert>
						)}
						{multi && (
							<>
								<div className="edit-identity">
									<div>
										<h2>
											Item {index + 1} · {title(values)}
										</h2>
										<p>
											{name ? "For " + name : "Choose wearer"}
											{values.quantity > 1 ? " × " + values.quantity : ""}
											{values.setNo ? " · Set " + values.setNo : ""}
											{current?.items[index]?.hold ? " · On hold" : ""}
										</p>
									</div>
									<Button
										type="button"
										variant="outline"
										aria-expanded={switching}
										aria-controls="item-switch"
										onClick={() => switchList(!switching)}
									>
										<List data-icon="inline-start" aria-hidden />
										{switching ? "Hide items" : "All items"} ({items.length})
									</Button>
								</div>
								<div id="item-switch" hidden={!switching}>
									{switching && (
										<Pieces
											items={items}
											selected={index}
											choose={(n) => {
												notify("");
												focusItem(n);
											}}
											booked={!!original?.booked}
											name={wearerName}
											hold={(n) => current?.items[n]?.hold}
											errors={issues}
										/>
									)}
								</div>
							</>
						)}
						{hint && (
							<p role="status" className="client-hint edit-hint">
								{hint}
							</p>
						)}
						{isClosed && (
							<p className="client-hint">
								This piece is closed. Choose an open piece to edit its details.
							</p>
						)}
						<fieldset disabled={locked || isClosed} className="job-who">
							<legend className={person ? "sr-only" : undefined}>
								Contact and wearer
							</legend>
							<FieldGroup>
								<Field data-invalid={!!errors.contact}>
									<div className="client-bar">
										{person && (
											<div className="job-person">
												{family && <Monogram name={family.name} />}
												<div>
													<strong>
														{family ? "Contact · " + family.name : "Contact"}
													</strong>
													<p className="client-hint">
														{family
															? family.phone
															: client.isError
																? "Contact unavailable"
																: "Checking contact…"}
													</p>
												</div>
											</div>
										)}
										<Button
											type="button"
											id="job-contact"
											disabled={lockContact}
											variant="outline"
											aria-label={person ? "Change contact" : "Choose contact"}
											aria-invalid={!!errors.contact}
											aria-describedby={
												errors.contact ? "error-contact" : undefined
											}
											onClick={() => pick(true)}
										>
											<UserRoundSearch aria-hidden data-icon="inline-start" />
											{person ? "Change contact" : "Choose contact"}
										</Button>
									</div>
									{errors.contact && (
										<FieldError id="error-contact">{errors.contact}</FieldError>
									)}
								</Field>
								{person && control("wearer")}
								{person &&
									!original?.booked &&
									(family?.archived || client.isError) && (
										<Button
											type="button"
											variant="outline"
											className="justify-self-start"
											onClick={clearContact}
										>
											Clear contact and wearer
										</Button>
									)}
								{original?.items.some(
									(i, n) => i.photos.length && i.wearer !== items[n]?.wearer,
								) ? (
									<p role="alert">
										Reference photos stay with the original wearer, not the new
										wearer.
									</p>
								) : null}
							</FieldGroup>
						</fieldset>

						<fieldset disabled={locked || isClosed} className="job-work">
							<legend className="sr-only">Work and dates</legend>
							<FieldGroup>
								<div className="work-quantity" data-fixed={fixed}>
									{control("job")}
									<Quantity
										{...{ items, values, patch, errors, fixed }}
										quantity={input.items[index]!.quantity}
									/>
								</div>
								{customJob(values.job) && control("custom")}
								{values.quantity > 1 && (
									<p className="client-hint">
										All {values.quantity} share one design and dates.{" "}
										{fixed ? "Return to the order" : "Save first"}, then split
										before individual changes or cutting.
									</p>
								)}
								<div className="job-dates">
									{control("delivery")}
									{control("trial")}
								</div>

								<div
									className="job-shortcuts"
									role="group"
									aria-label="Delivery from today"
								>
									<span>Delivery</span>
									{([1, 2] as const).map((weeks) => {
										const date = weeksFrom(today, weeks);
										const selected = values.delivery === date;
										return (
											<Button
												key={weeks}
												type="button"
												aria-pressed={selected}
												title={formatDay(date)}
												aria-description={"Delivery on " + formatDay(date)}
												variant="ghost"
												onClick={() => {
													patch({ delivery: date });
													dirty();
												}}
											>
												{selected && (
													<Check aria-hidden data-icon="inline-start" />
												)}
												In {weeks === 1 ? "1 week" : "2 weeks"}
											</Button>
										);
									})}
								</div>
								{priorDelivery && !values.delivery && (
									<Button
										type="button"
										variant="link"
										className="repeat-date"
										onClick={() => {
											patch({ delivery: priorDelivery });
										}}
									>
										Use {formatDay(priorDelivery)} for this item
									</Button>
								)}
								{forecastPanel}
								<GarmentSet
									key={index}
									{...{ items, values, patch, errors }}
									addMember={() => add(false, values.setNo)}
								/>
								<div className="job-booking">
									{control("booking")}
									{items.length > 1 && (
										<p className="client-hint">Shared by all items.</p>
									)}
								</div>
							</FieldGroup>
						</fieldset>
						<Collapsible.Root
							open={expanded}
							onOpenChange={expand}
							className="job-more"
						>
							<Collapsible.Trigger
								render={<Button type="button" variant="ghost" />}
							>
								<NotebookPen aria-hidden data-icon="inline-start" />
								<span>Design, fit and notes</span>
								<ChevronDown aria-hidden data-icon="inline-end" />
							</Collapsible.Trigger>
							<Collapsible.Panel>
								<fieldset disabled={locked || isClosed}>
									<legend className="sr-only">Optional details</legend>
									<FieldGroup>
										<div className="client-pair">
											{control("occasion")}
											{control("cloth")}
										</div>
										<div className="client-pair">
											{control("design")}
											{control("fit")}
										</div>
										{control("instructions")}
										{control("notes")}
									</FieldGroup>
								</fieldset>
							</Collapsible.Panel>
						</Collapsible.Root>
						<div className="client-actions piece-actions">
							<Button
								type="button"
								variant="outline"
								onClick={() => add(false)}
							>
								<Plus aria-hidden data-icon="inline-start" />
								Add item
							</Button>
							<Button type="button" variant="outline" onClick={() => add(true)}>
								<Copy aria-hidden data-icon="inline-start" />
								Copy item
							</Button>
							{!values.item && items.length > 1 && (
								<Button
									variant="ghost"
									type="button"
									onClick={() => {
										if (!confirm("Remove this unsaved item?")) return;
										const remaining = input.items.filter((_, n) => n !== index);
										form.setFieldValue("items", remaining);
										dirty();
										notify("");
										const next = Math.max(0, index - 1);
										focusItem(next, items[index === 0 ? 1 : next]!);
									}}
								>
									<Trash2 aria-hidden data-icon="inline-start" />
									Remove item
								</Button>
							)}
						</div>
						<p className="client-hint add-help">
							Add starts new work for this wearer. Copy adds one piece with this
							design and dates.
						</p>
						<p className="job-photo-hint client-hint">
							<Camera aria-hidden />
							Add a private photo with permission after saving.
						</p>
						<div className="client-actions client-footer job-actions">
							<p role="status" className="client-hint">
								{multi &&
									items.every(
										(i) => i.quantity > 0 && i.quantity <= 2147483647,
									) &&
									count(items) + " pieces · "}
								{(form.state.isDirty || addition) && !locked
									? "Unsaved changes"
									: multi
										? "Whole order"
										: ""}
							</p>
							{!original?.booked && (
								<Button
									type="button"
									variant="outline"
									disabled={
										locked ||
										(prefill.current && waiting) ||
										!canApply ||
										family?.archived
									}
									onClick={() => validate("draft")}
								>
									{latest ? "Confirm draft changes" : "Save draft"}
								</Button>
							)}
							<Button
								type="button"
								disabled={locked || checkingForecast || waiting || !canApply || family?.archived}
								onClick={() => validate(original?.booked ? "update" : "book")}
							>
								{adding
									? "Review additions"
									: original?.booked
										? latest
											? "Confirm new changes"
											: "Save changes"
										: "Review booking"}
							</Button>
						</div>
					</form>
				)}
			</div>
		</>
	);
}
