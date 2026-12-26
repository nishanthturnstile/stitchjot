import { expect, test } from "vitest";
import {
	fresh,
	copyPiece,
	count,
	confirmReply,
	bookingDateErrors,
	weeksFrom,
	formatDay,
	missing,
	requestSchema,
	title,
} from "./model";
const command = crypto.randomUUID();
const draft = {
	op: "draft",
	id: null,
	command,
	version: 0,
	contact: "",
	booking: "",
	items: [fresh()],
};
const details = {
	...fresh(),
	job: "Churidar" as const,
	contact: crypto.randomUUID(),
	wearer: crypto.randomUUID(),
	booking: "2026-12-25",
	delivery: "2027-01-03",
};
function single({ contact, booking, ...item }: Record<string, unknown>) {
	return { contact, booking, items: [item] };
}
const book = { ...draft, op: "book", ...single(details) };
const valid = (input: unknown) => requestSchema.safeParse(input).success;

test("a malformed or mismatched acknowledgement does not confirm an order", () => {
	const saved = {
		status: "saved",
		id: crypto.randomUUID(),
		version: 1,
		op: "book",
	};
	const intent = requestSchema.parse(book);
	if (intent.op !== "book") throw Error("Expected booking");
	expect(confirmReply(saved, false, intent)).toEqual(saved);
	expect(() => confirmReply({ status: "saved" }, false, intent)).toThrow();
	expect(() =>
		confirmReply({ ...saved, op: "draft" }, false, intent),
	).toThrow();
	expect(() => confirmReply({ ...saved, version: 2 }, false, intent)).toThrow();
	expect(() =>
		confirmReply(saved, false, { ...intent, id: crypto.randomUUID() }),
	).toThrow();
	expect(() => confirmReply(saved, true)).toThrow();
});

test("date warnings remain actionable without preventing a partial draft", () => {
	const proposed = { ...details, delivery: "2026-12-24", trial: "2027-01-04" };
	expect(bookingDateErrors(proposed)).toEqual({
		delivery: "Delivery can’t be before booking.",
		trial: "Choose a trial between booking and delivery.",
	});
	expect(valid({ ...draft, ...single(proposed) })).toBe(true);
	expect(valid({ ...book, ...single(proposed) })).toBe(false);
});
test("B01 draft never needs the commitment fields, booking needs all five", () => {
	expect(valid(draft)).toBe(true);
	for (const key of ["contact", "wearer", "job", "booking", "delivery"]) {
		const partial = {
			...details,
			[key]: "",
			...(key === "contact" ? { wearer: "" } : {}),
		};
		expect(valid({ ...draft, ...single(partial) })).toBe(true);
		expect(valid({ ...book, ...single(partial) })).toBe(false);
	}
	expect(valid(book)).toBe(true);
	expect(missing(details)).toEqual(["measurements"]);
	expect(title(details)).toBe("Churidar");
	expect(missing({ ...details, job: "Saree fall" })).toEqual([]);
	expect(
		valid({
			...book,
			...single({ ...details, job: "Other service", custom: "  " }),
		}),
	).toBe(false);
	expect(
		valid({
			...book,
			...single({ ...details, job: "Other garment", custom: "Skirt" }),
		}),
	).toBe(true);
});
test("B01 shop calendar dates allow same-day work and span the year", () => {
	for (const trial of ["", details.booking, details.delivery, "2027-01-01"])
		expect(valid({ ...book, ...single({ ...details, trial }) })).toBe(true);
	expect(
		valid({ ...book, ...single({ ...details, delivery: details.booking }) }),
	).toBe(true);
	expect(formatDay(details.delivery)).toMatch(/3 Jan 2027/);
	for (const d of [
		{ trial: "2027-01-04" },
		{ trial: "2026-12-24" },
		{ delivery: "2026-12-24" },
		{ booking: "0000-12-01" },
		{ delivery: "2027-02-29" },
		{ job: "Unsupported" },
		{ notes: "x".repeat(1001) },
		{ fit: "a\0b" },
	])
		expect(valid({ ...book, ...single({ ...details, ...d }) })).toBe(false);
});
test("B01 no forged states, blank hold, wrong versions or extra identity", () => {
	const hold = {
		op: "hold",
		item: crypto.randomUUID(),
		id: crypto.randomUUID(),
		command,
		version: 1,
		reason: " Missing cloth ",
	};
	expect(requestSchema.parse(hold)).toMatchObject({ reason: "Missing cloth" });
	for (const input of [
		{ ...hold, reason: "  " },
		{ ...hold, version: 0 },
		{ ...hold, reason: "x".repeat(501) },
		{ ...hold, op: "resume" },
		{ ...book, version: 1 },
		{ ...draft, op: "update" },
		{ ...book, workspace: command },
		{ ...book, ...single({ ...details, booked: true }) },
	])
		expect(valid(input)).toBe(false);
});
test("B09 delivery shortcuts use calendar days across year and leap boundaries", () => {
	expect(weeksFrom("2026-12-25", 1)).toBe("2027-01-01");
	expect(weeksFrom("2028-02-15", 2)).toBe("2028-02-29");
	const list = { op: "list", filter: "All", page: 0 };
	expect(requestSchema.parse({ ...list, term: "  Priya  " })).toMatchObject({
		term: "Priya",
	});
	expect(valid({ ...list, term: "x".repeat(101) })).toBe(false);
});

test("F01 copy takes one design, wearer and proposed dates into fresh work", () => {
	const source = {
		...fresh(command),
		item: command,
		job: "Saree blouse" as const,
		design: "Long sleeve",
		quantity: 3,
		setNo: 2,
		delivery: "2027-01-01",
		trial: "2026-12-29",
		fit: "private",
		instructions: "private",
		notes: "private",
		hold: "private",
		photos: [command],
		approval: true,
		cut: true,
		payment: 500,
		delivered: true,
	};
	const copy = copyPiece(source);
	expect(copy).toEqual({
		...fresh(command),
		job: source.job,
		design: source.design,
		delivery: source.delivery,
		trial: source.trial,
	});
	expect(count([source, copy])).toBe(4);
});
test("F01 every member is validated, sets need individual pieces before booking", () => {
	const i = {
		...fresh(details.wearer),
		job: "Kurti",
		delivery: details.delivery,
		setNo: 1,
	};
	const bottom = { ...i, job: "Straight pant" };
	const wrap = { ...i, job: "Dupatta finishing" };
	expect(valid({ ...book, items: [i, bottom, wrap] })).toBe(true);
	expect(valid({ ...draft, contact: details.contact, items: [i] })).toBe(true);
	for (const items of [
		[],
		[i],
		[i, { ...bottom, setNo: 2 }],
		[i, { ...bottom, quantity: 2 }],
		[i, { ...bottom, delivery: "" }],
		[i, { ...bottom, trial: "2027-03-03" }],
		[i, { ...bottom, approval: true }],
	]) {
		expect(valid({ ...book, items })).toBe(false);
	}
	for (const quantity of [0, -1, 1.5, "2", null, 2147483648])
		expect(valid({ ...draft, items: [{ ...fresh(), quantity }] })).toBe(false);
	const existing = { ...book, id: command, version: 1 };
	expect(
		valid({
			...existing,
			items: [
				{ ...i, item: command },
				{ ...bottom, item: command },
			],
		}),
	).toBe(false);
	const split = {
		op: "split",
		id: command,
		item: command,
		version: 1,
		command,
	};
	expect(valid(split)).toBe(true);
	expect(valid({ ...split, quantity: 3 })).toBe(false);
});
